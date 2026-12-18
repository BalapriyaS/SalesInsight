"""
data_cleaner.py
Implements vectorized data inspection and cleaning using Pandas and NumPy:
- Missing value detection and handling strategies
- Duplicate row detection and removal
- Data type coercion (datetime, numeric quantity, unit price, and sales/revenue)
- Invalid record detection (negative/zero quantities, invalid prices/sales, unparseable dates)
- Before-and-after previews and detailed cleaning audit summaries
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from data_loader import CANONICAL_FIELDS, FIELD_LABELS, build_mapped_dataframe, serialize_preview_rows


def inspect_dataset(raw_df: pd.DataFrame, mapping: Dict[str, Optional[str]]) -> Dict[str, Any]:
    """
    Non-destructively inspects the mapped dataset for missing values, duplicates,
    type conversion issues, negative/zero quantities, invalid prices/sales, and invalid dates.
    """
    mapped = build_mapped_dataframe(raw_df, mapping)
    total_rows = int(len(mapped))
    active_fields = [f for f in CANONICAL_FIELDS if mapping.get(f) and mapping.get(f) in raw_df.columns]

    missing_by_column: List[Dict[str, Any]] = []
    total_missing_cells = 0
    for field in active_fields:
        col_series = mapped[field]
        is_na = col_series.isna()
        is_empty_str = (~is_na) & col_series.astype(str).str.strip().eq("")
        missing_count = int((is_na | is_empty_str).sum())
        total_missing_cells += missing_count
        missing_by_column.append({
            "field": field,
            "label": FIELD_LABELS[field],
            "source_column": mapping.get(field),
            "missing_count": missing_count,
            "missing_pct": round((missing_count / total_rows * 100), 2) if total_rows > 0 else 0.0,
        })

    duplicate_rows = int(raw_df.duplicated().sum())
    duplicate_order_ids = 0
    if "order_id" in active_fields:
        non_null_ids = mapped["order_id"].dropna()
        duplicate_order_ids = int(non_null_ids.duplicated().sum())

    invalid_dates = 0
    if "order_date" in active_fields:
        parsed_dates = pd.to_datetime(mapped["order_date"], errors="coerce")
        non_missing_date_mask = mapped["order_date"].notna() & mapped["order_date"].astype(str).str.strip().ne("")
        invalid_dates = int((parsed_dates.isna() & non_missing_date_mask).sum())

    non_numeric_quantities = 0
    negative_or_zero_quantities = 0
    if "quantity" in active_fields:
        qty_raw = mapped["quantity"]
        qty_non_missing = qty_raw.notna() & qty_raw.astype(str).str.strip().ne("")
        qty_num = pd.to_numeric(qty_raw, errors="coerce")
        non_numeric_quantities = int((qty_num.isna() & qty_non_missing).sum())
        negative_or_zero_quantities = int((qty_num.notna() & (qty_num <= 0)).sum())

    non_numeric_prices = 0
    invalid_prices = 0
    price_field = "unit_price" if "unit_price" in active_fields else ("total_sales" if "total_sales" in active_fields else None)
    if price_field:
        price_raw = mapped[price_field]
        price_non_missing = price_raw.notna() & price_raw.astype(str).str.strip().ne("")
        cleaned_price = price_raw.astype("string").str.replace(r"[$,€£,\s]", "", regex=True)
        price_num = pd.to_numeric(cleaned_price, errors="coerce")
        non_numeric_prices = int((price_num.isna() & price_non_missing).sum())
        invalid_prices = int((price_num.notna() & (price_num <= 0)).sum())

    total_invalid_records = (
        invalid_dates
        + non_numeric_quantities
        + negative_or_zero_quantities
        + non_numeric_prices
        + invalid_prices
    )

    warnings: List[Dict[str, str]] = []
    if total_missing_cells > 0:
        warnings.append({
            "severity": "warning",
            "type": "missing_values",
            "message": f"Detected {total_missing_cells} missing cell(s) across mapped columns.",
        })
    if duplicate_rows > 0:
        warnings.append({
            "severity": "warning",
            "type": "duplicates",
            "message": f"Found {duplicate_rows} exact duplicate record(s) in the combined dataset.",
        })
    if invalid_dates > 0:
        warnings.append({
            "severity": "error",
            "type": "invalid_dates",
            "message": f"Detected {invalid_dates} record(s) with unparseable Order Date values.",
        })
    if non_numeric_quantities > 0 or negative_or_zero_quantities > 0:
        warnings.append({
            "severity": "error",
            "type": "invalid_quantities",
            "message": (
                f"Found {negative_or_zero_quantities} non-positive quantity row(s) and "
                f"{non_numeric_quantities} non-numeric quantity value(s)."
            ),
        })
    if non_numeric_prices > 0 or invalid_prices > 0:
        warnings.append({
            "severity": "error",
            "type": "invalid_prices",
            "message": (
                f"Found {invalid_prices} zero/negative monetary row(s) and "
                f"{non_numeric_prices} non-numeric price/sales value(s)."
            ),
        })

    return {
        "total_rows": total_rows,
        "total_columns": int(len(raw_df.columns)),
        "total_missing_cells": total_missing_cells,
        "missing_by_column": missing_by_column,
        "duplicate_rows": duplicate_rows,
        "duplicate_order_ids": duplicate_order_ids,
        "invalid_dates": invalid_dates,
        "non_numeric_quantities": non_numeric_quantities,
        "negative_or_zero_quantities": negative_or_zero_quantities,
        "non_numeric_prices": non_numeric_prices,
        "invalid_prices": invalid_prices,
        "total_invalid_records": total_invalid_records,
        "warnings": warnings,
        "raw_preview": serialize_preview_rows(mapped[[c for c in active_fields]] if active_fields else mapped, limit=15),
    }


def clean_dataset(
    raw_df: pd.DataFrame,
    mapping: Dict[str, Optional[str]],
    options: Optional[Dict[str, Any]] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Executes vectorized Pandas & NumPy cleaning operations on a mapped copy of raw_df
    without modifying raw_df in place.
    """
    opts = {
        "missing_strategy": "drop_rows",  # 'drop_rows' | 'fill_median_mode' | 'fill_zero_unknown'
        "remove_duplicates": True,
        "coerce_types": True,
        "remove_invalid_dates": True,
        "remove_invalid_quantities": True,
        "remove_invalid_prices": True,
    }
    if options:
        opts.update(options)

    df = build_mapped_dataframe(raw_df, mapping)
    original_rows = int(len(df))
    active_fields = [f for f in CANONICAL_FIELDS if mapping.get(f) and mapping.get(f) in raw_df.columns]

    # Vectorized normalization of whitespace-only strings to pd.NA
    for field in active_fields:
        if df[field].dtype == object or pd.api.types.is_string_dtype(df[field]):
            stripped = df[field].astype("string").str.strip()
            df[field] = stripped.mask(stripped == "", pd.NA)

    missing_before = int(df[active_fields].isna().sum().sum()) if active_fields else 0
    actions_applied: List[str] = []

    # Step 1: Duplicate removal
    duplicates_removed = 0
    if opts.get("remove_duplicates", True):
        before_dup = len(df)
        df = df.drop_duplicates().reset_index(drop=True)
        duplicates_removed = int(before_dup - len(df))
        actions_applied.append(f"Removed {duplicates_removed} exact duplicate row(s) via pandas.DataFrame.drop_duplicates().")

    # Step 2: Data type correction (datetime & numeric)
    if opts.get("coerce_types", True):
        if "order_date" in active_fields:
            df["order_date"] = pd.to_datetime(df["order_date"], errors="coerce")
        if "quantity" in active_fields:
            df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce")
        for money_col in ("unit_price", "total_sales"):
            if money_col in active_fields:
                cleaned_price_str = df[money_col].astype("string").str.replace(r"[$,€£,\s]", "", regex=True)
                df[money_col] = pd.to_numeric(cleaned_price_str, errors="coerce")
        for text_col in ("product", "category", "city", "order_id", "customer"):
            if text_col in active_fields:
                df[text_col] = df[text_col].astype("string").str.strip()
        actions_applied.append("Coerced Order Date to datetime64 and Quantity / Price / Sales columns to numeric types.")

    # Step 3: Missing value handling
    strategy = opts.get("missing_strategy", "drop_rows")
    rows_dropped_missing = 0
    has_unit_price = "unit_price" in active_fields
    has_total_sales = "total_sales" in active_fields

    if strategy == "drop_rows":
        before_drop = len(df)
        required_present = [f for f in ("order_date", "product", "quantity") if f in active_fields]
        if has_unit_price:
            required_present.append("unit_price")
        elif has_total_sales:
            required_present.append("total_sales")
        df = df.dropna(subset=required_present).reset_index(drop=True)
        for opt_col, default_val in (
            ("category", "Uncategorized"),
            ("city", "Unspecified"),
            ("order_id", "N/A"),
            ("customer", "Unspecified"),
        ):
            if opt_col in active_fields and df[opt_col].isna().any():
                df[opt_col] = df[opt_col].fillna(default_val)
        rows_dropped_missing = int(before_drop - len(df))
        actions_applied.append(
            f"Dropped {rows_dropped_missing} row(s) missing critical fields and filled optional text blanks."
        )
    elif strategy == "fill_median_mode":
        before_drop = len(df)
        critical_text = [f for f in ("order_date", "product") if f in active_fields]
        if critical_text:
            df = df.dropna(subset=critical_text).reset_index(drop=True)
        rows_dropped_missing = int(before_drop - len(df))

        for num_col in ("quantity", "unit_price", "total_sales"):
            if num_col in active_fields and df[num_col].isna().any():
                valid_vals = df[num_col].dropna().to_numpy(dtype=float)
                median_val = float(np.median(valid_vals)) if len(valid_vals) > 0 else 0.0
                df[num_col] = df[num_col].fillna(round(median_val, 2))
        for cat_col, fallback in (
            ("category", "Uncategorized"),
            ("city", "Unspecified"),
            ("order_id", "N/A"),
            ("customer", "Unspecified"),
        ):
            if cat_col in active_fields and df[cat_col].isna().any():
                mode_series = df[cat_col].dropna().mode()
                fill_val = str(mode_series.iloc[0]) if len(mode_series) > 0 else fallback
                df[cat_col] = df[cat_col].fillna(fill_val)
        actions_applied.append(
            "Imputed missing numeric values using NumPy median and categorical columns using Pandas mode."
        )
    elif strategy == "fill_zero_unknown":
        before_drop = len(df)
        if "order_date" in active_fields:
            df = df.dropna(subset=["order_date"]).reset_index(drop=True)
        rows_dropped_missing = int(before_drop - len(df))
        if "product" in active_fields:
            df["product"] = df["product"].fillna("Unknown Product")
        if "quantity" in active_fields:
            df["quantity"] = df["quantity"].fillna(0)
        if "unit_price" in active_fields:
            df["unit_price"] = df["unit_price"].fillna(0.0)
        if "total_sales" in active_fields:
            df["total_sales"] = df["total_sales"].fillna(0.0)
        if "category" in active_fields:
            df["category"] = df["category"].fillna("Unknown")
        if "city" in active_fields:
            df["city"] = df["city"].fillna("Unknown")
        if "customer" in active_fields:
            df["customer"] = df["customer"].fillna("Unknown Customer")
        if "order_id" in active_fields:
            df["order_id"] = df["order_id"].fillna("N/A")
        actions_applied.append("Replaced missing numeric cells with 0 and missing text labels with 'Unknown'.")

    # Step 4: Invalid value exclusion
    invalid_dates_excluded = 0
    if opts.get("remove_invalid_dates", True) and "order_date" in active_fields:
        before_dates = len(df)
        df = df[df["order_date"].notna()].reset_index(drop=True)
        invalid_dates_excluded = int(before_dates - len(df))
        if invalid_dates_excluded > 0:
            actions_applied.append(f"Excluded {invalid_dates_excluded} row(s) with invalid Order Date values.")

    invalid_quantities_excluded = 0
    if opts.get("remove_invalid_quantities", True) and "quantity" in active_fields:
        before_qty = len(df)
        df = df[df["quantity"].notna() & (df["quantity"] > 0)].reset_index(drop=True)
        invalid_quantities_excluded = int(before_qty - len(df))
        if invalid_quantities_excluded > 0:
            actions_applied.append(
                f"Excluded {invalid_quantities_excluded} row(s) with negative, zero, or non-numeric Quantity."
            )

    invalid_prices_excluded = 0
    if opts.get("remove_invalid_prices", True):
        target_money_col = "unit_price" if has_unit_price else ("total_sales" if has_total_sales else None)
        if target_money_col:
            before_price = len(df)
            df = df[df[target_money_col].notna() & (df[target_money_col] > 0)].reset_index(drop=True)
            invalid_prices_excluded = int(before_price - len(df))
            if invalid_prices_excluded > 0:
                actions_applied.append(
                    f"Excluded {invalid_prices_excluded} row(s) with zero, negative, or non-numeric {FIELD_LABELS[target_money_col]}."
                )

    # Vectorized NumPy calculation: Revenue = Quantity * Unit Price (or Sales column directly)
    if len(df) > 0:
        qty_arr = pd.to_numeric(df["quantity"], errors="coerce").fillna(0.0).to_numpy(dtype=float) if "quantity" in active_fields else np.ones(len(df))
        if has_unit_price and not has_total_sales:
            price_arr = pd.to_numeric(df["unit_price"], errors="coerce").fillna(0.0).to_numpy(dtype=float)
            df["revenue"] = np.round(np.multiply(qty_arr, price_arr), 2)
        elif has_total_sales and not has_unit_price:
            sales_arr = pd.to_numeric(df["total_sales"], errors="coerce").fillna(0.0).to_numpy(dtype=float)
            df["revenue"] = np.round(sales_arr, 2)
            safe_qty = np.where(qty_arr > 0, qty_arr, 1.0)
            df["unit_price"] = np.round(np.divide(sales_arr, safe_qty), 2)
        elif has_total_sales and has_unit_price:
            sales_s = pd.to_numeric(df["total_sales"], errors="coerce")
            price_arr = pd.to_numeric(df["unit_price"], errors="coerce").fillna(0.0).to_numpy(dtype=float)
            computed_rev = np.round(np.multiply(qty_arr, price_arr), 2)
            df["revenue"] = np.where(sales_s.notna() & (sales_s > 0), np.round(sales_s.fillna(0.0).to_numpy(dtype=float), 2), computed_rev)
        else:
            df["revenue"] = 0.0
    else:
        df["revenue"] = 0.0

    if "order_id" not in active_fields and len(df) > 0:
        df["order_id"] = [f"ROW-{i + 1:04d}" for i in range(len(df))]

    if "order_date" in active_fields and len(df) > 0 and pd.api.types.is_datetime64_any_dtype(df["order_date"]):
        df = df.sort_values("order_date", ascending=True).reset_index(drop=True)

    missing_after = int(df[active_fields].isna().sum().sum()) if active_fields and len(df) > 0 else 0
    cleaned_rows = int(len(df))
    total_invalid_excluded = int(invalid_dates_excluded + invalid_quantities_excluded + invalid_prices_excluded)

    preview_cols = [c for c in ("order_id", "order_date", "product", "category", "customer", "city", "quantity", "unit_price", "revenue") if c in active_fields or c in ("order_id", "unit_price", "revenue")]
    summary = {
        "original_rows": original_rows,
        "cleaned_rows": cleaned_rows,
        "rows_removed_total": int(original_rows - cleaned_rows),
        "missing_values_before": missing_before,
        "missing_values_after": missing_after,
        "missing_values_handled": int(max(0, missing_before - missing_after)),
        "duplicates_removed": duplicates_removed,
        "rows_dropped_missing": rows_dropped_missing,
        "invalid_dates_excluded": invalid_dates_excluded,
        "invalid_quantities_excluded": invalid_quantities_excluded,
        "invalid_prices_excluded": invalid_prices_excluded,
        "total_invalid_excluded": total_invalid_excluded,
        "strategy_used": strategy,
        "actions_applied": actions_applied,
        "cleaned_preview": serialize_preview_rows(df[preview_cols], limit=15),
    }

    return df, summary


def prepare_working_copy_for_analysis(raw_df: pd.DataFrame, mapping: Dict[str, Optional[str]]) -> pd.DataFrame:
    """
    Creates a safe, non-mutating working DataFrame for immediate analytics before
    the user executes explicit cleaning.
    """
    df, _ = clean_dataset(
        raw_df,
        mapping,
        options={
            "missing_strategy": "drop_rows",
            "remove_duplicates": False,
            "coerce_types": True,
            "remove_invalid_dates": True,
            "remove_invalid_quantities": True,
            "remove_invalid_prices": True,
        },
    )
    return df
