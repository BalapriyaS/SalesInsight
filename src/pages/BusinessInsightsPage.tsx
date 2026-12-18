import { Lightbulb } from 'lucide-react';
import { EmptyDatasetState } from '../components/EmptyDatasetState';
import { MatplotlibChart } from '../components/MatplotlibChart';
import type { InsightsResponse, PageId, WorkspaceSettings } from '../types';
import { formatCurrency, formatNumber } from '../utils/format';

interface BusinessInsightsPageProps {
  data: InsightsResponse | null;
  loading: boolean;
  settings: WorkspaceSettings;
  onNavigate: (page: PageId) => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}

export function BusinessInsightsPage({
  data,
  loading,
  settings,
  onNavigate,
  onLoadSample,
  loadingSample,
}: BusinessInsightsPageProps) {
  const sym = settings.currency_symbol;

  if (loading && !data) {
    return <div className="bg-white border border-slate-200 rounded-lg h-72 animate-pulse" />;
  }

  if (!data || !data.has_dataset || data.insights.length === 0) {
    return (
      <EmptyDatasetState
        title="No business insights generated yet"
        description="Upload a CSV sales dataset or load the fictional demonstration dataset to compute deterministic, rule-based business insights directly in Python."
        onGoToUpload={() => onNavigate('upload')}
        onLoadSample={onLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const version = data.version || 1;

  return (
    <div className="space-y-6">
      {/* Executive Insight Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Highest Revenue Month</p>
          <p className="text-lg font-bold text-slate-900 mt-1 truncate">
            {data.highest_month?.month_label || '—'}
          </p>
          <p className="text-xs text-teal-700 mt-1 font-mono-tabular">
            {data.highest_month ? formatCurrency(data.highest_month.revenue, sym) : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Top Revenue Product</p>
          <p className="text-lg font-bold text-slate-900 mt-1 truncate" title={data.top_product_revenue?.product}>
            {data.top_product_revenue?.product || '—'}
          </p>
          <p className="text-xs text-blue-700 mt-1 font-mono-tabular">
            {data.top_product_revenue
              ? `${formatCurrency(data.top_product_revenue.revenue, sym)} (${data.top_product_revenue.revenue_share_pct.toFixed(1)}%)`
              : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Highest Volume Product</p>
          <p className="text-lg font-bold text-slate-900 mt-1 truncate" title={data.top_product_units?.product}>
            {data.top_product_units?.product || '—'}
          </p>
          <p className="text-xs text-slate-600 mt-1 font-mono-tabular">
            {data.top_product_units ? `${formatNumber(data.top_product_units.units_sold)} units sold` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Leading Market / Category</p>
          <p className="text-lg font-bold text-slate-900 mt-1 truncate">
            {data.top_city?.city || data.top_category?.category || 'Unavailable'}
          </p>
          <p className="text-xs text-slate-600 mt-1 font-mono-tabular">
            {data.top_city
              ? `${formatCurrency(data.top_city.revenue, sym)} · ${data.top_city.revenue_share_pct.toFixed(1)}% share`
              : data.top_category
                ? `${formatCurrency(data.top_category.revenue, sym)} · ${data.top_category.revenue_share_pct.toFixed(1)}%`
                : 'Map City or Category column'}
          </p>
        </div>
      </section>

      {/* Automated Rule-Based Analytical Findings */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-start gap-2.5">
            <Lightbulb className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Automated Business Insights</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Generated deterministically using rule-based Python logic from Pandas and NumPy aggregations
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            Export Full PDF Report &rarr;
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.insights.map((ins, idx) => (
            <div key={idx} className="border border-slate-200 rounded-md p-4 bg-slate-50/50">
              <p className="text-xs font-medium text-blue-700">{ins.category}</p>
              <h3 className="text-sm font-semibold text-slate-900 mt-1">{ins.title}</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{ins.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Supporting Matplotlib Distributions */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <MatplotlibChart
          chartType="category_revenue"
          title="Category Revenue Concentration"
          subtitle="Category-level revenue share calculated in Pandas"
          version={version}
        />
        <MatplotlibChart
          chartType="revenue_distribution"
          title="Order Revenue Distribution"
          subtitle="Order value histogram with NumPy Mean and Median reference lines"
          version={version}
        />
      </section>
    </div>
  );
}
