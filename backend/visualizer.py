"""
visualizer.py
Thread-safe Matplotlib chart generator using the object-oriented Figure API
(Figure + FigureCanvasAgg) with constrained_layout=True, dynamic label-collision
avoidance, compact $K/$M formatting, rotated long axis labels, and responsive
sizing across all 6 SalesInsight charts:
1. monthly_revenue
2. monthly_orders
3. product_performance
4. city_sales
5. category_revenue
6. revenue_distribution
"""

from __future__ import annotations

import io
import os
from typing import Any, Dict, List, Optional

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


def _format_compact_currency(val: float, currency_symbol: str, decimals_k: int = 1) -> str:
    """Formats large monetary figures clearly (e.g. $12.5K, $1.4M, $979)."""
    abs_val = abs(val)
    sign = "-" if val < 0 else ""
    if abs_val >= 1_000_000:
        return f"{sign}{currency_symbol}{abs_val / 1_000_000:.2f}M"
    if abs_val >= 1_000:
        formatted = f"{abs_val / 1_000:.{decimals_k}f}"
        if formatted.endswith(".0"):
            formatted = formatted[:-2]
        return f"{sign}{currency_symbol}{formatted}K"
    return f"{sign}{currency_symbol}{abs_val:,.0f}"


def _currency_formatter(currency_symbol: str):
    def _fmt(x: float, _pos: Any = None) -> str:
        return _format_compact_currency(float(x), currency_symbol, decimals_k=1)
    return mticker.FuncFormatter(_fmt)


def _figure_to_png(fig: Figure) -> bytes:
    FigureCanvasAgg(fig)
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=160, facecolor="#FFFFFF", bbox_inches="tight", pad_inches=0.22)
    buf.seek(0)
    return buf.getvalue()


def _create_figure(figsize=(9.2, 4.6)) -> Figure:
    fig = Figure(figsize=figsize, dpi=160, facecolor="#FFFFFF", constrained_layout=True)
    fig.set_constrained_layout_pads(w_pad=0.10, h_pad=0.12, hspace=0.10, wspace=0.08)
    return fig


def _apply_base_style(ax: Any, tick_size: float = 10.0) -> None:
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.spines["left"].set_color("#CBD5E1")
    ax.spines["bottom"].set_color("#CBD5E1")
    ax.tick_params(axis="both", colors=SLATE_TEXT, labelsize=tick_size, pad=6)
    ax.set_facecolor("#FFFFFF")


def _truncate_label(text: str, max_len: int = 28) -> str:
    s = str(text).strip()
    return s[: max_len - 1] + "…" if len(s) > max_len else s


def _render_empty_chart(title: str, message: str, figsize=(8.6, 4.4)) -> bytes:
    fig = _create_figure(figsize=figsize)
    ax = fig.add_subplot(111)
    ax.set_facecolor("#F8FAFC")
    ax.text(0.5, 0.56, title, ha="center", va="center", fontsize=13, fontweight="bold", color=NAVY, transform=ax.transAxes)
    ax.text(0.5, 0.42, message, ha="center", va="center", fontsize=10, color=MUTED_TEXT, transform=ax.transAxes, wrap=True)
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
    n = len(labels)

    fig_width = max(9.0, min(12.0, 0.85 * n + 4.2))
    fig = _create_figure(figsize=(fig_width, 4.7))
    ax = fig.add_subplot(111)
    tick_font = 9.0 if n > 9 else 10.0
    _apply_base_style(ax, tick_size=tick_font)

    x = np.arange(n)
    ax.plot(
        x,
        revenues,
        color=BLUE_PRIMARY,
        linewidth=2.5,
        marker="o",
        markersize=6.5,
        markerfacecolor="#FFFFFF",
        markeredgewidth=2.2,
        label="Monthly Revenue",
        zorder=3,
    )
    ax.fill_between(x, revenues, color=BLUE_PRIMARY, alpha=0.08, zorder=2)

    peak_idx = int(np.argmax(revenues))
    max_rev = max(revenues) if revenues else 100.0
    ax.scatter([peak_idx], [revenues[peak_idx]], color=TEAL_ACCENT, s=90, zorder=4, label=f"Peak: {labels[peak_idx]}")

    # Dynamic value labels on points with vertical collision avoidance
    val_font = 8.2 if n > 8 else 9.0
    for idx, rev in enumerate(revenues):
        is_peak = idx == peak_idx
        prev_v = revenues[idx - 1] if idx > 0 else rev
        next_v = revenues[idx + 1] if idx < n - 1 else rev

        # Place label below if it is a local trough between higher neighbors (and well above baseline)
        is_local_dip = (0 < idx < n - 1) and (rev < prev_v) and (rev < next_v) and (rev > max_rev * 0.25)
        if is_local_dip and not is_peak:
            y_off = -16
            va = "top"
        elif is_peak:
            y_off = 12
            va = "bottom"
        else:
            # Stagger slightly if adjacent to a similar-height neighbor
            close_to_prev = idx > 0 and abs(rev - prev_v) < max_rev * 0.06
            y_off = 15 if (close_to_prev and idx % 2 == 1) else 9
            va = "bottom"

        ha = "center"
        if n > 8 and idx == 0:
            ha = "left"
        elif n > 8 and idx == n - 1:
            ha = "right"

        ax.annotate(
            _format_compact_currency(rev, currency_symbol),
            xy=(idx, rev),
            xytext=(0, y_off),
            textcoords="offset points",
            ha=ha,
            va=va,
            fontsize=val_font,
            fontweight="bold" if is_peak else "medium",
            color=TEAL_ACCENT if is_peak else SLATE_TEXT,
            bbox={"boxstyle": "round,pad=0.18", "facecolor": "#FFFFFF", "edgecolor": "none", "alpha": 0.85},
            zorder=5,
        )

    ax.set_title("Monthly Revenue Trend", fontsize=13, fontweight="bold", color=NAVY, loc="left", pad=26)
    ax.set_xlabel("Order Month", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.set_ylabel(f"Revenue ({currency_symbol})", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.set_xticks(x)
    rotate_deg = 28 if n > 5 else 0
    ax.set_xticklabels(labels, rotation=rotate_deg, ha="right" if rotate_deg > 0 else "center")
    ax.set_xlim(-0.55, max(0.55, n - 0.45))
    ax.yaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.set_ylim(0, max_rev * 1.24 if max_rev > 0 else 100)
    ax.grid(axis="y", linestyle="--", linewidth=0.75, color=GRID_COLOR, alpha=0.9)
    ax.legend(
        frameon=False,
        loc="lower right",
        bbox_to_anchor=(1.0, 1.02),
        ncol=2,
        fontsize=9.2,
    )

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
    n = len(labels)

    fig_width = max(9.2, min(12.2, 0.90 * n + 4.2))
    fig = _create_figure(figsize=(fig_width, 4.7))
    ax = fig.add_subplot(111)
    tick_font = 9.0 if n > 9 else 10.0
    _apply_base_style(ax, tick_size=tick_font)

    x = np.arange(n)
    width = 0.34
    offset = 0.19
    bars1 = ax.bar(x - offset, orders, width=width, color=NAVY, label="Orders", zorder=3)
    bars2 = ax.bar(x + offset, units, width=width, color=TEAL_ACCENT, label="Units Sold", zorder=3)

    peak_val = max(units + orders) if (units or orders) else 10
    val_font = 7.4 if n > 9 else (8.0 if n > 6 else 8.8)

    for idx, (b1, b2) in enumerate(zip(bars1, bars2)):
        h1 = b1.get_height()
        h2 = b2.get_height()
        close_pair = abs(h1 - h2) < peak_val * 0.08
        pad1 = peak_val * 0.018
        pad2 = peak_val * (0.068 if close_pair and h2 >= h1 else 0.018)
        if close_pair and h1 > h2:
            pad1 = peak_val * 0.068

        ax.text(
            b1.get_x() + b1.get_width() / 2,
            h1 + pad1,
            f"{int(h1):,}",
            ha="center",
            va="bottom",
            fontsize=val_font,
            fontweight="medium",
            color=NAVY,
        )
        ax.text(
            b2.get_x() + b2.get_width() / 2,
            h2 + pad2,
            f"{int(h2):,}",
            ha="center",
            va="bottom",
            fontsize=val_font,
            fontweight="medium",
            color=TEAL_ACCENT,
        )

    ax.set_title("Monthly Orders vs. Units Sold", fontsize=13, fontweight="bold", color=NAVY, loc="left", pad=26)
    ax.set_xlabel("Order Month", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.set_ylabel("Count", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.set_xticks(x)
    rotate_deg = 28 if n > 5 else 0
    ax.set_xticklabels(labels, rotation=rotate_deg, ha="right" if rotate_deg > 0 else "center")
    ax.set_xlim(-0.6, max(0.6, n - 0.4))
    ax.set_ylim(0, peak_val * 1.24 if peak_val > 0 else 10)
    ax.yaxis.set_major_locator(mticker.MaxNLocator(integer=True))
    ax.grid(axis="y", linestyle="--", linewidth=0.75, color=GRID_COLOR, alpha=0.9)
    ax.legend(
        frameon=False,
        loc="lower right",
        bbox_to_anchor=(1.0, 1.02),
        ncol=2,
        fontsize=9.2,
    )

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
    names = [_truncate_label(p["product"], 30) for p in items_rev]
    revs = [p["revenue"] for p in items_rev]
    colors = [BLUE_SOFT if i < len(items_rev) - 1 else TEAL_ACCENT for i in range(len(items_rev))]

    n = len(items_rev)
    fig = _create_figure(figsize=(9.2, max(4.6, 0.48 * n + 1.5)))
    ax = fig.add_subplot(111)
    _apply_base_style(ax, tick_size=9.5)

    y = np.arange(n)
    bars = ax.barh(y, revs, height=0.62, color=colors, zorder=3)

    max_rev = max(revs) if revs else 1.0
    for i, bar in enumerate(bars):
        w = bar.get_width()
        is_top = i == len(bars) - 1
        label_text = _format_compact_currency(w, currency_symbol)
        ax.text(
            w + max_rev * 0.018,
            bar.get_y() + bar.get_height() / 2,
            label_text,
            va="center",
            ha="left",
            fontsize=9.2,
            fontweight="bold" if is_top else "medium",
            color=TEAL_ACCENT if is_top else SLATE_TEXT,
        )

    ax.set_title(f"Top {len(items)} Products by Revenue", fontsize=13, fontweight="bold", color=NAVY, loc="left", pad=14)
    ax.set_xlabel(f"Total Revenue ({currency_symbol})", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.set_yticks(y)
    ax.set_yticklabels(names, fontsize=9.5)
    ax.xaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.set_xlim(0, max_rev * 1.26)
    ax.grid(axis="x", linestyle="--", linewidth=0.75, color=GRID_COLOR, alpha=0.9)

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
    names = [_truncate_label(c["city"], 22) for c in cities_rev]
    revs = [c["revenue"] for c in cities_rev]
    colors = [BLUE_PRIMARY if i == len(cities_rev) - 1 else "#64748B" for i in range(len(cities_rev))]

    n = len(cities_rev)
    fig = _create_figure(figsize=(9.2, max(4.4, 0.50 * n + 1.5)))
    ax = fig.add_subplot(111)
    _apply_base_style(ax, tick_size=9.5)

    y = np.arange(n)
    bars = ax.barh(y, revs, height=0.60, color=colors, zorder=3)
    max_rev = max(revs) if revs else 1.0

    for i, bar in enumerate(bars):
        w = bar.get_width()
        is_top = i == len(bars) - 1
        orders_cnt = cities_rev[i]["orders"]
        order_word = "order" if orders_cnt == 1 else "orders"
        ax.text(
            w + max_rev * 0.018,
            bar.get_y() + bar.get_height() / 2,
            f"{_format_compact_currency(w, currency_symbol)} ({orders_cnt} {order_word})",
            va="center",
            ha="left",
            fontsize=9.0,
            fontweight="bold" if is_top else "medium",
            color=BLUE_PRIMARY if is_top else SLATE_TEXT,
        )

    ax.set_title("City-Wise Sales Ranking", fontsize=13, fontweight="bold", color=NAVY, loc="left", pad=14)
    ax.set_xlabel(f"Total Revenue ({currency_symbol})", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.set_yticks(y)
    ax.set_yticklabels(names, fontsize=9.5)
    ax.xaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.set_xlim(0, max_rev * 1.40)
    ax.grid(axis="x", linestyle="--", linewidth=0.75, color=GRID_COLOR, alpha=0.9)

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
            slices.append({"category": "Other Categories", "revenue": other_rev})
        labels = [_truncate_label(c["category"], 20) for c in slices]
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
        labels = [_truncate_label(p["product"], 20) for p in slices]
        values = [p["revenue"] for p in slices]

    total = sum(values)
    if total <= 0:
        return _render_empty_chart(title, "Total revenue is zero.")

    # Dedicated 2-column grid prevents legend text from ever squeezing or overlapping the donut ring
    fig = _create_figure(figsize=(8.8, 4.6))
    gs = fig.add_gridspec(1, 2, width_ratios=[1.0, 1.1], wspace=0.04)
    ax_pie = fig.add_subplot(gs[0, 0])
    ax_leg = fig.add_subplot(gs[0, 1])

    slice_colors = PALETTE[: len(values)]
    wedges, _ = ax_pie.pie(
        values,
        startangle=140,
        colors=slice_colors,
        radius=1.02,
        wedgeprops={"width": 0.42, "edgecolor": "#FFFFFF", "linewidth": 2.2},
    )
    ax_pie.set_aspect("equal")
    ax_pie.text(0, 0.09, "Total Revenue", ha="center", va="center", fontsize=9.5, color=MUTED_TEXT)
    ax_pie.text(0, -0.10, _format_compact_currency(total, currency_symbol), ha="center", va="center", fontsize=13, fontweight="bold", color=NAVY)

    ax_leg.axis("off")
    legend_labels = [
        f"{lbl} — {_format_compact_currency(val, currency_symbol)} ({val / total * 100:.1f}%)"
        for lbl, val in zip(labels, values)
    ]
    ax_leg.legend(
        wedges,
        legend_labels,
        loc="center left",
        frameon=False,
        fontsize=9.6,
        labelspacing=0.9,
        handlelength=1.4,
        handletextpad=0.8,
    )
    fig.suptitle(title, x=0.02, ha="left", fontsize=13, fontweight="bold", color=NAVY)

    return _figure_to_png(fig)


def _render_revenue_distribution_hist(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    currency_symbol: str,
) -> bytes:
    """Renders an order/transaction revenue histogram with non-overlapping Mean/Median callouts."""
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

    fig = _create_figure(figsize=(9.0, 4.7))
    ax = fig.add_subplot(111)
    _apply_base_style(ax, tick_size=10.0)

    bins = min(12, max(5, int(np.sqrt(len(vals))) + 2))
    counts, edges, patches = ax.hist(
        vals,
        bins=bins,
        color=BLUE_SOFT,
        edgecolor="#FFFFFF",
        linewidth=1.3,
        zorder=3,
        label="Orders per Bracket",
    )

    max_count = max(counts) if len(counts) > 0 else 1
    bar_label_font = 8.4 if len(counts) > 9 else 9.0
    for count, patch in zip(counts, patches):
        if count > 0:
            cx = patch.get_x() + patch.get_width() / 2
            ax.text(
                cx,
                count + max_count * 0.022,
                f"{int(count)}",
                ha="center",
                va="bottom",
                fontsize=bar_label_font,
                fontweight="medium",
                color=SLATE_TEXT,
            )

    ax.axvline(
        mean_val,
        color=BLUE_PRIMARY,
        linestyle="--",
        linewidth=2.0,
        zorder=4,
        label=f"Mean: {_format_compact_currency(mean_val, currency_symbol)}",
    )
    ax.axvline(
        median_val,
        color=TEAL_ACCENT,
        linestyle="-",
        linewidth=2.0,
        zorder=4,
        label=f"Median: {_format_compact_currency(median_val, currency_symbol)}",
    )

    # Smart non-overlapping callouts strictly above the tallest bar's count label
    x_span = max(1.0, float(edges[-1] - edges[0]))
    gap_pct = abs(mean_val - median_val) / x_span
    top_y_mean = max_count * 1.29
    top_y_med = max_count * (1.18 if gap_pct < 0.20 else 1.29)
    mean_ha = "left" if mean_val >= median_val else "right"
    med_ha = "right" if median_val <= mean_val else "left"
    mean_x_off = 5 if mean_ha == "left" else -5
    med_x_off = -5 if med_ha == "right" else 5

    ax.annotate(
        f"Mean {_format_compact_currency(mean_val, currency_symbol)}",
        xy=(mean_val, top_y_mean),
        xytext=(mean_x_off, 0),
        textcoords="offset points",
        ha=mean_ha,
        va="center",
        fontsize=8.5,
        fontweight="bold",
        color=BLUE_PRIMARY,
        bbox={"boxstyle": "round,pad=0.18", "facecolor": "#FFFFFF", "edgecolor": "#DBEAFE", "alpha": 0.94},
        zorder=5,
    )
    ax.annotate(
        f"Median {_format_compact_currency(median_val, currency_symbol)}",
        xy=(median_val, top_y_med),
        xytext=(med_x_off, 0),
        textcoords="offset points",
        ha=med_ha,
        va="center",
        fontsize=8.5,
        fontweight="bold",
        color=TEAL_ACCENT,
        bbox={"boxstyle": "round,pad=0.18", "facecolor": "#FFFFFF", "edgecolor": "#CCFBF1", "alpha": 0.94},
        zorder=5,
    )

    ax.set_title("Order Revenue Distribution", fontsize=13, fontweight="bold", color=NAVY, loc="left", pad=28)
    ax.set_xlabel(f"{unit_label} ({currency_symbol})", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.set_ylabel("Number of Orders", fontsize=10, color=SLATE_TEXT, labelpad=10)
    ax.xaxis.set_major_formatter(_currency_formatter(currency_symbol))
    ax.yaxis.set_major_locator(mticker.MaxNLocator(integer=True))
    ax.set_ylim(0, max_count * 1.40 if max_count > 0 else 10)
    ax.grid(axis="y", linestyle="--", linewidth=0.75, color=GRID_COLOR, alpha=0.9)
    ax.legend(
        frameon=False,
        loc="lower right",
        bbox_to_anchor=(1.0, 1.02),
        ncol=3,
        fontsize=8.8,
        columnspacing=1.0,
    )

    return _figure_to_png(fig)
