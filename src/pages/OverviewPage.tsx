import { AlertTriangle, ArrowRight } from 'lucide-react';
import { EmptyDatasetState } from '../components/EmptyDatasetState';
import { MatplotlibChart } from '../components/MatplotlibChart';
import type { DashboardResponse, PageId, WorkspaceSettings } from '../types';
import { formatCurrency, formatDateValue, formatNumber } from '../utils/format';

interface OverviewPageProps {
  data: DashboardResponse | null;
  loading: boolean;
  error: string | null;
  settings: WorkspaceSettings;
  onNavigate: (page: PageId) => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}

export function OverviewPage({
  data,
  loading,
  error,
  settings,
  onNavigate,
  onLoadSample,
  loadingSample,
}: OverviewPageProps) {
  const sym = settings.currency_symbol;

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="bg-white border border-slate-200 rounded-lg p-5 h-28 animate-pulse">
              <div className="h-3 w-24 bg-slate-200 rounded mb-3" />
              <div className="h-6 w-36 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-lg h-80 animate-pulse" />
          <div className="bg-white border border-slate-200 rounded-lg h-80 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-6 text-sm text-red-700">
        <p className="font-semibold">Unable to load dashboard</p>
        <p className="mt-1 text-red-600">{error}</p>
      </div>
    );
  }

  if (!data || !data.has_dataset) {
    return (
      <EmptyDatasetState
        title="No sales dataset loaded yet"
        description="Upload one or more sales CSV files—or load our built-in fictional demonstration dataset—to compute KPIs, clean raw data with Pandas, and render Matplotlib charts."
        onGoToUpload={() => onNavigate('upload')}
        onLoadSample={onLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  if (data.mapping_incomplete) {
    return (
      <div className="bg-white border border-amber-200 rounded-lg p-6 max-w-2xl mx-auto my-8">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Required column mapping incomplete</h2>
            <p className="text-sm text-slate-600 mt-1">
              Please map the missing required fields ({data.missing_required?.join(', ')}) on the Upload Dataset page so Python can compute revenue and order metrics.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
            >
              Configure Column Mapping
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const kpis = data.kpis;
  if (!kpis || kpis.empty) {
    return (
      <EmptyDatasetState
        title="Dataset contains zero valid rows"
        description="After excluding invalid records, no rows remained for aggregation. Review your CSV file or adjust cleaning rules."
        onGoToUpload={() => onNavigate('cleaning')}
        onLoadSample={onLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const version = data.version || 1;
  const hasCustomers = kpis.total_customers !== null && kpis.total_customers !== undefined;

  return (
    <div className="space-y-6">
      {/* Uncleaned dataset notice */}
      {!data.is_cleaned && (
        <div className="bg-white border border-amber-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-slate-700">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Viewing working metrics on raw uploaded data. Run the Pandas Data Cleaning pipeline to remove duplicates and invalid rows permanently.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('cleaning')}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            Review & Clean Data &rarr;
          </button>
        </div>
      )}

      {/* 6 Required KPI Cards */}
      <section aria-label="Key Performance Indicators" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Total Revenue</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-tabular">
            {formatCurrency(kpis.total_revenue, sym)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {kpis.date_range
              ? `${formatDateValue(kpis.date_range.start, settings.date_format)} to ${formatDateValue(kpis.date_range.end, settings.date_format)}`
              : 'All uploaded records'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Total Orders</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-tabular">
            {formatNumber(kpis.total_orders)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {data.capabilities?.order_id_available ? 'Distinct Order IDs' : 'Transaction rows counted'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Total Units Sold</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-tabular">
            {formatNumber(kpis.units_sold)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Total valid item quantities</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Average Order Value</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-tabular">
            {formatCurrency(kpis.average_order_value, sym)}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono-tabular">
            Median: {formatCurrency(kpis.median_order_value, sym)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Total Products</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-tabular">
            {formatNumber(kpis.total_products || 0)}
          </p>
          <p className="text-xs text-slate-500 mt-2 truncate" title={kpis.best_selling_product?.name}>
            {kpis.best_selling_product
              ? `Top: ${kpis.best_selling_product.name}`
              : 'Distinct active products'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">
            {hasCustomers ? 'Total Customers' : 'Top-Performing City'}
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono-tabular truncate">
            {hasCustomers
              ? formatNumber(kpis.total_customers)
              : kpis.top_performing_city?.name || 'Unavailable'}
          </p>
          <p className="text-xs text-slate-500 mt-2 font-mono-tabular">
            {hasCustomers
              ? 'Distinct mapped customer records'
              : kpis.top_performing_city
                ? `${formatCurrency(kpis.top_performing_city.revenue, sym)} · Customer col not in CSV`
                : 'Map a Customer or City column'}
          </p>
        </div>
      </section>

      {/* Matplotlib Visualizations Grid (All 6 Charts) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <MatplotlibChart
          chartType="monthly_revenue"
          title="1. Monthly Revenue Trend"
          subtitle={
            data.highest_month
              ? `Peak month: ${data.highest_month.month_label} (${formatCurrency(data.highest_month.revenue, sym)})`
              : 'Month-wise revenue comparison via Matplotlib'
          }
          version={version}
        />

        <MatplotlibChart
          chartType="product_performance"
          title="2. Product Sales Performance"
          subtitle="Top revenue-generating products rendered by Matplotlib"
          version={version}
          topN={settings.default_top_n}
        />

        <MatplotlibChart
          chartType="category_revenue"
          title="3. Category-wise Revenue"
          subtitle={
            data.capabilities?.category_analysis_available
              ? 'Share of total revenue by product category'
              : 'Share of total revenue by top products (Category column unmapped)'
          }
          version={version}
        />

        {data.city_available ? (
          <MatplotlibChart
            chartType="city_sales"
            title="4. City-wise Sales Performance"
            subtitle="Ranked city revenue comparison"
            version={version}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-center">
            <h3 className="text-base font-semibold text-slate-900">4. City-wise Sales Performance</h3>
            <p className="text-sm text-slate-600 mt-2">
              City column is not mapped in the active dataset. Upload a dataset containing a City or Location column, or map an existing column in Upload Dataset to view geographical sales rankings.
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800"
              >
                Check Column Mapping &rarr;
              </button>
            </div>
          </div>
        )}

        <MatplotlibChart
          chartType="monthly_orders"
          title="5. Order & Volume Comparison"
          subtitle="Monthly orders compared with units sold via Matplotlib"
          version={version}
        />

        <MatplotlibChart
          chartType="revenue_distribution"
          title="6. Order Revenue Distribution"
          subtitle="Transaction/order value histogram with NumPy Mean and Median lines"
          version={version}
        />
      </section>

      {/* Recent Transactions Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Recent Transactions</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest {kpis.recent_transactions.length} processed sales records sorted by Order Date
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            View Monthly Analysis &rarr;
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Order ID</th>
                <th className="py-2.5 px-4">Order Date</th>
                <th className="py-2.5 px-4">Product</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">City</th>
                <th className="py-2.5 px-4 text-right">Qty</th>
                <th className="py-2.5 px-4 text-right">Unit Price</th>
                <th className="py-2.5 px-4 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
              {kpis.recent_transactions.map((tx, idx) => (
                <tr key={`${tx.order_id}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">{tx.order_id}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-600">
                    {formatDateValue(tx.order_date, settings.date_format)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{tx.product}</td>
                  <td className="py-2.5 px-4 text-slate-600">{tx.category}</td>
                  <td className="py-2.5 px-4 text-slate-600">{tx.city}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(tx.quantity)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">
                    {formatCurrency(tx.unit_price, sym)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                    {formatCurrency(tx.revenue, sym)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
