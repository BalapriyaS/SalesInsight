import { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { triggerBinaryDownload } from '../api/client';
import { EmptyDatasetState } from '../components/EmptyDatasetState';
import type { DashboardResponse, PageId } from '../types';

interface ReportsPageProps {
  dashboard: DashboardResponse | null;
  onNavigate: (page: PageId) => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}

export function ReportsPage({
  dashboard,
  onNavigate,
  onLoadSample,
  loadingSample,
}: ReportsPageProps) {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!dashboard || !dashboard.has_dataset || dashboard.mapping_incomplete || dashboard.empty) {
    return (
      <EmptyDatasetState
        title="No processed dataset ready for export"
        description="Upload and map a CSV dataset first to export cleaned data, analytical CSV summaries, and executive PDF reports with Matplotlib charts."
        onGoToUpload={() => onNavigate('upload')}
        onLoadSample={onLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const handleDownload = async (key: string, url: string, filename: string) => {
    setDownloadingKey(key);
    setErrorMsg(null);
    try {
      await triggerBinaryDownload(url, filename);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Report download failed.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const cityEnabled = Boolean(dashboard.city_available);

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="bg-white border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Executive PDF Report Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Comprehensive Executive Sales Report (PDF)
              </h2>
              <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
                Generated on the Python backend using ReportLab and Matplotlib. Includes dataset metadata, overall KPIs, monthly sales trend chart & table, top-performing products chart & ranking, city-wise sales analysis, and rule-based business observations.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              void handleDownload('pdf', '/api/reports/pdf', 'SalesInsight_Executive_Report.pdf')
            }
            disabled={downloadingKey !== null}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {downloadingKey === 'pdf' ? 'Generating PDF...' : 'Download PDF Report'}
          </button>
        </div>
      </div>

      {/* CSV Exports Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Cleaned Sales Dataset (CSV)</h3>
              <p className="text-xs text-slate-600 mt-1">
                Export the standardized Pandas DataFrame with parsed dates, typed numerics, removed duplicates, and computed Revenue column.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void handleDownload('cleaned', '/api/export/csv', 'salesinsight_cleaned_data.csv')
            }
            disabled={downloadingKey !== null}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingKey === 'cleaned' ? 'Exporting...' : 'Download Cleaned CSV'}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Monthly Sales Summary (CSV)</h3>
              <p className="text-xs text-slate-600 mt-1">
                Export month-by-month revenue, order counts, units sold, average order value, and MoM growth percentages.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void handleDownload(
                'monthly',
                '/api/export/summary?type=monthly',
                'salesinsight_monthly_summary.csv',
              )
            }
            disabled={downloadingKey !== null}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingKey === 'monthly' ? 'Exporting...' : 'Export Monthly Summary'}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Product Performance Report (CSV)</h3>
              <p className="text-xs text-slate-600 mt-1">
                Export full product rankings with category, units sold, average price, total revenue, and revenue share %.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void handleDownload(
                'products',
                '/api/export/summary?type=products',
                'salesinsight_products_summary.csv',
              )
            }
            disabled={downloadingKey !== null}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingKey === 'products' ? 'Exporting...' : 'Export Product Report'}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">City-Wise Sales Report (CSV)</h3>
              <p className="text-xs text-slate-600 mt-1">
                {cityEnabled
                  ? 'Export regional sales rankings with order volumes, units sold, AOV, and revenue share by city.'
                  : 'Unavailable because no City column is mapped in the active dataset.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void handleDownload(
                'cities',
                '/api/export/summary?type=cities',
                'salesinsight_cities_summary.csv',
              )
            }
            disabled={!cityEnabled || downloadingKey !== null}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingKey === 'cities' ? 'Exporting...' : 'Export City Report'}
          </button>
        </div>
      </div>
    </div>
  );
}
