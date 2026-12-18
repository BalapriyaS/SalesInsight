import { useMemo, useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import { EmptyDatasetState } from '../components/EmptyDatasetState';
import { MatplotlibChart } from '../components/MatplotlibChart';
import type { PageId, ProductMetric, ProductSalesResponse, WorkspaceSettings } from '../types';
import { formatCurrency, formatNumber } from '../utils/format';

interface ProductPerformancePageProps {
  products: ProductSalesResponse | null;
  loading: boolean;
  settings: WorkspaceSettings;
  onNavigate: (page: PageId) => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}

type SortKey = 'rank' | 'product' | 'category' | 'units_sold' | 'revenue' | 'orders' | 'avg_unit_price' | 'revenue_share_pct';

export function ProductPerformancePage({
  products,
  loading,
  settings,
  onNavigate,
  onLoadSample,
  loadingSample,
}: ProductPerformancePageProps) {
  const sym = settings.currency_symbol;
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('revenue');
  const [sortAsc, setSortAsc] = useState(false);

  const filteredAndSorted = useMemo(() => {
    const items = products?.all_products || [];
    const q = searchTerm.trim().toLowerCase();
    const filtered = q
      ? items.filter(
          (p) =>
            p.product.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q),
        )
      : items;

    return [...filtered].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av;
      }
      return sortAsc
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [products?.all_products, searchTerm, sortKey, sortAsc]);

  if (loading && !products) {
    return <div className="bg-white border border-slate-200 rounded-lg h-72 animate-pulse" />;
  }

  if (!products || !products.has_dataset || products.all_products.length === 0) {
    return (
      <EmptyDatasetState
        title="No product performance data available"
        description="Upload a CSV dataset containing Product, Quantity, and Unit Price columns to rank top-selling products, compare categories, and spot underperformers."
        onGoToUpload={() => onNavigate('upload')}
        onLoadSample={onLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const version = products.version || 1;
  const topByUnits = products.top_10_by_units || products.top_5_by_units;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === 'product' || key === 'category' || key === 'rank');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top 10 by Units & Lowest Performing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">Top 10 Products by Quantity Sold</h3>
            <p className="text-xs text-slate-500 mt-0.5">Highest unit sales volume across all transactions</p>
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {topByUnits.map((p, idx) => (
              <div key={p.product} className="px-5 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    <span className="text-slate-400 font-mono-tabular mr-2">#{idx + 1}</span>
                    {p.product}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {p.category} · {formatCurrency(p.revenue, sym)} revenue
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-teal-700 font-mono-tabular">
                    {formatNumber(p.units_sold)} units
                  </p>
                  <p className="text-xs text-slate-500 font-mono-tabular">{p.revenue_share_pct.toFixed(1)}% share</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">Lowest-Performing Products</h3>
            <p className="text-xs text-slate-500 mt-0.5">Products generating the lowest cumulative revenue</p>
          </div>
          <div className="divide-y divide-slate-100">
            {products.lowest_performing.map((p) => (
              <div key={p.product} className="px-5 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{p.product}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {p.category} · {formatNumber(p.units_sold)} units sold
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-slate-800 font-mono-tabular">
                    {formatCurrency(p.revenue, sym)}
                  </p>
                  <p className="text-xs text-slate-500 font-mono-tabular">{p.revenue_share_pct.toFixed(1)}% share</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Matplotlib Product & Category Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <MatplotlibChart
          chartType="product_performance"
          title="Top 10 Products by Revenue"
          subtitle="Ranked horizontal bar chart rendered by Matplotlib"
          version={version}
          topN={10}
        />
        <MatplotlibChart
          chartType="category_revenue"
          title={products.category_available ? 'Category Revenue Comparison' : 'Top Products Revenue Share'}
          subtitle={
            products.category_available
              ? 'Proportion of total revenue generated by each product category'
              : 'Category column unmapped — displaying product revenue distribution'
          }
          version={version}
        />
      </div>

      {/* Category Comparison Table (when available) */}
      {products.category_available && products.category_breakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">Product Category Comparison</h3>
            <p className="text-xs text-slate-500 mt-0.5">Aggregated performance across product categories</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Products</th>
                  <th className="py-2.5 px-4 text-right">Orders</th>
                  <th className="py-2.5 px-4 text-right">Units Sold</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                  <th className="py-2.5 px-4 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
                {products.category_breakdown.map((cat) => (
                  <tr key={cat.category} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{cat.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{cat.product_count}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(cat.orders)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(cat.units_sold)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                      {formatCurrency(cat.revenue, sym)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{cat.revenue_share_pct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sortable & Searchable Full Product Catalog Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">All Products Breakdown</h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
              {products.total_products} distinct product(s) analyzed
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter products or category..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                {(
                  [
                    ['rank', 'Rank', false],
                    ['product', 'Product', false],
                    ['category', 'Category', false],
                    ['orders', 'Orders', true],
                    ['units_sold', 'Units Sold', true],
                    ['avg_unit_price', 'Avg Price', true],
                    ['revenue', 'Revenue', true],
                    ['revenue_share_pct', 'Share', true],
                  ] as [SortKey, string, boolean][]
                ).map(([key, label, isRight]) => (
                  <th key={key} className={`py-2.5 px-4 ${isRight ? 'text-right' : ''}`}>
                    <button
                      type="button"
                      onClick={() => toggleSort(key)}
                      className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                        isRight ? 'justify-end w-full' : ''
                      }`}
                    >
                      <span>{label}</span>
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
              {filteredAndSorted.map((p: ProductMetric) => (
                <tr key={p.product} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4 font-mono-tabular text-xs text-slate-500">#{p.rank}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{p.product}</td>
                  <td className="py-2.5 px-4 text-slate-600">{p.category}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(p.orders)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{formatNumber(p.units_sold)}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">
                    {formatCurrency(p.avg_unit_price, sym)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                    {formatCurrency(p.revenue, sym)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{p.revenue_share_pct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
