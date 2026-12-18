"""
sales_analyzer.py
Performs core sales data aggregation, KPI computation, monthly trend & growth
analysis, product & category comparisons, city-wise rankings, and deterministic
rule-based business insights using Pandas and NumPy.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd


def _ensure_revenue_and_dates(df: pd.DataFrame) -> pd.DataFrame:
    """Ensures order_date is datetime64 and revenue = quantity * unit_price (or mapped Sales)."""
    work = df.copy()
    if "order_date" in work.columns and not pd.api.types.is_datetime64_any_dtype(work["order_date"]):
        work["order_date"] = pd.to_datetime(work["order_date"], errors="coerce")
    if "quantity" in work.columns:
        work["quantity"] = pd.to_numeric(work["quantity"], errors="coerce").fillna(0.0)
    if "unit_price" in work.columns:
        work["unit_price"] = pd.to_numeric(work["unit_price"], errors="coerce").fillna(0.0)
    if "revenue" not in work.columns:
        if "total_sales" in work.columns and work["total_sales"].notna().any():
            work["revenue"] = pd.to_numeric(work["total_sales"], errors="coerce").fillna(0.0)
        else:
            qty = work["quantity"].to_numpy(dtype=float) if "quantity" in work.columns else np.zeros(len(work))
            price = work["unit_price"].to_numpy(dtype=float) if "unit_price" in work.columns else np.zeros(len(work))
            work["revenue"] = np.round(np.multiply(qty, price), 2)
    else:
        work["revenue"] = pd.to_numeric(work["revenue"], errors="coerce").fillna(0.0)
    return work


def compute_dashboard_kpis(df: pd.DataFrame, capabilities: Dict[str, Any]) -> Dict[str, Any]:
    """Computes headline KPIs (Revenue, Orders, Units, AOV, Products, Customers) and recent transactions."""
    work = _ensure_revenue_and_dates(df)
    if len(work) == 0:
        return {
            "empty": True,
            "total_revenue": 0.0,
            "total_orders": 0,
            "units_sold": 0,
            "average_order_value": 0.0,
            "median_order_value": 0.0,
            "total_products": 0,
            "total_customers": None,
            "best_selling_product": None,
            "top_performing_city": None,
            "date_range": None,
            "recent_transactions": [],
        }

    total_revenue = round(float(np.sum(work["revenue"].to_numpy(dtype=float))), 2)
    units_sold = int(round(float(np.sum(work["quantity"].to_numpy(dtype=float)))))

    if capabilities.get("order_id_available") and "order_id" in work.columns:
        order_groups = work.groupby("order_id", dropna=True)["revenue"].sum()
        total_orders = int(len(order_groups))
        order_values = order_groups.to_numpy(dtype=float)
    else:
        total_orders = int(len(work))
        order_values = work["revenue"].to_numpy(dtype=float)

    average_order_value = round(total_revenue / total_orders, 2) if total_orders > 0 else 0.0
    median_order_value = round(float(np.median(order_values)), 2) if len(order_values) > 0 else 0.0

    total_products = int(work["product"].dropna().nunique()) if "product" in work.columns else 0
    total_customers: Optional[int] = None
    if capabilities.get("customer_analysis_available") and "customer" in work.columns and work["customer"].notna().any():
        total_customers = int(work["customer"].dropna().nunique())

    best_product = None
    if "product" in work.columns and work["product"].notna().any():
        prod_agg = (
            work.groupby("product", dropna=True)
            .agg(revenue=("revenue", "sum"), units=("quantity", "sum"))
            .sort_values(by=["revenue", "units"], ascending=False)
        )
        if len(prod_agg) > 0:
            top_name = str(prod_agg.index[0])
            best_product = {
                "name": top_name,
                "revenue": round(float(prod_agg.iloc[0]["revenue"]), 2),
                "units": int(round(float(prod_agg.iloc[0]["units"]))),
            }

    top_city = None
    if capabilities.get("city_analysis_available") and "city" in work.columns and work["city"].notna().any():
        city_agg = (
            work.groupby("city", dropna=True)
            .agg(revenue=("revenue", "sum"), orders=("order_id", "nunique") if "order_id" in work.columns else ("revenue", "count"))
            .sort_values(by="revenue", ascending=False)
        )
        if len(city_agg) > 0:
            top_city_name = str(city_agg.index[0])
            top_city = {
                "name": top_city_name,
                "revenue": round(float(city_agg.iloc[0]["revenue"]), 2),
                "orders": int(city_agg.iloc[0]["orders"]),
            }

    valid_dates = work["order_date"].dropna()
    date_range = None
    if len(valid_dates) > 0:
        date_range = {
            "start": valid_dates.min().strftime("%Y-%m-%d"),
            "end": valid_dates.max().strftime("%Y-%m-%d"),
        }

    # Vectorized recent transactions serialization
    recent_df = work.sort_values("order_date", ascending=False, na_position="last").head(15).copy()
    recent_df["order_date_str"] = recent_df["order_date"].dt.strftime("%Y-%m-%d").fillna("N/A")
    recent_records = recent_df.to_dict(orient="records")
    recent_transactions: List[Dict[str, Any]] = [
        {
            "order_id": str(r.get("order_id")) if pd.notna(r.get("order_id")) else "N/A",
            "order_date": str(r.get("order_date_str", "N/A")),
            "product": str(r.get("product")) if pd.notna(r.get("product")) else "Unknown",
            "category": str(r.get("category")) if pd.notna(r.get("category")) else "Uncategorized",
            "city": str(r.get("city")) if pd.notna(r.get("city")) else "Unspecified",
            "quantity": int(round(float(r.get("quantity", 0) or 0))),
            "unit_price": round(float(r.get("unit_price", 0.0) or 0.0), 2),
            "revenue": round(float(r.get("revenue", 0.0) or 0.0), 2),
        }
        for r in recent_records
    ]

    return {
        "empty": False,
        "total_revenue": total_revenue,
        "total_orders": total_orders,
        "units_sold": units_sold,
        "average_order_value": average_order_value,
        "median_order_value": median_order_value,
        "total_products": total_products,
        "total_customers": total_customers,
        "best_selling_product": best_product,
        "top_performing_city": top_city,
        "date_range": date_range,
        "recent_transactions": recent_transactions,
    }


def compute_monthly_sales(df: pd.DataFrame, capabilities: Dict[str, Any]) -> Dict[str, Any]:
    """Calculates monthly revenue, order count, units sold, AOV, and safe MoM growth %."""
    work = _ensure_revenue_and_dates(df)
    work = work[work["order_date"].notna()].copy()

    if len(work) == 0:
        return {
            "months": [],
            "highest_month": None,
            "lowest_month": None,
            "total_months": 0,
            "avg_monthly_revenue": 0.0,
            "total_revenue": 0.0,
            "total_orders": 0,
        }

    work["month_period"] = work["order_date"].dt.to_period("M")

    order_agg = ("order_id", "nunique") if capabilities.get("order_id_available") and "order_id" in work.columns else ("revenue", "count")
    grouped = (
        work.groupby("month_period")
        .agg(
            revenue=("revenue", "sum"),
            orders=order_agg,
            units=("quantity", "sum"),
        )
        .sort_index()
    )

    revenues = grouped["revenue"].to_numpy(dtype=float)
    orders_arr = grouped["orders"].to_numpy(dtype=int)

    months_list: List[Dict[str, Any]] = []
    for idx, (period, row) in enumerate(grouped.iterrows()):
        rev = round(float(row["revenue"]), 2)
        ord_cnt = int(row["orders"])
        units_cnt = int(round(float(row["units"])))
        aov = round(rev / ord_cnt, 2) if ord_cnt > 0 else 0.0

        mom_growth: Optional[float] = None
        if idx > 0:
            prev_rev = float(revenues[idx - 1])
            if prev_rev > 0:
                mom_growth = round(((rev - prev_rev) / prev_rev) * 100.0, 2)
            elif rev == 0:
                mom_growth = 0.0
            else:
                mom_growth = None

        months_list.append({
            "month_key": str(period),
            "month_label": period.strftime("%b %Y"),
            "revenue": rev,
            "orders": ord_cnt,
            "units": units_cnt,
            "avg_order_value": aov,
            "mom_growth_pct": mom_growth,
        })

    peak_idx = int(np.argmax(revenues))
    low_idx = int(np.argmin(revenues))
    avg_monthly = round(float(np.mean(revenues)), 2) if len(revenues) > 0 else 0.0

    return {
        "months": months_list,
        "highest_month": months_list[peak_idx],
        "lowest_month": months_list[low_idx],
        "total_months": len(months_list),
        "avg_monthly_revenue": avg_monthly,
        "total_revenue": round(float(np.sum(revenues)), 2),
        "total_orders": int(np.sum(orders_arr)),
    }


def compute_product_performance(df: pd.DataFrame, capabilities: Dict[str, Any]) -> Dict[str, Any]:
    """Computes top-10 revenue & units rankings, bottom performers, and category breakdown."""
    work = _ensure_revenue_and_dates(df)
    if len(work) == 0 or "product" not in work.columns or not work["product"].notna().any():
        return {
            "total_products": 0,
            "top_5_by_units": [],
            "top_10_by_units": [],
            "top_10_by_revenue": [],
            "lowest_performing": [],
            "all_products": [],
            "category_breakdown": [],
            "category_available": False,
        }

    total_rev = float(np.sum(work["revenue"].to_numpy(dtype=float)))
    has_category = bool(capabilities.get("category_analysis_available") and "category" in work.columns and work["category"].notna().any())

    agg_dict: Dict[str, Any] = {
        "revenue": ("revenue", "sum"),
        "units_sold": ("quantity", "sum"),
        "orders": ("order_id", "nunique") if capabilities.get("order_id_available") and "order_id" in work.columns else ("revenue", "count"),
        "avg_unit_price": ("unit_price", "mean") if "unit_price" in work.columns else ("revenue", "mean"),
    }
    if has_category:
        agg_dict["category"] = ("category", "first")

    prod_df = work.groupby("product", dropna=True).agg(**agg_dict).reset_index()
    prod_df = prod_df.sort_values("revenue", ascending=False).reset_index(drop=True)

    prod_records = prod_df.to_dict(orient="records")
    all_products: List[Dict[str, Any]] = []
    for idx, row in enumerate(prod_records):
        rev = round(float(row["revenue"]), 2)
        units = int(round(float(row["units_sold"])))
        orders = int(row["orders"])
        avg_price = round(float(row["avg_unit_price"]), 2)
        share_pct = round((rev / total_rev) * 100.0, 2) if total_rev > 0 else 0.0
        cat_val = row.get("category")
        all_products.append({
            "rank": idx + 1,
            "product": str(row["product"]),
            "category": str(cat_val) if has_category and pd.notna(cat_val) else ("Uncategorized" if has_category else "N/A"),
            "units_sold": units,
            "revenue": rev,
            "orders": orders,
            "avg_unit_price": avg_price,
            "revenue_share_pct": share_pct,
        })

    top_10_by_units = sorted(all_products, key=lambda x: (-x["units_sold"], -x["revenue"]))[:10]
    top_5_by_units = top_10_by_units[:5]
    top_10_by_revenue = all_products[:10]
    lowest_performing = sorted(all_products, key=lambda x: (x["revenue"], x["units_sold"]))[:5]

    category_breakdown: List[Dict[str, Any]] = []
    if has_category:
        cat_df = (
            work.groupby("category", dropna=True)
            .agg(
                revenue=("revenue", "sum"),
                units_sold=("quantity", "sum"),
                orders=("order_id", "nunique") if capabilities.get("order_id_available") and "order_id" in work.columns else ("revenue", "count"),
                product_count=("product", "nunique"),
            )
            .sort_values("revenue", ascending=False)
            .reset_index()
        )
        for row in cat_df.to_dict(orient="records"):
            rev = round(float(row["revenue"]), 2)
            share_pct = round((rev / total_rev) * 100.0, 2) if total_rev > 0 else 0.0
            category_breakdown.append({
                "category": str(row["category"]),
                "revenue": rev,
                "units_sold": int(round(float(row["units_sold"]))),
                "orders": int(row["orders"]),
                "product_count": int(row["product_count"]),
                "revenue_share_pct": share_pct,
            })

    return {
        "total_products": len(all_products),
        "top_5_by_units": top_5_by_units,
        "top_10_by_units": top_10_by_units,
        "top_10_by_revenue": top_10_by_revenue,
        "lowest_performing": lowest_performing,
        "all_products": all_products,
        "category_breakdown": category_breakdown,
        "category_available": has_category,
    }


def compute_city_sales(df: pd.DataFrame, capabilities: Dict[str, Any]) -> Dict[str, Any]:
    """Computes city-wise revenue, order counts, units sold, and rankings."""
    if not capabilities.get("city_analysis_available") or "city" not in df.columns or not df["city"].notna().any():
        return {
            "available": False,
            "reason": "The uploaded dataset does not contain a mapped City column. Map a location/city column during upload to unlock geographical sales analysis.",
            "cities": [],
            "highest_city": None,
            "lowest_city": None,
            "total_cities": 0,
        }

    work = _ensure_revenue_and_dates(df)
    total_rev = float(np.sum(work["revenue"].to_numpy(dtype=float)))
    order_agg = ("order_id", "nunique") if capabilities.get("order_id_available") and "order_id" in work.columns else ("revenue", "count")

    city_df = (
        work.groupby("city", dropna=True)
        .agg(
            revenue=("revenue", "sum"),
            orders=order_agg,
            units_sold=("quantity", "sum"),
        )
        .sort_values("revenue", ascending=False)
        .reset_index()
    )

    cities: List[Dict[str, Any]] = []
    for idx, row in enumerate(city_df.to_dict(orient="records")):
        rev = round(float(row["revenue"]), 2)
        orders = int(row["orders"])
        units = int(round(float(row["units_sold"])))
        aov = round(rev / orders, 2) if orders > 0 else 0.0
        share_pct = round((rev / total_rev) * 100.0, 2) if total_rev > 0 else 0.0
        cities.append({
            "rank": idx + 1,
            "city": str(row["city"]),
            "revenue": rev,
            "orders": orders,
            "units_sold": units,
            "avg_order_value": aov,
            "revenue_share_pct": share_pct,
        })

    return {
        "available": True,
        "reason": None,
        "cities": cities,
        "highest_city": cities[0] if cities else None,
        "lowest_city": cities[-1] if cities else None,
        "total_cities": len(cities),
        "total_revenue": round(total_rev, 2),
    }


def generate_business_insights(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str = "$",
    kpis: Optional[Dict[str, Any]] = None,
    monthly: Optional[Dict[str, Any]] = None,
    products: Optional[Dict[str, Any]] = None,
    cities: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, str]]:
    """
    Generates deterministic, rule-based business observations strictly from
    actual Pandas/NumPy aggregations covering monthly, product, quantity,
    geographic, category, low-performing, and revenue momentum questions.
    """
    kpis = kpis or compute_dashboard_kpis(df, capabilities)
    if kpis.get("empty"):
        return []

    monthly = monthly or compute_monthly_sales(df, capabilities)
    products = products or compute_product_performance(df, capabilities)
    cities = cities or compute_city_sales(df, capabilities)

    insights: List[Dict[str, str]] = []
    fmt = lambda v: f"{currency_symbol}{v:,.2f}"

    # 1. Highest & lowest revenue month
    high_m = monthly.get("highest_month")
    low_m = monthly.get("lowest_month")
    if high_m and low_m and monthly["total_months"] > 1:
        spread = high_m["revenue"] - low_m["revenue"]
        insights.append({
            "category": "Monthly Performance",
            "title": f"Highest revenue recorded in {high_m['month_label']}",
            "detail": (
                f"{high_m['month_label']} generated {fmt(high_m['revenue'])} across {high_m['orders']} order(s), "
                f"outperforming the lowest month ({low_m['month_label']} at {fmt(low_m['revenue'])}) by {fmt(spread)}."
            ),
        })
    elif high_m:
        insights.append({
            "category": "Monthly Performance",
            "title": f"Single-month dataset ({high_m['month_label']})",
            "detail": f"{high_m['month_label']} recorded {fmt(high_m['revenue'])} from {high_m['orders']} order(s).",
        })

    # 2. Month-over-month revenue change
    months = monthly.get("months", [])
    growth_vals = [(m["month_label"], m["mom_growth_pct"]) for m in months if m["mom_growth_pct"] is not None]
    if growth_vals:
        latest_label, latest_growth = growth_vals[-1]
        best_g_label, best_g_val = max(growth_vals, key=lambda x: x[1])
        direction = "grew" if latest_growth >= 0 else "declined"
        overall_change = ""
        if len(months) >= 2 and months[0]["revenue"] > 0:
            net_pct = ((months[-1]["revenue"] - months[0]["revenue"]) / months[0]["revenue"]) * 100.0
            overall_change = f" Overall revenue shifted {net_pct:+.1f}% from {months[0]['month_label']} to {months[-1]['month_label']}."
        insights.append({
            "category": "Revenue Momentum",
            "title": f"Latest month {direction} by {abs(latest_growth):.1f}%",
            "detail": (
                f"In {latest_label}, revenue {direction} {abs(latest_growth):.1f}% month-over-month. "
                f"The strongest monthly expansion occurred in {best_g_label} ({best_g_val:+.1f}%).{overall_change}"
            ),
        })

    # 3. Highest revenue product
    top_prods = products.get("top_10_by_revenue", [])
    if top_prods:
        leader = top_prods[0]
        top3_share = sum(p["revenue_share_pct"] for p in top_prods[:3])
        insights.append({
            "category": "Product Revenue Leader",
            "title": f"{leader['product']} generated the highest revenue",
            "detail": (
                f"{leader['product']} contributed {fmt(leader['revenue'])} ({leader['revenue_share_pct']:.1f}% of total revenue "
                f"across {leader['units_sold']:,} units). The top 3 products account for {top3_share:.1f}% of total sales."
            ),
        })

    # 4. Highest unit volume product
    top_units = products.get("top_10_by_units", [])
    if top_units:
        vol_leader = top_units[0]
        insights.append({
            "category": "Unit Volume Leader",
            "title": f"{vol_leader['product']} sold the highest unit quantity",
            "detail": (
                f"{vol_leader['product']} led volume with {vol_leader['units_sold']:,} unit(s) sold across "
                f"{vol_leader['orders']:,} order(s), generating {fmt(vol_leader['revenue'])}."
            ),
        })

    # 5. Geographic leader
    if cities.get("available") and cities.get("highest_city") and cities.get("lowest_city"):
        top_c = cities["highest_city"]
        low_c = cities["lowest_city"]
        if cities["total_cities"] > 1:
            insights.append({
                "category": "Geographic Performance",
                "title": f"{top_c['city']} generated the highest regional revenue",
                "detail": (
                    f"{top_c['city']} delivered {fmt(top_c['revenue'])} ({top_c['revenue_share_pct']:.1f}% of revenue across "
                    f"{top_c['orders']} orders), while {low_c['city']} generated {fmt(low_c['revenue'])} ({low_c['revenue_share_pct']:.1f}%)."
                ),
            })

    # 6. Category contribution
    cat_list = products.get("category_breakdown", [])
    if cat_list:
        top_cat = cat_list[0]
        insights.append({
            "category": "Category Contribution",
            "title": f"{top_cat['category']} contributed the largest category share",
            "detail": (
                f"{top_cat['category']} generated {fmt(top_cat['revenue'])} ({top_cat['revenue_share_pct']:.1f}% share) "
                f"across {top_cat['product_count']} distinct product(s). Average order value is {fmt(kpis['average_order_value'])} "
                f"(median {fmt(kpis['median_order_value'])})."
            ),
        })

    # 7. Comparatively low sales products
    low_prods = products.get("lowest_performing", [])
    if len(low_prods) > 0 and products["total_products"] > 3:
        bottom_names = ", ".join(p["product"] for p in low_prods[:2])
        bottom_rev = sum(p["revenue"] for p in low_prods[:2])
        bottom_share = sum(p["revenue_share_pct"] for p in low_prods[:2])
        insights.append({
            "category": "Low-Sales Products",
            "title": f"Lowest sales recorded for {low_prods[0]['product']}",
            "detail": (
                f"The lowest-revenue items ({bottom_names}) generated a combined {fmt(bottom_rev)} "
                f"({bottom_share:.1f}% of total revenue), indicating opportunities for bundling or promotional review."
            ),
        })

    return insights
