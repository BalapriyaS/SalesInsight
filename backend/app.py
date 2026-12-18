"""
app.py
Main Flask REST API server for SalesInsight.
Includes SQLite state & audit history persistence, CORS support,
in-memory DataFrame & analytics caching keyed by dataset version,
thread-safe Matplotlib chart rendering, and ReportLab PDF generation.
"""

from __future__ import annotations

import os
import threading
from datetime import datetime
from typing import Any, Dict, Optional

import pandas as pd
from flask import Flask, Response, jsonify, request, send_file

from data_cleaner import clean_dataset, inspect_dataset, prepare_working_copy_for_analysis
from data_loader import (
    CANONICAL_FIELDS,
    FIELD_LABELS,
    REQUIRED_FIELDS,
    auto_detect_mapping,
    combine_stored_files,
    read_csv_safely,
    save_and_combine_uploads,
    serialize_preview_rows,
    validate_mapping,
)
from db import (
    get_recent_cleaning_history,
    init_db,
    load_workspace_state,
    record_cleaning_event,
    record_upload_event,
    save_workspace_state,
)
from report_generator import export_summary_csv, generate_pdf_report
from sales_analyzer import (
    compute_city_sales,
    compute_dashboard_kpis,
    compute_monthly_sales,
    compute_product_performance,
    generate_business_insights,
)
from visualizer import render_chart_png

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
OUTPUTS_DIR = os.path.join(BASE_DIR, "outputs")
SAMPLE_DIR = os.path.join(BASE_DIR, "sample_data")
LEGACY_STATE_FILE = os.path.join(UPLOADS_DIR, "workspace_state.json")
RAW_CSV_FILE = os.path.join(UPLOADS_DIR, "raw_combined.csv")
CLEANED_CSV_FILE = os.path.join(OUTPUTS_DIR, "cleaned_sales_data.csv")

os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(OUTPUTS_DIR, exist_ok=True)
init_db()

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024  # 50 MB upload cap

# Thread-safe in-memory cache keyed by dataset version to prevent repeated CSV disk reads and recalculations
_CACHE_LOCK = threading.RLock()
_CACHE: Dict[str, Any] = {
    "raw_version": None,
    "raw_df": None,
    "raw_preview": None,
    "inspection": None,
    "active_key": None,
    "active_df": None,
    "analytics_bundle": None,
    "charts": {},
}


def _invalidate_cache() -> None:
    with _CACHE_LOCK:
        _CACHE["raw_version"] = None
        _CACHE["raw_df"] = None
        _CACHE["raw_preview"] = None
        _CACHE["inspection"] = None
        _CACHE["active_key"] = None
        _CACHE["active_df"] = None
        _CACHE["analytics_bundle"] = None
        _CACHE["charts"] = {}


def _invalidate_analysis_cache() -> None:
    with _CACHE_LOCK:
        _CACHE["inspection"] = None
        _CACHE["active_key"] = None
        _CACHE["active_df"] = None
        _CACHE["analytics_bundle"] = None
        _CACHE["charts"] = {}


@app.after_request
def add_cors_headers(response: Response) -> Response:
    """Enables CORS for local/separate frontend-backend configurations."""
    origin = request.headers.get("Origin")
    allowed_env = os.environ.get("CORS_ORIGINS", "*").strip()
    if allowed_env == "*":
        response.headers["Access-Control-Allow-Origin"] = origin or "*"
    elif origin and origin in [o.strip() for o in allowed_env.split(",") if o.strip()]:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Requested-With"
    response.headers["Access-Control-Expose-Headers"] = "Content-Disposition"
    return response


@app.before_request
def handle_preflight():
    if request.method == "OPTIONS":
        return Response(status=204)
    return None


def _default_state() -> Dict[str, Any]:
    return {
        "has_dataset": False,
        "is_cleaned": False,
        "is_sample": False,
        "version": 1,
        "uploaded_at": None,
        "files": [],
        "concat_warnings": [],
        "columns": [],
        "mapping": {f: None for f in CANONICAL_FIELDS},
        "capabilities": {
            "core_analysis_available": False,
            "order_id_available": False,
            "category_analysis_available": False,
            "city_analysis_available": False,
            "customer_analysis_available": False,
            "unit_price_available": False,
            "total_sales_available": False,
            "unavailable_explanations": [],
        },
        "missing_required": [],
        "cleaning_summary": None,
        "settings": {
            "currency_symbol": "$",
            "default_top_n": 10,
            "date_format": "YYYY-MM-DD",
        },
    }


def _load_state() -> Dict[str, Any]:
    return load_workspace_state(_default_state, LEGACY_STATE_FILE)


def _save_state(state: Dict[str, Any]) -> None:
    save_workspace_state(state)


def _get_raw_df(state: Dict[str, Any]) -> Optional[pd.DataFrame]:
    version = state.get("version")
    with _CACHE_LOCK:
        if _CACHE["raw_version"] == version and _CACHE["raw_df"] is not None:
            return _CACHE["raw_df"]

    if not os.path.exists(RAW_CSV_FILE):
        return None
    df = pd.read_csv(RAW_CSV_FILE, low_memory=False)
    with _CACHE_LOCK:
        _CACHE["raw_version"] = version
        _CACHE["raw_df"] = df
        _CACHE["raw_preview"] = serialize_preview_rows(df, limit=20)
    return df


def _get_inspection_cached(state: Dict[str, Any], raw_df: pd.DataFrame) -> Dict[str, Any]:
    version = state.get("version")
    with _CACHE_LOCK:
        if _CACHE["raw_version"] == version and _CACHE["inspection"] is not None:
            return _CACHE["inspection"]
    insp = inspect_dataset(raw_df, state["mapping"])
    with _CACHE_LOCK:
        _CACHE["raw_version"] = version
        _CACHE["inspection"] = insp
    return insp


def _get_active_analysis_df(state: Dict[str, Any]) -> Optional[pd.DataFrame]:
    """
    Returns cached cleaned DataFrame (or working copy if not yet cleaned)
    keyed by (version, is_cleaned) so disk I/O and coercion run once.
    """
    if not state.get("has_dataset"):
        return None
    if not state.get("capabilities", {}).get("core_analysis_available"):
        return None

    active_key = (state.get("version"), bool(state.get("is_cleaned")))
    with _CACHE_LOCK:
        if _CACHE["active_key"] == active_key and _CACHE["active_df"] is not None:
            return _CACHE["active_df"]

    if state.get("is_cleaned") and os.path.exists(CLEANED_CSV_FILE):
        df = pd.read_csv(CLEANED_CSV_FILE, low_memory=False)
        if "order_date" in df.columns:
            df["order_date"] = pd.to_datetime(df["order_date"], errors="coerce")
    else:
        raw_df = _get_raw_df(state)
        if raw_df is None:
            return None
        df = prepare_working_copy_for_analysis(raw_df, state["mapping"])

    with _CACHE_LOCK:
        _CACHE["active_key"] = active_key
        _CACHE["active_df"] = df
        _CACHE["analytics_bundle"] = None
        _CACHE["charts"] = {}
    return df


def _get_analytics_bundle(state: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Computes and caches KPIs, monthly, product, city, and insight data once per dataset version."""
    df = _get_active_analysis_df(state)
    if df is None or len(df) == 0:
        return None

    currency_symbol = state.get("settings", {}).get("currency_symbol", "$")
    active_key = (state.get("version"), bool(state.get("is_cleaned")), currency_symbol)

    with _CACHE_LOCK:
        bundle = _CACHE.get("analytics_bundle")
        if bundle is not None and bundle.get("key") == active_key:
            return bundle

    caps = state["capabilities"]
    kpis = compute_dashboard_kpis(df, caps)
    monthly = compute_monthly_sales(df, caps)
    products = compute_product_performance(df, caps)
    cities = compute_city_sales(df, caps)
    insights = generate_business_insights(
        df,
        caps,
        currency_symbol=currency_symbol,
        kpis=kpis,
        monthly=monthly,
        products=products,
        cities=cities,
    )

    bundle = {
        "key": active_key,
        "df": df,
        "kpis": kpis,
        "monthly": monthly,
        "products": products,
        "cities": cities,
        "insights": insights,
    }
    with _CACHE_LOCK:
        _CACHE["analytics_bundle"] = bundle
    return bundle


def _error(message: str, status: int = 400) -> tuple[Response, int]:
    return jsonify({"error": message}), status


@app.errorhandler(413)
def handle_large_file(_err: Any):
    return _error("Uploaded file exceeds the 50 MB size limit.", 413)


@app.errorhandler(Exception)
def handle_unexpected_error(_err: Exception):
    return _error("An internal data processing error occurred. Please check your CSV format and try again.", 500)


@app.get("/api/health")
def health():
    state = _load_state()
    return jsonify({
        "status": "ok",
        "backend": "Python Flask + Pandas + NumPy + Matplotlib + SQLite",
        "has_dataset": state.get("has_dataset", False),
        "is_cleaned": state.get("is_cleaned", False),
        "version": state.get("version", 1),
    })


@app.post("/api/upload")
def upload_csv():
    state = _load_state()
    load_sample = request.form.get("load_sample") == "true" or (
        request.is_json and (request.get_json(silent=True) or {}).get("load_sample") is True
    )
    combine_existing = request.form.get("combine_with_existing") == "true"

    try:
        if load_sample:
            sample_path = os.path.join(SAMPLE_DIR, "fictional_sales_sample.csv")
            combined_df = read_csv_safely(sample_path)
            size_bytes = os.path.getsize(sample_path)
            file_metadata = [{
                "filename": "fictional_sales_sample.csv",
                "stored_name": "fictional_sales_sample.csv",
                "is_sample_file": True,
                "size_bytes": size_bytes,
                "rows": int(len(combined_df)),
                "columns": int(len(combined_df.columns)),
                "column_names": list(combined_df.columns),
                "status": "loaded",
            }]
            concat_warnings = []
            is_sample = True
        else:
            files = request.files.getlist("files")
            if not files:
                single = request.files.get("file")
                if single:
                    files = [single]
            if not files:
                return _error("Please select at least one .csv file to upload.", 400)

            existing_files = state.get("files", []) if (combine_existing and state.get("has_dataset")) else None
            combined_df, file_metadata, concat_warnings = save_and_combine_uploads(
                files,
                UPLOADS_DIR,
                existing_files=existing_files,
                sample_dir=SAMPLE_DIR,
            )
            is_sample = False

        combined_df.to_csv(RAW_CSV_FILE, index=False)
        if os.path.exists(CLEANED_CSV_FILE):
            os.remove(CLEANED_CSV_FILE)

        columns = list(combined_df.columns)
        mapping = auto_detect_mapping(columns)
        is_valid, missing_req, capabilities = validate_mapping(mapping, columns)
        new_version = int(state.get("version", 1)) + 1

        state.update({
            "has_dataset": True,
            "is_cleaned": False,
            "is_sample": is_sample,
            "version": new_version,
            "uploaded_at": datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC"),
            "files": file_metadata,
            "concat_warnings": concat_warnings,
            "columns": columns,
            "mapping": mapping,
            "capabilities": capabilities,
            "missing_required": missing_req,
            "cleaning_summary": None,
        })
        _save_state(state)
        record_upload_event(
            [f["filename"] for f in file_metadata],
            int(len(combined_df)),
            int(len(columns)),
            is_sample,
        )

        preview_rows = serialize_preview_rows(combined_df, limit=20)
        with _CACHE_LOCK:
            _invalidate_cache()
            _CACHE["raw_version"] = new_version
            _CACHE["raw_df"] = combined_df
            _CACHE["raw_preview"] = preview_rows

        return jsonify({
            "message": f"Loaded {len(combined_df):,} row(s) from {len(file_metadata)} CSV file(s).",
            "files": file_metadata,
            "concat_warnings": concat_warnings,
            "columns": columns,
            "mapping": mapping,
            "mapping_valid": is_valid,
            "missing_required": missing_req,
            "capabilities": capabilities,
            "total_rows": int(len(combined_df)),
            "total_columns": int(len(columns)),
            "preview": preview_rows,
            "is_sample": is_sample,
            "version": new_version,
        })
    except ValueError as exc:
        return _error(str(exc), 400)


@app.delete("/api/dataset/file/<stored_name>")
def remove_single_file(stored_name: str):
    """Removes a single CSV file from a multi-file workspace and re-combines remaining files."""
    state = _load_state()
    if not state.get("has_dataset"):
        return _error("No dataset is currently loaded.", 400)

    files = state.get("files", [])
    remaining = [f for f in files if f.get("stored_name") != stored_name]
    if len(remaining) == len(files):
        return _error("Requested file was not found in the active dataset.", 404)

    if len(remaining) == 0:
        return reset_dataset()

    try:
        combined_df, updated_meta, concat_warnings = combine_stored_files(
            remaining,
            UPLOADS_DIR,
            sample_dir=SAMPLE_DIR,
        )
        combined_df.to_csv(RAW_CSV_FILE, index=False)
        if os.path.exists(CLEANED_CSV_FILE):
            os.remove(CLEANED_CSV_FILE)

        columns = list(combined_df.columns)
        mapping = auto_detect_mapping(columns)
        is_valid, missing_req, capabilities = validate_mapping(mapping, columns)
        new_version = int(state.get("version", 1)) + 1

        state.update({
            "has_dataset": True,
            "is_cleaned": False,
            "version": new_version,
            "files": updated_meta,
            "concat_warnings": concat_warnings,
            "columns": columns,
            "mapping": mapping,
            "capabilities": capabilities,
            "missing_required": missing_req,
            "cleaning_summary": None,
        })
        _save_state(state)

        preview_rows = serialize_preview_rows(combined_df, limit=20)
        with _CACHE_LOCK:
            _invalidate_cache()
            _CACHE["raw_version"] = new_version
            _CACHE["raw_df"] = combined_df
            _CACHE["raw_preview"] = preview_rows

        return jsonify({
            "message": f"Removed file. Combined dataset now has {len(combined_df):,} row(s).",
            "files": updated_meta,
            "mapping_valid": is_valid,
            "version": new_version,
        })
    except ValueError as exc:
        return _error(str(exc), 400)


@app.post("/api/mapping")
def update_mapping():
    state = _load_state()
    if not state.get("has_dataset"):
        return _error("No dataset is currently loaded. Upload a CSV file first.", 400)

    payload = request.get_json(silent=True) or {}
    new_mapping = payload.get("mapping")
    if not isinstance(new_mapping, dict):
        return _error("Invalid column mapping payload.", 400)

    columns = state.get("columns", [])
    cleaned_mapping: Dict[str, Optional[str]] = {}
    for field in CANONICAL_FIELDS:
        col_val = new_mapping.get(field)
        cleaned_mapping[field] = col_val if col_val and col_val in columns else None

    is_valid, missing_req, capabilities = validate_mapping(cleaned_mapping, columns)
    if os.path.exists(CLEANED_CSV_FILE):
        os.remove(CLEANED_CSV_FILE)

    new_version = int(state.get("version", 1)) + 1
    state.update({
        "mapping": cleaned_mapping,
        "missing_required": missing_req,
        "capabilities": capabilities,
        "is_cleaned": False,
        "cleaning_summary": None,
        "version": new_version,
    })
    _save_state(state)
    _invalidate_analysis_cache()

    return jsonify({
        "mapping": cleaned_mapping,
        "mapping_valid": is_valid,
        "missing_required": missing_req,
        "capabilities": capabilities,
        "version": new_version,
    })


@app.get("/api/preview")
def preview_dataset():
    state = _load_state()
    if not state.get("has_dataset"):
        return jsonify({
            "has_dataset": False,
            "files": [],
            "columns": [],
            "mapping": state["mapping"],
            "field_labels": FIELD_LABELS,
            "required_fields": REQUIRED_FIELDS,
            "preview": [],
            "version": state.get("version", 1),
        })

    raw_df = _get_raw_df(state)
    if raw_df is None:
        return jsonify({"has_dataset": False, "preview": [], "version": state.get("version", 1)})

    with _CACHE_LOCK:
        cached_preview = _CACHE.get("raw_preview")
    preview_rows = cached_preview if cached_preview is not None else serialize_preview_rows(raw_df, limit=20)

    return jsonify({
        "has_dataset": True,
        "is_cleaned": state.get("is_cleaned", False),
        "is_sample": state.get("is_sample", False),
        "uploaded_at": state.get("uploaded_at"),
        "files": state.get("files", []),
        "concat_warnings": state.get("concat_warnings", []),
        "columns": state.get("columns", []),
        "mapping": state.get("mapping", {}),
        "field_labels": FIELD_LABELS,
        "required_fields": REQUIRED_FIELDS,
        "missing_required": state.get("missing_required", []),
        "capabilities": state.get("capabilities", {}),
        "total_rows": int(len(raw_df)),
        "total_columns": int(len(raw_df.columns)),
        "preview": preview_rows,
        "version": state.get("version", 1),
    })


@app.delete("/api/dataset")
def reset_dataset():
    for path in (RAW_CSV_FILE, CLEANED_CSV_FILE):
        if os.path.exists(path):
            os.remove(path)
    old_state = _load_state()
    fresh = _default_state()
    fresh["settings"] = old_state.get("settings", fresh["settings"])
    fresh["version"] = int(old_state.get("version", 1)) + 1
    _save_state(fresh)
    _invalidate_cache()
    return jsonify({"message": "Workspace dataset cleared.", "has_dataset": False, "version": fresh["version"]})


@app.get("/api/cleaning-summary")
def cleaning_summary():
    state = _load_state()
    if not state.get("has_dataset"):
        return jsonify({"has_dataset": False})

    raw_df = _get_raw_df(state)
    if raw_df is None:
        return jsonify({"has_dataset": False})

    inspection = _get_inspection_cached(state, raw_df)
    return jsonify({
        "has_dataset": True,
        "is_cleaned": state.get("is_cleaned", False),
        "capabilities": state.get("capabilities", {}),
        "missing_required": state.get("missing_required", []),
        "inspection": inspection,
        "last_cleaning_summary": state.get("cleaning_summary"),
        "cleaning_history": get_recent_cleaning_history(limit=5),
        "version": state.get("version", 1),
    })


@app.post("/api/clean")
def execute_clean():
    state = _load_state()
    if not state.get("has_dataset"):
        return _error("Upload a dataset before running data cleaning.", 400)

    raw_df = _get_raw_df(state)
    if raw_df is None:
        return _error("Raw dataset file is missing. Please re-upload your CSV.", 400)

    if not state.get("capabilities", {}).get("core_analysis_available"):
        missing = ", ".join(state.get("missing_required", []))
        return _error(f"Map required columns ({missing}) in Upload Dataset before cleaning.", 400)

    options = request.get_json(silent=True) or {}
    cleaned_df, summary = clean_dataset(raw_df, state["mapping"], options=options)

    if len(cleaned_df) == 0:
        return _error(
            "All rows were excluded by the selected cleaning rules. Try a different missing-value strategy or review your CSV.",
            400,
        )

    cleaned_df.to_csv(CLEANED_CSV_FILE, index=False)
    new_version = int(state.get("version", 1)) + 1

    state.update({
        "is_cleaned": True,
        "cleaning_summary": summary,
        "version": new_version,
    })
    _save_state(state)
    record_cleaning_event(summary)

    inspection = inspect_dataset(raw_df, state["mapping"])
    with _CACHE_LOCK:
        _CACHE["raw_version"] = new_version
        _CACHE["raw_df"] = raw_df
        _CACHE["inspection"] = inspection
        _CACHE["active_key"] = (new_version, True)
        _CACHE["active_df"] = cleaned_df
        _CACHE["analytics_bundle"] = None
        _CACHE["charts"] = {}

    return jsonify({
        "message": f"Cleaning complete: {summary['cleaned_rows']:,} valid rows ready for analysis.",
        "is_cleaned": True,
        "inspection": inspection,
        "cleaning_summary": summary,
        "cleaning_history": get_recent_cleaning_history(limit=5),
        "version": new_version,
    })


@app.post("/api/clean/restore")
def restore_raw_dataset():
    """Restores active analytics to the preserved uncleaned original raw dataset copy."""
    state = _load_state()
    if not state.get("has_dataset") or not os.path.exists(RAW_CSV_FILE):
        return _error("No original raw dataset copy is available to restore.", 400)

    if os.path.exists(CLEANED_CSV_FILE):
        os.remove(CLEANED_CSV_FILE)

    new_version = int(state.get("version", 1)) + 1
    state.update({
        "is_cleaned": False,
        "cleaning_summary": None,
        "version": new_version,
    })
    _save_state(state)
    _invalidate_analysis_cache()

    return jsonify({
        "message": "Restored recoverable original raw dataset copy.",
        "is_cleaned": False,
        "version": new_version,
    })


@app.get("/api/dashboard")
def get_dashboard():
    state = _load_state()
    if not state.get("has_dataset"):
        return jsonify({"has_dataset": False, "settings": state.get("settings", {})})

    if not state.get("capabilities", {}).get("core_analysis_available"):
        return jsonify({
            "has_dataset": True,
            "mapping_incomplete": True,
            "missing_required": state.get("missing_required", []),
            "capabilities": state.get("capabilities", {}),
            "settings": state.get("settings", {}),
        })

    bundle = _get_analytics_bundle(state)
    if bundle is None:
        return jsonify({"has_dataset": True, "empty": True, "settings": state.get("settings", {})})

    kpis = bundle["kpis"]
    monthly = bundle["monthly"]
    products = bundle["products"]
    cities = bundle["cities"]

    return jsonify({
        "has_dataset": True,
        "mapping_incomplete": False,
        "is_cleaned": state.get("is_cleaned", False),
        "is_sample": state.get("is_sample", False),
        "files": state.get("files", []),
        "capabilities": state.get("capabilities", {}),
        "settings": state.get("settings", {}),
        "version": state.get("version", 1),
        "kpis": kpis,
        "highest_month": monthly.get("highest_month"),
        "monthly_months": monthly.get("months", []),
        "top_products": products.get("top_10_by_revenue", [])[:5],
        "category_breakdown": products.get("category_breakdown", []),
        "top_cities": cities.get("cities", [])[:6] if cities.get("available") else [],
        "city_available": cities.get("available", False),
    })


@app.get("/api/sales/monthly")
def get_monthly_sales():
    state = _load_state()
    bundle = _get_analytics_bundle(state)
    if bundle is None:
        return jsonify({"has_dataset": False, "months": []})

    result = dict(bundle["monthly"])
    result["has_dataset"] = True
    result["is_cleaned"] = state.get("is_cleaned", False)
    result["version"] = state.get("version", 1)
    return jsonify(result)


@app.get("/api/sales/products")
def get_product_sales():
    state = _load_state()
    bundle = _get_analytics_bundle(state)
    if bundle is None:
        return jsonify({"has_dataset": False, "all_products": []})

    result = dict(bundle["products"])
    result["has_dataset"] = True
    result["is_cleaned"] = state.get("is_cleaned", False)
    result["version"] = state.get("version", 1)
    return jsonify(result)


@app.get("/api/sales/cities")
def get_city_sales():
    state = _load_state()
    bundle = _get_analytics_bundle(state)
    if bundle is None:
        return jsonify({"has_dataset": False, "available": False, "cities": []})

    result = dict(bundle["cities"])
    result["has_dataset"] = True
    result["is_cleaned"] = state.get("is_cleaned", False)
    result["version"] = state.get("version", 1)
    return jsonify(result)


@app.get("/api/insights")
def get_insights():
    state = _load_state()
    bundle = _get_analytics_bundle(state)
    if bundle is None:
        return jsonify({"has_dataset": False, "insights": []})

    return jsonify({
        "has_dataset": True,
        "is_cleaned": state.get("is_cleaned", False),
        "version": state.get("version", 1),
        "kpis": bundle["kpis"],
        "highest_month": bundle["monthly"].get("highest_month"),
        "top_product_revenue": (bundle["products"].get("top_10_by_revenue") or [None])[0],
        "top_product_units": (bundle["products"].get("top_10_by_units") or [None])[0],
        "top_city": bundle["cities"].get("highest_city") if bundle["cities"].get("available") else None,
        "top_category": (bundle["products"].get("category_breakdown") or [None])[0],
        "insights": bundle["insights"],
    })


@app.get("/api/charts/<chart_type>")
def get_chart(chart_type: str):
    state = _load_state()
    bundle = _get_analytics_bundle(state)
    currency_symbol = state.get("settings", {}).get("currency_symbol", "$")
    top_n = request.args.get("top_n", default=state.get("settings", {}).get("default_top_n", 10), type=int)
    top_n = max(3, min(20, top_n or 10))
    version = state.get("version", 1)

    chart_key = (chart_type, version, bool(state.get("is_cleaned")), currency_symbol, top_n)
    with _CACHE_LOCK:
        cached_png = _CACHE["charts"].get(chart_key)

    if cached_png is None:
        save_path = os.path.join(OUTPUTS_DIR, f"chart_{chart_type}.png")
        df = bundle["df"] if bundle is not None else pd.DataFrame()
        cached_png = render_chart_png(
            chart_type=chart_type,
            df=df,
            capabilities=state.get("capabilities", {}),
            currency_symbol=currency_symbol,
            top_n=top_n,
            save_path=save_path,
            precomputed_monthly=bundle["monthly"] if bundle else None,
            precomputed_products=bundle["products"] if bundle else None,
            precomputed_cities=bundle["cities"] if bundle else None,
        )
        with _CACHE_LOCK:
            _CACHE["charts"][chart_key] = cached_png

    resp = Response(cached_png, mimetype="image/png")
    resp.headers["Cache-Control"] = "no-store, max-age=0"
    return resp


@app.get("/api/reports/pdf")
def download_pdf_report():
    state = _load_state()
    bundle = _get_analytics_bundle(state)
    if bundle is None or len(bundle["df"]) == 0:
        return _error("Upload a valid dataset before generating a PDF report.", 400)

    raw_df = _get_raw_df(state)
    inspection = _get_inspection_cached(state, raw_df) if raw_df is not None else None
    currency_symbol = state.get("settings", {}).get("currency_symbol", "$")
    dataset_info = {
        "filenames": [f["filename"] for f in state.get("files", [])] or ["Uploaded Dataset"],
        "is_cleaned": state.get("is_cleaned", False),
        "cleaning_summary": state.get("cleaning_summary"),
        "inspection": inspection,
    }
    pdf_path = generate_pdf_report(
        df=bundle["df"],
        capabilities=state["capabilities"],
        dataset_info=dataset_info,
        outputs_dir=OUTPUTS_DIR,
        currency_symbol=currency_symbol,
        bundle=bundle,
    )
    return send_file(
        pdf_path,
        mimetype="application/pdf",
        as_attachment=True,
        download_name="SalesInsight_Executive_Report.pdf",
    )


@app.get("/api/export/csv")
def export_cleaned_csv():
    state = _load_state()
    df = _get_active_analysis_df(state)
    if df is None or len(df) == 0:
        return _error("No processed dataset available to download.", 400)

    csv_bytes = df.to_csv(index=False).encode("utf-8")
    resp = Response(csv_bytes, mimetype="text/csv")
    resp.headers["Content-Disposition"] = 'attachment; filename="salesinsight_cleaned_data.csv"'
    return resp


@app.get("/api/export/summary")
def export_analysis_summary():
    state = _load_state()
    bundle = _get_analytics_bundle(state)
    if bundle is None or len(bundle["df"]) == 0:
        return _error("No processed dataset available to export.", 400)

    summary_type = request.args.get("type", "monthly")
    try:
        csv_bytes = export_summary_csv(summary_type, bundle["df"], state["capabilities"], bundle=bundle)
    except ValueError as exc:
        return _error(str(exc), 400)

    resp = Response(csv_bytes, mimetype="text/csv")
    resp.headers["Content-Disposition"] = f'attachment; filename="salesinsight_{summary_type}_summary.csv"'
    return resp


@app.get("/api/sample-csv")
def download_sample_csv():
    variant = request.args.get("variant", "primary")
    filename = "fictional_sales_q3_supplement.csv" if variant == "supplement" else "fictional_sales_sample.csv"
    sample_path = os.path.join(SAMPLE_DIR, filename)
    if not os.path.exists(sample_path):
        return _error("Sample dataset file not found.", 404)

    download_name = (
        "salesinsight_fictional_demo_q3.csv"
        if variant == "supplement"
        else "salesinsight_fictional_demo_q1_q2.csv"
    )
    return send_file(
        sample_path,
        mimetype="text/csv",
        as_attachment=True,
        download_name=download_name,
    )


@app.get("/api/settings")
def get_settings():
    state = _load_state()
    return jsonify({
        "settings": state.get("settings", _default_state()["settings"]),
        "has_dataset": state.get("has_dataset", False),
    })


@app.post("/api/settings")
def update_settings():
    state = _load_state()
    payload = request.get_json(silent=True) or {}
    settings = state.get("settings", _default_state()["settings"]).copy()

    currency = payload.get("currency_symbol")
    if currency in ("$", "€", "£", "₹", "¥"):
        settings["currency_symbol"] = currency

    top_n = payload.get("default_top_n")
    if isinstance(top_n, int) and top_n in (5, 10, 15):
        settings["default_top_n"] = top_n

    date_format = payload.get("date_format")
    if date_format in ("YYYY-MM-DD", "MM/DD/YYYY", "DD MMM YYYY"):
        settings["date_format"] = date_format

    state["settings"] = settings
    state["version"] = int(state.get("version", 1)) + 1
    _save_state(state)
    _invalidate_analysis_cache()
    return jsonify({"settings": settings, "version": state["version"]})


if __name__ == "__main__":
    port = int(os.environ.get("FLASK_PORT", "5001"))
    app.run(host="127.0.0.1", port=port, debug=False, threaded=True)
