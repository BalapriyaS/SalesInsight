import { EmptyDatasetState } from '../components/EmptyDatasetState';
import { MatplotlibChart } from '../components/MatplotlibChart';
import type { BusinessInsight, MonthlySalesResponse, PageId, WorkspaceSettings } from '../types';
import { formatCurrency, formatNumber } from '../utils/format';

interface SalesAnalysisPageProps {
  monthly: MonthlySalesResponse | null;
  insights: BusinessInsight[];
  loading: boolean;
  settings: WorkspaceSettings;
  onNavigate: (page: PageId) => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}

export function SalesAnalysisPage({
  monthly,
  insights,
  loading,
  settings,
  onNavigate,
  onLoadSample,
  loadingSample,
}: SalesAnalysisPageProps) {
  const sym = settings.currency_symbol;

  if (loading && !monthly) {
    return <div className="bg-white border border-slate-200 rounded-lg h-72 animate-pulse" />;
  }

  if (!monthly || !monthly.has_dataset || monthly.months.length === 0) {
    return (
      <EmptyDatasetState
        title="No monthly sales data to analyze"
        description="Upload a sales CSV dataset with valid Order Date, Quantity, and Unit Price values to compute monthly trends, month-over-month growth, and business observations."
        onGoToUpload={() => onNavigate('upload')}
        onLoadSample={onLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const version = monthly.version || 1;

  return (
    <div className="space-y-6">
      {/* Monthly Highlight Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Highest Revenue Month</p>
          <p className="text-lg font-bold text-slate-900 mt-1">
            {monthly.highest_month?.month_label || '—'}
          </p>
          <p className="text-xs text-teal-700 mt-1 font-mono-tabular">
            {monthly.highest_month ? formatCurrency(monthly.highest_month.revenue, sym) : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Lowest Revenue Month</p>
          <p className="text-lg font-bold text-slate-900 mt-1">
            {monthly.lowest_month?.month_label || '—'}
          </p>
          <p className="text-xs text-slate-600 mt-1 font-mono-tabular">
            {monthly.lowest_month ? formatCurrency(monthly.lowest_month.revenue, sym) : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Average Monthly Revenue</p>
          <p className="text-lg font-bold text-slate-900 mt-1 font-mono-tabular">
            {formatCurrency(monthly.avg_monthly_revenue, sym)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Across {monthly.total_months} month(s)</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Cumulative Period Revenue</p>
          <p className="text-lg font-bold text-slate-900 mt-1 font-mono-tabular">
            {formatCurrency(monthly.total_revenue, sym)}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
            {formatNumber(monthly.total_orders)} total orders
          </p>
        </div>
      </div>

      {/* Matplotlib Monthly Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <MatplotlibChart
          chartType="monthly_revenue"
          title="Monthly Revenue Trajectory"
          subtitle="Computed via Pandas period grouping and Matplotlib"
          version={version}
        />
        <MatplotlibChart
          chartType="monthly_orders"
          title="Monthly Orders vs. Units Sold"
          subtitle="Order volume compared with total unit quantities"
          version={version}
        />
      </div>

      {/* Month-by-Month Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">Monthly Performance & MoM Growth</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Revenue = Quantity &times; Unit Price · Growth handles zero-baseline months safely
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Month</th>
                <th className="py-2.5 px-4 text-right">Orders</th>
                <th className="py-2.5 px-4 text-right">Units Sold</th>
                <th className="py-2.5 px-4 text-right">Avg Order Value</th>
                <th className="py-2.5 px-4 text-right">Revenue</th>
                <th className="py-2.5 px-4 text-right">MoM Growth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
              {monthly.months.map((m) => {
                const isPeak = monthly.highest_month?.month_key === m.month_key;
                const growth = m.mom_growth_pct;
                return (
                  <tr key={m.month_key} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {m.month_label}
                      {isPeak && (
                        <span className="ml-2 text-xs font-normal text-teal-700">(Peak)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(m.orders)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(m.units)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {formatCurrency(m.avg_order_value, sym)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                      {formatCurrency(m.revenue, sym)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {growth === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span className={growth >= 0 ? 'text-teal-700 font-medium' : 'text-red-600 font-medium'}>
                          {growth >= 0 ? '+' : ''}
                          {growth.toFixed(1)}%
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rule-Based Business Insights */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-slate-900">Data-Driven Business Observations</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Rule-based insights derived deterministically from your Pandas and NumPy calculations
          </p>
        </div>

        {insights.length === 0 ? (
          <p className="text-sm text-slate-500">Not enough records to generate observations.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {insights.map((ins, idx) => (
              <div key={idx} className="border border-slate-200 rounded-md p-4 bg-slate-50/50">
                <p className="text-xs font-medium text-blue-700">{ins.category}</p>
                <p className="text-sm font-semibold text-slate-900 mt-1">{ins.title}</p>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{ins.detail}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
