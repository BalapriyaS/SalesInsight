# SalesInsight — Sales Data Analysis & Business Intelligence Dashboard

SalesInsight is a full-stack sales analytics web application built with **React + TypeScript + Tailwind CSS** on the frontend and **Python + Flask + Pandas + NumPy + Matplotlib + ReportLab** on the backend.

Every KPI, data-cleaning transformation, aggregation, Matplotlib chart, and PDF export is computed dynamically on the Python backend from uploaded CSV sales datasets.

---

## Architecture

```
├── backend/
│   ├── app.py                  # Flask REST API & routing
│   ├── db.py                   # SQLite workspace state & cleaning audit history
│   ├── data_loader.py          # CSV validation, column mapping, pandas.concat()
│   ├── data_cleaner.py         # Missing values, duplicates, coercion & anomaly removal
│   ├── sales_analyzer.py       # Pandas/NumPy KPIs, MoM growth, product & city analytics
│   ├── visualizer.py           # Matplotlib chart rendering (PNG stream)
│   ├── report_generator.py     # ReportLab PDF generation & summary CSV exports
│   ├── requirements.txt        # Python package requirements
│   ├── sample_data/            # Fictional demonstration CSV datasets
│   ├── uploads/                # Active uploaded raw datasets
│   └── outputs/                # Generated charts, cleaned CSV, and PDF reports
├── server.ts                   # Express server on port 3000 managing Flask + Vite/dist
└── src/                        # React + TypeScript + Tailwind dashboard UI
```

---

## Key Features

1. **Overview Dashboard**: Dynamic KPI cards (Total Revenue, Total Orders, Units Sold, Average Order Value, Best-Selling Product, Top-Performing City), Matplotlib visualizations, and recent transactions.
2. **Dataset Upload & Multi-File Combine**: Drag-and-drop single or multiple CSV files combined via `pandas.concat()`, row/column previews, interactive column mapping, and downloadable fictional sample CSVs.
3. **Data Cleaning (Pandas & NumPy)**: Column-level missing-value detection, exact duplicate detection, datetime/numeric type coercion, negative quantity and zero/negative price exclusion, configurable strategies, cleaning audit summary, and before/after dataset previews.
4. **Sales Analysis & Rule-Based Insights**: Monthly revenue trends, order volume comparisons, safe month-over-month growth percentage calculations, and deterministic observations derived from Pandas/NumPy outputs.
5. **Product Performance**: Top 5 by units, Top 10 revenue chart, category share breakdown, lowest-performing products, and a searchable/sortable product table.
6. **City-Wise Sales Analysis**: Ranked horizontal Matplotlib bar chart and city performance table (gracefully explains if a dataset omits City).
7. **Reports & Exports**: Download cleaned CSV, monthly/product/city CSV summaries, and an executive ReportLab PDF containing KPIs, tables, embedded Matplotlib charts, and observations.

---

## Local Installation & Running

### Prerequisites
- Python 3.10+
- Node.js 20+

### 1. Install Python Dependencies
```bash
pip install -r backend/requirements.txt
```

### 2. Install Frontend / Server Dependencies
```bash
npm install
```

### 3. Run the Integrated Application (Port 3000)
```bash
npm run dev
```
The Express server on `http://localhost:3000` automatically starts the Python Flask analytics engine on `127.0.0.1:5001` (using `backend/.venv` if present, otherwise `python3`) and proxies all `/api/*` requests directly to Flask.

### 4. Running Frontend & Flask Separately (Local VS Code / Two-Terminal Mode)
Terminal 1 — Python Flask backend (`http://127.0.0.1:5001`):
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Terminal 2 — React + Vite frontend (`http://localhost:3000` or `5173`):
```bash
# Option A: Proxy via Express to external Flask
PYTHON_API_URL=http://127.0.0.1:5001 npm run dev

# Option B: Direct Vite frontend -> Flask with CORS
VITE_API_BASE_URL=http://127.0.0.1:5001 npx vite --port=5173
```

### Runtime Environment Note (Google AI Studio / Containerized Preview)
The standard Node.js preview base container ships with Python 3.11 standard library only (without `pip`, `flask`, `pandas`, `numpy`, `matplotlib`, or `reportlab` pre-installed).
- In a root Debian dev container with `apt-get`, `server.ts` automatically installs the required Debian Python packages (`python3-flask`, `python3-pandas`, `python3-numpy`, `python3-matplotlib`, `python3-reportlab`) on startup and launches Flask cleanly.
- In restricted runtimes where system Python packages cannot be installed, `server.ts` stops crash-looping immediately and returns a clear `503 PYTHON_DEPS_MISSING` diagnostic; in that case, run `backend/app.py` in a Python environment and point `PYTHON_API_URL` or `VITE_API_BASE_URL` to it.

---

## Flask API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Backend health and active dataset status |
| `POST` | `/api/upload` | Upload one or multiple CSV files (or load sample dataset) |
| `POST` | `/api/mapping` | Map uploaded CSV headers to canonical fields |
| `GET` | `/api/preview` | Dataset metadata, mapping, and top-20 preview rows |
| `GET` | `/api/cleaning-summary` | Missing values, duplicates, and validation warnings |
| `POST` | `/api/clean` | Execute selected Pandas/NumPy cleaning operations |
| `GET` | `/api/dashboard` | Headline KPIs and overview summaries |
| `GET` | `/api/sales/monthly` | Monthly revenue, orders, units, and MoM growth |
| `GET` | `/api/sales/products` | Product rankings and category distribution |
| `GET` | `/api/sales/cities` | City-wise revenue, orders, and rankings |
| `GET` | `/api/insights` | Rule-based deterministic business observations |
| `GET` | `/api/charts/<type>` | Render Matplotlib PNG chart from active dataset |
| `GET` | `/api/reports/pdf` | Generate and download executive PDF report |
| `GET` | `/api/export/csv` | Download cleaned CSV dataset |
| `GET` | `/api/export/summary` | Download `monthly`, `products`, or `cities` CSV summary |
| `GET` | `/api/sample-csv` | Download fictional demonstration CSV dataset |
