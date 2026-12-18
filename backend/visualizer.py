"""
visualizer.py
Thread-safe Matplotlib chart generator using the object-oriented Figure API
(Figure + FigureCanvasAgg) instead of global pyplot state, ensuring concurrent
chart requests in Flask never collide. Supports all 6 required charts:
1. monthly_revenue
2. monthly_orders
3. product_performance
4. city_sales
5. category_revenue
6. revenue_distribution (Order/Transaction Revenue Distribution histogram + NumPy stats)
"""

from __future__ import annotations

import io
import os
from typing import Any, Dict, Optional

import matplotlib
matplotlib.use("Agg")

from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
import matplotlib.ticker as mticker
import numpy as np
import pandas as pd

from sales_analyzer import (
    compute_city_sales,
    compute_monthly_sales,
    compute_product_performance,
)

NAVY = "#0F172A"
SLATE_TEXT = "#334155"
MUTED_TEXT = "#64748B"
GRID_COLOR = "#E2E8F0"
BLUE_PRIMARY = "#1D4ED8"
BLUE_SOFT = "#93C5FD"
TEAL_ACCENT = "#0D9488"
PALETTE = [
    "#0F172A",
    "#1D4ED8",
    "#0D9488",
    "#3B82F6",
    "#14B8A6",
    "#64748B",
    "#94A3B8",
]


def _figure_to_png(fig: Figure) -> bytes:
    FigureCanvasAgg(fig)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=150, facecolor="#FFFFFF", bbox_inches="tight")
    buf.seek(0)
    return buf.getvalue()


def _apply_base_style(ax: Any) -> None:
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.spines["left"].set_color("#CBD5E1")
    ax.spines["bottom"].set_color("#CBD5E1")
    ax.tick_params(colors=SLATE_TEXT, labelsize=9.5)
    ax.set_facecolor("#FFFFFF")


def _currency_formatter(currency_symbol: str):
    def _fmt(x: float, _pos: Any = None) -> str:
        if abs(x) >= 1_000_000:
            return f"{currency_symbol}{x / 1_000_000:.1f}M"
        if abs(x) >= 1_000:
            return f"{currency_symbol}{x / 1_000:.1f}k"
        return f"{currency_symbol}{x:,.0f}"
    return mticker.FuncFormatter(_fmt)


def _render_empty_chart(title: str, message: str, figsize=(8, 4.2)) -> bytes:
    fig = Figure(figsize=figsize, dpi=150, facecolor="#FFFFFF")
    ax = fig.add_subplot(111)
    ax.set_facecolor("#F8FAFC")
    ax.text(0.5, 0.56, title, ha="center", va="center", fontsize=12, fontweight="bold", color=NAVY, transform=ax.transAxes)
    ax.text(0.5, 0.42, message, ha="center", va="center", fontsize=9.5, color=MUTED_TEXT, transform=ax.transAxes, wrap=True)
    ax.set_xticks([])
    ax.set_yticks([])
    for spine in ax.spines.values():
        spine.set_color(GRID_COLOR)
    return _figure_to_png(fig)


def render_chart_png(
    chart_type: str,
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str = "$",
    top_n: int = 10,
    save_path: Optional[str] = None,
    precomputed_monthly: Optional[Dict[str, Any]] = None,
    precomputed_products: Optional[Dict[str, Any]] = None,
    precomputed_cities: Optional[Dict[str, Any]] = None,
) -> bytes:
    """Thread-safely renders the requested Matplotlib chart type and returns PNG bytes."""
    if df is None or len(df) == 0:
        png_bytes = _render_empty_chart("No Dataset Loaded", "Upload and clean a CSV sales dataset to generate Matplotlib charts.")
    elif chart_type == "monthly_revenue":
        png_bytes = _render_monthly_revenue(df, capabilities, currency_symbol, precomputed_monthly)
    elif chart_type == "monthly_orders":
        png_bytes = _render_monthly_orders(df, capabilities, precomputed_monthly)
    elif chart_type == "product_performance":
        png_bytes = _render_product_performance(df, capabilities, currency_symbol, top_n=top_n, precomputed=precomputed_products)
    elif chart_type == "city_sales":
        png_bytes = _render_city_sales(df, capabilities, currency_symbol, precomputed=precomputed_cities)
    elif chart_type == "category_revenue":
        png_bytes = _render_category_revenue(df, capabilities, currency_symbol, precomputed=precomputed_products)
    elif chart_type == "revenue_distribution":
        png_bytes = _render_revenue_distribution_hist(df, capabilities, currency_symbol)
    else:
        png_bytes = _render_empty_chart("Unknown Chart Type", f"Chart '{chart_type}' is not supported.")

    if save_path:
        os.makedirs(os.path.dirname(save_path), exist_ok=True)
        with open(save_path, "wb") as f:
            f.write(png_bytes)

    return png_bytes


def _render_monthly_revenue(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str,
    precomputed: Optional[Dict[str, Any]] = None,
) -> bytes:
    monthly = precomputed or compute_monthly_sales(df, capabilities)
    months = monthly.get("months", [])
    if not months:
        return _render_empty_chart("Monthly Revenue Trend", "No valid Order Date values available for monthly aggregation.")

    labels = [m["month_label"] for m in months]
    revenues = [m["revenue"] for m in months]

    fig = Figure(figsize=(8.6, 4.2), dpi=150, facecolor="#FFFFFF")
    ax = fig.add_subplot(111)
    _apply_base_style(ax)

    x = np.arange(len(labels))
    ax.plot(x, revenues, color=BLUE_PRIMARY, linewidth=2.4, marker="o", markersize=6, markerfacecolor="#FFFFFF", markeredgewidth=2, label="Monthly Revenue", zorder=3)
    ax.fill_between(x, revenues, color=BLUE_PRIMARY, alpha=0.08, zorder=2)

    peak_idx = int(np.argmax(revenues))
    ax.scatter([peak_idx], [revenues[peak_idx]], color=TEAL_ACCENT, s=75, zorder=4, label=f"Peak: {labels[peak_idx]}")
    ax.annotate(
        f"{currency_symbol}{revenues[peak_idx]:,.0f}",
        xy=(peak_idx, revenues[peak_idx]),
        xytext=(0, 10),
        textcoords="offset points",
        ha="center",
        fontsize=8.5,
        fontweight="bold",
        color=TEAL_ACCENT,
    )

    ax.set_title("Monthly Revenue Trend", fontsize=12.5, fontweight="bold", color=NAVY, loc="left", pad=12)
    ax.set_xlabel("Order Month", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.set_ylabel(f"Revenue ({currency_symbol})", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.set_xticks(x)
    ax.set_xticklabels(labels, rotation=20 if len(labels) > 6 else 0, ha="right" if len(labels) > 6 else "center")
    ax.yaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.set_ylim(0, max(revenues) * 1.18 if max(revenues) > 0 else 100)
    ax.grid(axis="y", linestyle="--", linewidth=0.7, color=GRID_COLOR, alpha=0.9)
    ax.legend(frameon=False, loc="upper left", fontsize=8.8)

    return _figure_to_png(fig)


def _render_monthly_orders(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    precomputed: Optional[Dict[str, Any]] = None,
) -> bytes:
    monthly = precomputed or compute_monthly_sales(df, capabilities)
    months = monthly.get("months", [])
    if not months:
        return _render_empty_chart("Monthly Order Comparison", "No valid Order Date values available.")

    labels = [m["month_label"] for m in months]
    orders = [m["orders"] for m in months]
    units = [m["units"] for m in months]

    fig = Figure(figsize=(8.6, 4.0), dpi=150, facecolor="#FFFFFF")
    ax = fig.add_subplot(111)
    _apply_base_style(ax)

    x = np.arange(len(labels))
    width = 0.38
    bars1 = ax.bar(x - width / 2, orders, width=width, color=NAVY, label="Orders", zorder=3)
    bars2 = ax.bar(x + width / 2, units, width=width, color=TEAL_ACCENT, label="Units Sold", zorder=3)

    peak_val = max(units + orders) if (units or orders) else 10
    for bar in bars1:
        h = bar.get_height()
        ax.text(bar.get_x() + bar.get_width() / 2, h + peak_val * 0.015, f"{int(h)}", ha="center", va="bottom", fontsize=7.8, color=NAVY)
    for bar in bars2:
        h = bar.get_height()
        ax.text(bar.get_x() + bar.get_width() / 2, h + peak_val * 0.015, f"{int(h)}", ha="center", va="bottom", fontsize=7.8, color=TEAL_ACCENT)

    ax.set_title("Monthly Orders vs. Units Sold", fontsize=12.5, fontweight="bold", color=NAVY, loc="left", pad=12)
    ax.set_xlabel("Order Month", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.set_ylabel("Count", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.set_xticks(x)
    ax.set_xticklabels(labels, rotation=20 if len(labels) > 6 else 0, ha="right" if len(labels) > 6 else "center")
    ax.set_ylim(0, peak_val * 1.18 if peak_val > 0 else 10)
    ax.grid(axis="y", linestyle="--", linewidth=0.7, color=GRID_COLOR, alpha=0.9)
    ax.legend(frameon=False, loc="upper left", fontsize=8.8)

    return _figure_to_png(fig)


def _render_product_performance(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str,
    top_n: int = 10,
    precomputed: Optional[Dict[str, Any]] = None,
) -> bytes:
    perf = precomputed or compute_product_performance(df, capabilities)
    items = perf.get("all_products", [])[:top_n]
    if not items:
        return _render_empty_chart("Top Products by Revenue", "No product revenue data available.")

    items_rev = list(reversed(items))
    names = [p["product"][:28] + ("..." if len(p["product"]) > 28 else "") for p in items_rev]
    revs = [p["revenue"] for p in items_rev]
    colors = [BLUE_SOFT if i < len(items_rev) - 1 else TEAL_ACCENT for i in range(len(items_rev))]

    fig = Figure(figsize=(8.6, max(4.0, 0.42 * len(items_rev) + 1.4)), dpi=150, facecolor="#FFFFFF")
    ax = fig.add_subplot(111)
    _apply_base_style(ax)

    y = np.arange(len(names))
    bars = ax.barh(y, revs, height=0.62, color=colors, zorder=3)

    max_rev = max(revs) if revs else 1
    for i, bar in enumerate(bars):
        w = bar.get_width()
        is_top = i == len(bars) - 1
        ax.text(
            w + max_rev * 0.015,
            bar.get_y() + bar.get_height() / 2,
            f"{currency_symbol}{w:,.0f}",
            va="center",
            ha="left",
            fontsize=8.5,
            fontweight="bold" if is_top else "normal",
            color=TEAL_ACCENT if is_top else SLATE_TEXT,
        )

    ax.set_title(f"Top {len(items)} Products by Revenue", fontsize=12.5, fontweight="bold", color=NAVY, loc="left", pad=12)
    ax.set_xlabel(f"Total Revenue ({currency_symbol})", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.set_yticks(y)
    ax.set_yticklabels(names, fontsize=9)
    ax.xaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.set_xlim(0, max_rev * 1.18)
    ax.grid(axis="x", linestyle="--", linewidth=0.7, color=GRID_COLOR, alpha=0.9)

    return _figure_to_png(fig)


def _render_city_sales(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str,
    precomputed: Optional[Dict[str, Any]] = None,
) -> bytes:
    city_data = precomputed or compute_city_sales(df, capabilities)
    if not city_data.get("available"):
        return _render_empty_chart("City-Wise Sales Revenue", city_data.get("reason") or "City column unavailable.")
    cities = city_data.get("cities", [])[:12]
    if not cities:
        return _render_empty_chart("City-Wise Sales Revenue", "No city sales records found.")

    cities_rev = list(reversed(cities))
    names = [c["city"] for c in cities_rev]
    revs = [c["revenue"] for c in cities_rev]
    colors = [BLUE_PRIMARY if i == len(cities_rev) - 1 else "#64748B" for i in range(len(cities_rev))]

    fig = Figure(figsize=(8.6, max(3.8, 0.44 * len(cities_rev) + 1.4)), dpi=150, facecolor="#FFFFFF")
    ax = fig.add_subplot(111)
    _apply_base_style(ax)

    y = np.arange(len(names))
    bars = ax.barh(y, revs, height=0.6, color=colors, zorder=3)
    max_rev = max(revs) if revs else 1

    for i, bar in enumerate(bars):
        w = bar.get_width()
        is_top = i == len(bars) - 1
        ax.text(
            w + max_rev * 0.015,
            bar.get_y() + bar.get_height() / 2,
            f"{currency_symbol}{w:,.0f} ({cities_rev[i]['orders']} orders)",
            va="center",
            ha="left",
            fontsize=8.3,
            fontweight="bold" if is_top else "normal",
            color=BLUE_PRIMARY if is_top else SLATE_TEXT,
        )

    ax.set_title("City-Wise Sales Ranking", fontsize=12.5, fontweight="bold", color=NAVY, loc="left", pad=12)
    ax.set_xlabel(f"Total Revenue ({currency_symbol})", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.set_yticks(y)
    ax.set_yticklabels(names, fontsize=9)
    ax.xaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.set_xlim(0, max_rev * 1.28)
    ax.grid(axis="x", linestyle="--", linewidth=0.7, color=GRID_COLOR, alpha=0.9)

    return _figure_to_png(fig)


def _render_category_revenue(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str,
    precomputed: Optional[Dict[str, Any]] = None,
) -> bytes:
    perf = precomputed or compute_product_performance(df, capabilities)
    cats = perf.get("category_breakdown", [])

    if cats:
        title = "Category-Wise Revenue Share"
        slices = list(cats[:6])
        if len(cats) > 6:
            other_rev = sum(c["revenue"] for c in cats[6:])
            other_share = sum(c["revenue_share_pct"] for c in cats[6:])
            slices.append({"category": "Other", "revenue": other_rev, "revenue_share_pct": other_share})
        labels = [c["category"] for c in slices]
        values = [c["revenue"] for c in slices]
    else:
        prods = perf.get("all_products", [])
        if not prods:
            return _render_empty_chart("Category-Wise Revenue", "No category or product revenue data available.")
        title = "Revenue Share by Top Products"
        slices = list(prods[:5])
        if len(prods) > 5:
            other_rev = sum(p["revenue"] for p in prods[5:])
            slices.append({"product": "Other Products", "revenue": other_rev})
        labels = [p["product"][:22] for p in slices]
        values = [p["revenue"] for p in slices]

    total = sum(values)
    if total <= 0:
        return _render_empty_chart(title, "Total revenue is zero.")

    fig = Figure(figsize=(7.6, 4.2), dpi=150, facecolor="#FFFFFF")
    ax = fig.add_subplot(111)

    wedges, _ = ax.pie(
        values,
        startangle=140,
        colors=PALETTE[:len(values)],
        wedgeprops={"width": 0.42, "edgecolor": "#FFFFFF", "linewidth": 2},
    )

    ax.text(0, 0.06, "Total Revenue", ha="center", va="center", fontsize=8.5, color=MUTED_TEXT)
    ax.text(0, -0.09, f"{currency_symbol}{total:,.0f}", ha="center", va="center", fontsize=11.5, fontweight="bold", color=NAVY)

    legend_labels = [f"{lbl} — {currency_symbol}{val:,.0f} ({val / total * 100:.1f}%)" for lbl, val in zip(labels, values)]
    ax.legend(wedges, legend_labels, loc="center left", bbox_to_anchor=(0.98, 0.5), frameon=False, fontsize=8.5)
    ax.set_title(title, fontsize=12.5, fontweight="bold", color=NAVY, loc="left", pad=10)

    return _figure_to_png(fig)


def _render_revenue_distribution_hist(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str,
) -> bytes:
    """Renders an order/transaction revenue histogram with NumPy Mean & Median indicators."""
    if df is None or len(df) == 0 or "revenue" not in df.columns:
        return _render_empty_chart("Order Revenue Distribution", "No revenue values available.")

    if capabilities.get("order_id_available") and "order_id" in df.columns:
        series = df.groupby("order_id", dropna=True)["revenue"].sum()
        unit_label = "Order Value"
    else:
        series = pd.to_numeric(df["revenue"], errors="coerce").dropna()
        unit_label = "Transaction Revenue"

    vals = series.to_numpy(dtype=float)
    vals = vals[np.isfinite(vals) & (vals >= 0)]
    if len(vals) == 0:
        return _render_empty_chart("Order Revenue Distribution", "No positive revenue records available.")

    mean_val = float(np.mean(vals))
    median_val = float(np.median(vals))

    fig = Figure(figsize=(8.2, 4.2), dpi=150, facecolor="#FFFFFF")
    ax = fig.add_subplot(111)
    _apply_base_style(ax)

    bins = min(14, max(5, int(np.sqrt(len(vals))) + 2))
    ax.hist(vals, bins=bins, color=BLUE_SOFT, edgecolor="#FFFFFF", linewidth=1.2, zorder=3, label=f"{unit_label} Frequency")

    ax.axvline(mean_val, color=BLUE_PRIMARY, linestyle="--", linewidth=1.8, zorder=4, label=f"Mean: {currency_symbol}{mean_val:,.0f}")
    ax.axvline(median_val, color=TEAL_ACCENT, linestyle="-", linewidth=1.8, zorder=4, label=f"Median: {currency_symbol}{median_val:,.0f}")

    ax.set_title("Order Revenue Distribution", fontsize=12.5, fontweight="bold", color=NAVY, loc="left", pad=12)
    ax.set_xlabel(f"{unit_label} ({currency_symbol})", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.set_ylabel("Number of Orders", fontsize=9.5, color=SLATE_TEXT, labelpad=8)
    ax.xaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.yaxis.set_major_locator(mticker.MaxNLocator(integer=True))
    ax.grid(axis="y", linestyle="--", linewidth=0.7, color=GRID_COLOR, alpha=0.9)
    ax.legend(frameon=False, loc="upper right", fontsize=8.5)

    return _figure_to_png(fig)
