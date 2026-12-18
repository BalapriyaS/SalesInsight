"""
report_generator.py
Generates comprehensive executive PDF reports using ReportLab, embedding
dataset metadata, data cleaning audit summaries, KPIs, monthly/product/city
tables, deterministic insights, and Matplotlib visualizations.
Also handles CSV summary exports.
"""

from __future__ import annotations

import io
import os
import struct
from datetime import datetime
from typing import Any, Dict, List, Optional
from xml.sax.saxutils import escape

import pandas as pd
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from sales_analyzer import (
    compute_city_sales,
    compute_dashboard_kpis,
    compute_monthly_sales,
    compute_product_performance,
    generate_business_insights,
)
from visualizer import render_chart_png

NAVY_HEX = colors.HexColor("#0F172A")
SLATE_HEX = colors.HexColor("#334155")
MUTED_HEX = colors.HexColor("#64748B")
BORDER_HEX = colors.HexColor("#CBD5E1")
LIGHT_BG_HEX = colors.HexColor("#F8FAFC")


def _build_table_style() -> TableStyle:
    return TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY_HEX),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 8.5),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 7),
        ("TOPPADDING", (0, 0), (-1, 0), 7),
        ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 1), (-1, -1), 8.5),
        ("TEXTCOLOR", (0, 1), (-1, -1), SLATE_HEX),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG_HEX]),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER_HEX),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 1), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 1), (-1, -1), 5),
    ])


def _build_pdf_chart(
    png_bytes: bytes,
    max_width: float = 6.9 * inch,
    max_height: float = 4.6 * inch,
) -> Image:
    """Builds a ReportLab Image scaled proportionally from the PNG's actual pixel dimensions."""
    if len(png_bytes) >= 24 and png_bytes[:8] == b"\x89PNG\r\n\x1a\n":
        px_w, px_h = struct.unpack(">II", png_bytes[16:24])
        if px_w > 0 and px_h > 0:
            scale = min(max_width / px_w, max_height / px_h)
            return Image(io.BytesIO(png_bytes), width=px_w * scale, height=px_h * scale)
    return Image(io.BytesIO(png_bytes), width=max_width, height=max_height, kind="proportional")


def generate_pdf_report(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    dataset_info: Dict[str, Any],
    outputs_dir: str,
    currency_symbol: str = "$",
    bundle: Optional[Dict[str, Any]] = None,
) -> str:
    """Builds a comprehensive PDF sales report and returns the saved file path."""
    os.makedirs(outputs_dir, exist_ok=True)
    pdf_path = os.path.join(outputs_dir, "SalesInsight_Executive_Report.pdf")

    kpis = bundle["kpis"] if bundle else compute_dashboard_kpis(df, capabilities)
    monthly = bundle["monthly"] if bundle else compute_monthly_sales(df, capabilities)
    products = bundle["products"] if bundle else compute_product_performance(df, capabilities)
    cities = bundle["cities"] if bundle else compute_city_sales(df, capabilities)
    insights = (
        bundle["insights"]
        if bundle
        else generate_business_insights(
            df, capabilities, currency_symbol=currency_symbol, kpis=kpis, monthly=monthly, products=products, cities=cities
        )
    )

    doc = SimpleDocTemplate(
        pdf_path,
        pagesize=A4,
        rightMargin=0.55 * inch,
        leftMargin=0.55 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title="SalesInsight Executive Sales Report",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=19,
        textColor=NAVY_HEX,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "ReportSubtitle",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        textColor=MUTED_HEX,
        spaceAfter=14,
    )
    section_style = ParagraphStyle(
        "SectionTitle",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12.5,
        textColor=NAVY_HEX,
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "BodyCopy",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.2,
        leading=13.5,
        textColor=SLATE_HEX,
        spaceAfter=5,
    )

    fmt = lambda v: f"{currency_symbol}{v:,.2f}"
    story: List[Any] = []

    story.append(Paragraph("SalesInsight — Executive Sales Analysis Report", title_style))
    filenames = escape(", ".join(dataset_info.get("filenames", ["Uploaded Dataset"])))
    generated_at = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    cleaning_label = "Cleaned Dataset" if dataset_info.get("is_cleaned") else "Working Preview Dataset"
    date_span = (
        f"{kpis['date_range']['start']} to {kpis['date_range']['end']}"
        if kpis.get("date_range")
        else "N/A"
    )
    story.append(
        Paragraph(
            f"Generated {generated_at} · Source: {filenames} · Status: {cleaning_label} · Records Analyzed: {len(df):,} · Period: {escape(date_span)}",
            subtitle_style,
        )
    )

    # 1. Data Cleaning Summary Section
    story.append(Paragraph("1. Data Quality & Cleaning Summary", section_style))
    clean_sum = dataset_info.get("cleaning_summary")
    inspection = dataset_info.get("inspection")
    if clean_sum:
        c_summary_rows = [
            ["Cleaning Metric", "Count", "Audit Detail", "Value"],
            [
                "Original Raw Rows",
                f"{clean_sum.get('original_rows', 0):,}",
                "Missing Values Detected",
                f"{clean_sum.get('missing_values_before', 0):,}",
            ],
            [
                "Cleaned Valid Rows",
                f"{clean_sum.get('cleaned_rows', 0):,}",
                "Missing Values Handled",
                f"{clean_sum.get('missing_values_handled', 0):,}",
            ],
            [
                "Duplicate Rows Removed",
                f"{clean_sum.get('duplicates_removed', 0):,}",
                "Invalid Records Excluded",
                f"{clean_sum.get('total_invalid_excluded', 0):,}",
            ],
        ]
        cs_table = Table(c_summary_rows, colWidths=[1.75 * inch, 1.45 * inch, 1.95 * inch, 1.95 * inch])
        cs_table.setStyle(_build_table_style())
        story.append(cs_table)
        story.append(Spacer(1, 6))
        story.append(Paragraph(f"Missing-value strategy applied: <b>{escape(str(clean_sum.get('strategy_used', 'drop_rows')))}</b>.", body_style))
    else:
        raw_rows = inspection.get("total_rows", len(df)) if inspection else len(df)
        missing_cells = inspection.get("total_missing_cells", 0) if inspection else 0
        dup_rows = inspection.get("duplicate_rows", 0) if inspection else 0
        inv_rows = inspection.get("total_invalid_records", 0) if inspection else 0
        story.append(
            Paragraph(
                f"Active report uses the working preview ({raw_rows:,} original rows inspected: {missing_cells:,} missing cell(s), "
                f"{dup_rows:,} duplicate record(s), and {inv_rows:,} invalid field value(s) detected). Run Data Cleaning to permanently apply transformations.",
                body_style,
            )
        )
    story.append(Spacer(1, 8))

    # 2. Overall Sales KPIs
    story.append(Paragraph("2. Overall Sales Performance KPIs", section_style))
    best_prod_str = (
        f"{kpis['best_selling_product']['name']} ({fmt(kpis['best_selling_product']['revenue'])})"
        if kpis.get("best_selling_product")
        else "N/A"
    )
    top_city_str = (
        f"{kpis['top_performing_city']['name']} ({fmt(kpis['top_performing_city']['revenue'])})"
        if kpis.get("top_performing_city")
        else "Unavailable (no City column)"
    )
    customers_str = (
        f"{kpis['total_customers']:,}"
        if kpis.get("total_customers") is not None
        else "Unavailable (no Customer col)"
    )

    kpi_rows = [
        ["Metric", "Value", "Metric", "Value"],
        ["Total Revenue", fmt(kpis["total_revenue"]), "Average Order Value", fmt(kpis["average_order_value"])],
        ["Total Orders", f"{kpis['total_orders']:,}", "Total Products", f"{kpis.get('total_products', 0):,}"],
        ["Total Units Sold", f"{kpis['units_sold']:,}", "Total Customers", customers_str],
        ["Best-Selling Product", best_prod_str[:38], "Top-Performing City", top_city_str[:38]],
    ]
    kpi_table = Table(kpi_rows, colWidths=[1.5 * inch, 1.9 * inch, 1.5 * inch, 2.2 * inch])
    kpi_table.setStyle(_build_table_style())
    story.append(kpi_table)
    story.append(Spacer(1, 10))

    # 3. Monthly Sales Analysis
    story.append(Paragraph("3. Monthly Sales Analysis", section_style))
    monthly_png = render_chart_png(
        "monthly_revenue", df, capabilities, currency_symbol=currency_symbol, precomputed_monthly=monthly
    )
    story.append(_build_pdf_chart(monthly_png, max_width=6.9 * inch, max_height=3.6 * inch))
    story.append(Spacer(1, 6))

    orders_png = render_chart_png(
        "monthly_orders", df, capabilities, currency_symbol=currency_symbol, precomputed_monthly=monthly
    )
    story.append(_build_pdf_chart(orders_png, max_width=6.9 * inch, max_height=3.6 * inch))
    story.append(Spacer(1, 6))

    months_data = monthly.get("months", [])
    if months_data:
        m_rows = [["Month", "Revenue", "Orders", "Units Sold", "Avg Order Value", "MoM Growth"]]
        for m in months_data:
            mom = f"{m['mom_growth_pct']:+.1f}%" if m["mom_growth_pct"] is not None else "—"
            m_rows.append([
                m["month_label"],
                fmt(m["revenue"]),
                f"{m['orders']:,}",
                f"{m['units']:,}",
                fmt(m["avg_order_value"]),
                mom,
            ])
        m_table = Table(m_rows, colWidths=[1.1 * inch, 1.3 * inch, 0.9 * inch, 1.0 * inch, 1.4 * inch, 1.1 * inch])
        m_table.setStyle(_build_table_style())
        story.append(m_table)
        story.append(Spacer(1, 10))

    # 4. Product & Category Performance
    story.append(Paragraph("4. Product & Category Performance", section_style))
    prod_png = render_chart_png(
        "product_performance", df, capabilities, currency_symbol=currency_symbol, top_n=10, precomputed_products=products
    )
    story.append(_build_pdf_chart(prod_png, max_width=6.9 * inch, max_height=4.8 * inch))
    story.append(Spacer(1, 6))

    cat_png = render_chart_png(
        "category_revenue", df, capabilities, currency_symbol=currency_symbol, precomputed_products=products
    )
    story.append(_build_pdf_chart(cat_png, max_width=6.8 * inch, max_height=3.6 * inch))
    story.append(Spacer(1, 6))

    top_prods = products.get("top_10_by_revenue", [])
    if top_prods:
        p_rows = [["Rank", "Product", "Category", "Units", "Revenue", "Share"]]
        for p in top_prods:
            p_rows.append([
                f"#{p['rank']}",
                p["product"][:32],
                p["category"][:18],
                f"{p['units_sold']:,}",
                fmt(p["revenue"]),
                f"{p['revenue_share_pct']:.1f}%",
            ])
        p_table = Table(p_rows, colWidths=[0.55 * inch, 2.35 * inch, 1.35 * inch, 0.75 * inch, 1.25 * inch, 0.75 * inch])
        p_table.setStyle(_build_table_style())
        story.append(p_table)
        story.append(Spacer(1, 10))

    # 5. Geographic Performance
    story.append(Paragraph("5. City-Wise Sales Performance", section_style))
    if cities.get("available") and cities.get("cities"):
        city_png = render_chart_png(
            "city_sales", df, capabilities, currency_symbol=currency_symbol, precomputed_cities=cities
        )
        story.append(_build_pdf_chart(city_png, max_width=6.9 * inch, max_height=4.6 * inch))
        story.append(Spacer(1, 6))

        c_rows = [["Rank", "City", "Orders", "Units Sold", "Revenue", "Share"]]
        for c in cities["cities"][:12]:
            c_rows.append([
                f"#{c['rank']}",
                c["city"],
                f"{c['orders']:,}",
                f"{c['units_sold']:,}",
                fmt(c["revenue"]),
                f"{c['revenue_share_pct']:.1f}%",
            ])
        c_table = Table(c_rows, colWidths=[0.6 * inch, 1.8 * inch, 0.95 * inch, 1.0 * inch, 1.55 * inch, 1.1 * inch])
        c_table.setStyle(_build_table_style())
        story.append(c_table)
    else:
        story.append(Paragraph(escape(cities.get("reason") or "City column not present in dataset."), body_style))

    story.append(Spacer(1, 10))

    # 6. Revenue Distribution & Business Insights
    story.append(Paragraph("6. Revenue Distribution & Automated Business Insights", section_style))
    dist_png = render_chart_png(
        "revenue_distribution", df, capabilities, currency_symbol=currency_symbol
    )
    story.append(_build_pdf_chart(dist_png, max_width=6.9 * inch, max_height=3.6 * inch))
    story.append(Spacer(1, 8))

    if insights:
        for ins in insights:
            cat = escape(ins["category"])
            title = escape(ins["title"])
            detail = escape(ins["detail"])
            story.append(Paragraph(f"<b>{cat} — {title}:</b> {detail}", body_style))
    else:
        story.append(Paragraph("No observations generated for the current dataset.", body_style))

    doc.build(story)
    return pdf_path


def export_summary_csv(
    summary_type: str,
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    bundle: Optional[Dict[str, Any]] = None,
) -> bytes:
    """Exports monthly, product, or city summary DataFrames as UTF-8 CSV bytes."""
    if summary_type == "monthly":
        data = (bundle["monthly"] if bundle else compute_monthly_sales(df, capabilities)).get("months", [])
        out_df = pd.DataFrame(data)
    elif summary_type == "products":
        data = (bundle["products"] if bundle else compute_product_performance(df, capabilities)).get("all_products", [])
        out_df = pd.DataFrame(data)
    elif summary_type == "cities":
        city_res = bundle["cities"] if bundle else compute_city_sales(df, capabilities)
        if not city_res.get("available"):
            raise ValueError(city_res.get("reason") or "City analysis is unavailable for this dataset.")
        out_df = pd.DataFrame(city_res.get("cities", []))
    else:
        raise ValueError(f"Unsupported summary export type '{summary_type}'.")

    if out_df.empty:
        raise ValueError("No summary rows available to export.")

    return out_df.to_csv(index=False).encode("utf-8")
