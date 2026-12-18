"""
data_loader.py
Handles CSV file validation, reading, flexible column auto-detection & mapping
(including Sales/Revenue/Amount and Customer columns), and combining/removing
CSV files via pandas.concat().
"""

from __future__ import annotations

import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from werkzeug.utils import secure_filename

CANONICAL_FIELDS = [
    "order_date",
    "order_id",
    "product",
    "category",
    "quantity",
    "unit_price",
    "total_sales",
    "customer",
    "city",
]

REQUIRED_FIELDS = ["order_date", "product", "quantity"]
OPTIONAL_FIELDS = ["order_id", "category", "unit_price", "total_sales", "customer", "city"]

FIELD_LABELS = {
    "order_date": "Order Date",
    "order_id": "Order ID",
    "product": "Product",
    "category": "Category",
    "quantity": "Quantity",
    "unit_price": "Unit Price",
    "total_sales": "Sales / Revenue",
    "customer": "Customer",
    "city": "City",
}

FIELD_ALIASES: Dict[str, List[str]] = {
    "order_date": [
        "order date", "order_date", "date", "invoicedate", "invoice date",
        "transaction date", "sale date", "orderdate", "timestamp", "created at",
    ],
    "order_id": [
        "order id", "order_id", "orderid", "order number", "order #",
        "invoice", "invoice no", "invoice_id", "invoice id", "transaction id", "tx_id", "id",
    ],
    "product": [
        "product", "product name", "product_name", "item", "item name",
        "sku", "description", "product title", "merchandise",
    ],
    "category": [
        "category", "product category", "product_category", "dept",
        "department", "segment", "line", "type", "group",
    ],
    "quantity": [
        "quantity", "qty", "units sold", "units_sold", "units", "unit",
        "quantity sold", "count", "amount_sold", "order quantity", "volume",
    ],
    "unit_price": [
        "unit price", "unit_price", "price", "price each", "unitprice",
        "rate", "selling price", "item price", "unit cost",
    ],
    "total_sales": [
        "sales", "revenue", "amount", "total sales", "total revenue",
        "total amount", "line total", "total price", "order total", "gross sales",
    ],
    "customer": [
        "customer", "customer id", "customer_id", "customer name", "customer_name",
        "client", "client name", "buyer", "account", "account name",
    ],
    "city": [
        "city", "location", "region", "market", "branch", "store city",
        "customer city", "town", "destination city",
    ],
}


def _normalize_col_name(name: str) -> str:
    return re.sub(r"[\s_\-]+", " ", str(name).strip().lower())


def auto_detect_mapping(columns: List[str]) -> Dict[str, Optional[str]]:
    """Automatically maps raw CSV column headers to canonical SalesInsight fields."""
    normalized_lookup = {_normalize_col_name(col): col for col in columns}
    mapping: Dict[str, Optional[str]] = {field: None for field in CANONICAL_FIELDS}
    used_columns = set()

    for field in CANONICAL_FIELDS:
        aliases = FIELD_ALIASES.get(field, [])
        for alias in aliases:
            if alias in normalized_lookup and normalized_lookup[alias] not in used_columns:
                matched = normalized_lookup[alias]
                mapping[field] = matched
                used_columns.add(matched)
                break

    return mapping


def validate_mapping(mapping: Dict[str, Optional[str]], available_columns: List[str]) -> Tuple[bool, List[str], Dict[str, Any]]:
    """Checks required/optional column presence and returns analysis capability flags."""
    missing_required: List[str] = []
    for field in REQUIRED_FIELDS:
        mapped_col = mapping.get(field)
        if not mapped_col or mapped_col not in available_columns:
            missing_required.append(FIELD_LABELS[field])

    unit_price_avail = bool(mapping.get("unit_price") and mapping.get("unit_price") in available_columns)
    total_sales_avail = bool(mapping.get("total_sales") and mapping.get("total_sales") in available_columns)
    if not unit_price_avail and not total_sales_avail:
        missing_required.append("Unit Price or Sales / Revenue")

    capabilities = {
        "core_analysis_available": len(missing_required) == 0,
        "order_id_available": bool(mapping.get("order_id") and mapping.get("order_id") in available_columns),
        "category_analysis_available": bool(mapping.get("category") and mapping.get("category") in available_columns),
        "city_analysis_available": bool(mapping.get("city") and mapping.get("city") in available_columns),
        "customer_analysis_available": bool(mapping.get("customer") and mapping.get("customer") in available_columns),
        "unit_price_available": unit_price_avail,
        "total_sales_available": total_sales_avail,
        "unavailable_explanations": [],
    }

    if not capabilities["city_analysis_available"]:
        capabilities["unavailable_explanations"].append(
            "City column is not mapped: City-wise sales rankings and the Geographic Analysis view will display an availability notice."
        )
    if not capabilities["customer_analysis_available"]:
        capabilities["unavailable_explanations"].append(
            "Customer column is not mapped: Customer count KPI will be marked unavailable."
        )
    if not capabilities["category_analysis_available"]:
        capabilities["unavailable_explanations"].append(
            "Category column is not mapped: Category revenue chart will fall back to Top Products share."
        )
    if not capabilities["order_id_available"]:
        capabilities["unavailable_explanations"].append(
            "Order ID column is not mapped: Each transaction row will be counted as one order."
        )

    return len(missing_required) == 0, missing_required, capabilities


def read_csv_safely(file_path: str) -> pd.DataFrame:
    """Reads a CSV file using common encodings and validates it is non-empty."""
    if not os.path.exists(file_path):
        raise ValueError("Uploaded file could not be located on the server.")
    if os.path.getsize(file_path) == 0:
        raise ValueError(f"The file '{os.path.basename(file_path)}' is empty.")

    last_error: Optional[Exception] = None
    for encoding in ("utf-8-sig", "utf-8", "latin-1", "cp1252"):
        try:
            df = pd.read_csv(file_path, encoding=encoding, low_memory=False)
            if df.empty and len(df.columns) == 0:
                raise ValueError(f"The file '{os.path.basename(file_path)}' contains no readable columns or rows.")
            if len(df) == 0:
                raise ValueError(f"The file '{os.path.basename(file_path)}' has headers but zero data rows.")
            df.columns = [str(c).strip() for c in df.columns]
            return df
        except UnicodeDecodeError as exc:
            last_error = exc
            continue
        except pd.errors.EmptyDataError:
            raise ValueError(f"The file '{os.path.basename(file_path)}' contains no data.")
        except pd.errors.ParserError:
            raise ValueError(
                f"The file '{os.path.basename(file_path)}' could not be parsed as a valid CSV. Check delimiters and quotes."
            )

    raise ValueError(f"Could not decode '{os.path.basename(file_path)}' with supported text encodings.") from last_error


def combine_stored_files(
    file_entries: List[Dict[str, Any]],
    uploads_dir: str,
    sample_dir: Optional[str] = None,
) -> Tuple[pd.DataFrame, List[Dict[str, Any]], List[str]]:
    """
    Re-reads and combines a list of already-saved file entries via pandas.concat().
    Supports adding new files onto an existing workspace or removing a single file cleanly.
    """
    if not file_entries:
        raise ValueError("No files remain to combine.")

    base_uploads = os.path.realpath(uploads_dir)
    base_sample = os.path.realpath(sample_dir) if sample_dir else None

    dataframes: List[pd.DataFrame] = []
    updated_meta: List[Dict[str, Any]] = []
    warnings: List[str] = []

    for meta in file_entries:
        stored_name = meta.get("stored_name", "")
        if meta.get("is_sample_file") and base_sample:
            candidate = os.path.realpath(os.path.join(base_sample, os.path.basename(stored_name)))
            if not candidate.startswith(base_sample + os.sep):
                raise ValueError("Invalid sample file path detected.")
        else:
            candidate = os.path.realpath(os.path.join(base_uploads, os.path.basename(stored_name)))
            if not candidate.startswith(base_uploads + os.sep):
                raise ValueError("Invalid upload file path detected.")

        df = read_csv_safely(candidate)
        dataframes.append(df)
        updated_meta.append({
            "filename": meta.get("filename", os.path.basename(candidate)),
            "stored_name": os.path.basename(candidate),
            "is_sample_file": bool(meta.get("is_sample_file", False)),
            "size_bytes": os.path.getsize(candidate),
            "rows": int(len(df)),
            "columns": int(len(df.columns)),
            "column_names": list(df.columns),
            "status": "loaded",
        })

    if len(dataframes) > 1:
        base_cols = set(dataframes[0].columns)
        for meta, df in zip(updated_meta[1:], dataframes[1:]):
            other_cols = set(df.columns)
            if base_cols != other_cols:
                missing_in_file = sorted(base_cols - other_cols)
                extra_in_file = sorted(other_cols - base_cols)
                if not base_cols.intersection(other_cols):
                    raise ValueError(
                        f"File '{meta['filename']}' shares no common columns with '{updated_meta[0]['filename']}' and cannot be combined."
                    )
                parts = []
                if missing_in_file:
                    parts.append(f"missing columns {', '.join(missing_in_file)}")
                if extra_in_file:
                    parts.append(f"extra columns {', '.join(extra_in_file)}")
                warnings.append(
                    f"Combined '{meta['filename']}' using pandas.concat() with aligned schema ({'; '.join(parts)})."
                )
        combined_df = pd.concat(dataframes, ignore_index=True, sort=False)
    else:
        combined_df = dataframes[0].copy()

    return combined_df, updated_meta, warnings


def save_and_combine_uploads(
    file_storages: List[Any],
    uploads_dir: str,
    existing_files: Optional[List[Dict[str, Any]]] = None,
    sample_dir: Optional[str] = None,
) -> Tuple[pd.DataFrame, List[Dict[str, Any]], List[str]]:
    """
    Saves uploaded CSV files safely into uploads_dir, validates each file,
    optionally merges with existing_files, and combines via pandas.concat().
    """
    if not file_storages:
        raise ValueError("No files were provided for upload.")

    os.makedirs(uploads_dir, exist_ok=True)
    base_dir_resolved = os.path.realpath(uploads_dir)

    batch_stamp = int(time.time() * 1000)
    new_entries: List[Dict[str, Any]] = []

    for idx, storage in enumerate(file_storages):
        raw_name = getattr(storage, "filename", "") or ""
        safe_name = secure_filename(raw_name)
        if not safe_name:
            raise ValueError("One of the uploaded files has an invalid filename.")
        if not safe_name.lower().endswith(".csv"):
            raise ValueError(f"Unsupported file format for '{raw_name}'. Please upload .csv files only.")

        target_name = f"upload_{batch_stamp}_{idx + 1}_{safe_name}"
        target_path = os.path.realpath(os.path.join(base_dir_resolved, target_name))
        if not target_path.startswith(base_dir_resolved + os.sep):
            raise ValueError("Invalid upload file path detected.")

        storage.save(target_path)
        new_entries.append({
            "filename": raw_name,
            "stored_name": target_name,
            "is_sample_file": False,
        })

    all_entries = list(existing_files or []) + new_entries
    return combine_stored_files(all_entries, uploads_dir, sample_dir=sample_dir)


def build_mapped_dataframe(raw_df: pd.DataFrame, mapping: Dict[str, Optional[str]]) -> pd.DataFrame:
    """Projects raw_df onto canonical SalesInsight columns based on user mapping."""
    mapped_dict: Dict[str, Any] = {}
    for field in CANONICAL_FIELDS:
        source_col = mapping.get(field)
        if source_col and source_col in raw_df.columns:
            mapped_dict[field] = raw_df[source_col]
        else:
            mapped_dict[field] = pd.Series(pd.NA, index=raw_df.index)
    return pd.DataFrame(mapped_dict, index=raw_df.index)


def serialize_preview_rows(df: pd.DataFrame, limit: int = 15) -> List[Dict[str, Any]]:
    """Converts top N rows of a DataFrame into JSON-safe records without slow iterrows()."""
    if df is None or len(df) == 0:
        return []

    preview_df = df.head(limit).copy()
    for col in preview_df.columns:
        if pd.api.types.is_datetime64_any_dtype(preview_df[col]):
            preview_df[col] = preview_df[col].dt.strftime("%Y-%m-%d")

    raw_records = preview_df.to_dict(orient="records")
    records: List[Dict[str, Any]] = []
    for row in raw_records:
        clean_row: Dict[str, Any] = {}
        for col, val in row.items():
            key = str(col)
            if pd.isna(val):
                clean_row[key] = None
            elif hasattr(val, "isoformat"):
                clean_row[key] = val.strftime("%Y-%m-%d")
            elif isinstance(val, bool):
                clean_row[key] = val
            elif isinstance(val, float):
                clean_row[key] = round(val, 2)
            elif isinstance(val, int):
                clean_row[key] = int(val)
            else:
                clean_row[key] = str(val)
        records.append(clean_row)
    return records
