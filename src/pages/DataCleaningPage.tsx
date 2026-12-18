import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, RotateCcw } from 'lucide-react';
import { restoreRawDataset, runDataCleaning } from '../api/client';
import { EmptyDatasetState } from '../components/EmptyDatasetState';
import type { CleaningResponse, PageId } from '../types';
import { formatNumber } from '../utils/format';

interface DataCleaningPageProps {
  cleaning: CleaningResponse | null;
  loading: boolean;
  onRefreshAll: () => Promise<void>;
  onNavigate: (page: PageId) => void;
  onLoadSample: () => void;
  loadingSample: boolean;
}

export function DataCleaningPage({
  cleaning,
  loading,
  onRefreshAll,
  onNavigate,
  onLoadSample,
  loadingSample,
}: DataCleaningPageProps) {
  const [missingStrategy, setMissingStrategy] = useState<
    'drop_rows' | 'fill_median_mode' | 'fill_zero_unknown'
  >('drop_rows');
  const [removeDuplicates, setRemoveDuplicates] = useState(true);
  const [coerceTypes, setCoerceTypes] = useState(true);
  const [removeInvalidDates, setRemoveInvalidDates] = useState(true);
  const [removeInvalidQuantities, setRemoveInvalidQuantities] = useState(true);
  const [removeInvalidPrices, setRemoveInvalidPrices] = useState(true);

  const [running, setRunning] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'after' | 'before'>('after');

  if (loading && !cleaning) {
    return <div className="bg-white border border-slate-200 rounded-lg h-72 animate-pulse" />;
  }

  if (!cleaning || !cleaning.has_dataset || !cleaning.inspection) {
    return (
      <EmptyDatasetState
        title="Upload a dataset to inspect and clean"
        description="Inspect missing values, exact duplicates, date parsing issues, negative quantities, and invalid prices using Pandas and NumPy."
        onGoToUpload={() => onNavigate('upload')}
        onLoadSample={onLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const inspection = cleaning.inspection;
  const summary = cleaning.cleaning_summary || cleaning.last_cleaning_summary || null;
  const history = cleaning.cleaning_history || [];

  const handleRunCleaning = async () => {
    setRunning(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await runDataCleaning({
        missing_strategy: missingStrategy,
        remove_duplicates: removeDuplicates,
        coerce_types: coerceTypes,
        remove_invalid_dates: removeInvalidDates,
        remove_invalid_quantities: removeInvalidQuantities,
        remove_invalid_prices: removeInvalidPrices,
      });
      setSuccessMsg(res.message || 'Data cleaning pipeline executed.');
      setPreviewTab('after');
      await onRefreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cleaning execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleRestoreOriginal = async () => {
    setRestoring(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await restoreRawDataset();
      setSuccessMsg(res.message || 'Restored original raw dataset copy.');
      setPreviewTab('before');
      await onRefreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not restore original raw dataset.');
    } finally {
      setRestoring(false);
    }
  };

  const previewRows =
    previewTab === 'after' && summary?.cleaned_preview?.length
      ? summary.cleaned_preview
      : inspection.raw_preview;

  const previewCols = previewRows.length > 0 ? Object.keys(previewRows[0]) : [];

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="bg-white border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="bg-white border border-teal-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800"
          >
            View Updated Overview &rarr;
          </button>
        </div>
      )}

      {/* Inspection KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Original Rows</p>
          <p className="text-xl font-bold text-slate-900 mt-1 font-mono-tabular">
            {formatNumber(inspection.total_rows)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Missing Cells</p>
          <p className="text-xl font-bold text-slate-900 mt-1 font-mono-tabular">
            {formatNumber(inspection.total_missing_cells)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Duplicate Rows</p>
          <p className="text-xl font-bold text-slate-900 mt-1 font-mono-tabular">
            {formatNumber(inspection.duplicate_rows)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Invalid Dates</p>
          <p className="text-xl font-bold text-slate-900 mt-1 font-mono-tabular">
            {formatNumber(inspection.invalid_dates)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Invalid Qty / Prices</p>
          <p className="text-xl font-bold text-slate-900 mt-1 font-mono-tabular">
            {formatNumber(
              inspection.negative_or_zero_quantities +
                inspection.non_numeric_quantities +
                inspection.invalid_prices +
                inspection.non_numeric_prices,
            )}
          </p>
        </div>
      </div>

      {/* Validation Warnings & Missing Values by Column */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Missing Values Table */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">1. Missing Value Detection</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Column-level null and blank string scan using Pandas
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Field</th>
                  <th className="py-2.5 px-4">Source Column</th>
                  <th className="py-2.5 px-4 text-right">Missing</th>
                  <th className="py-2.5 px-4 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {inspection.missing_by_column.map((col) => (
                  <tr key={col.field}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{col.label}</td>
                    <td className="py-2.5 px-4 text-slate-600">{col.source_column || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      <span className={col.missing_count > 0 ? 'text-amber-700 font-semibold' : 'text-slate-600'}>
                        {formatNumber(col.missing_count)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {col.missing_pct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Cleaning Strategy Configuration */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">2. Configure Cleaning Operations</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Original raw data remains preserved separately so transformations are always reversible.
            </p>

            {/* Validation warnings */}
            {inspection.warnings.length > 0 ? (
              <div className="mt-4 space-y-2">
                {inspection.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 text-xs px-3 py-2 rounded border ${
                      w.severity === 'error'
                        ? 'bg-red-50/70 border-red-200 text-red-800'
                        : 'bg-amber-50/70 border-amber-200 text-amber-800'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w.message}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded px-3 py-2">
                No anomalies detected in raw inspection. You can still standardize types and compute revenue.
              </div>
            )}

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Missing Value Strategy
                </label>
                <select
                  value={missingStrategy}
                  onChange={(e) =>
                    setMissingStrategy(
                      e.target.value as 'drop_rows' | 'fill_median_mode' | 'fill_zero_unknown',
                    )
                  }
                  className="w-full text-xs border border-slate-300 rounded-md px-3 py-2 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="drop_rows">Drop rows missing required fields (Recommended)</option>
                  <option value="fill_median_mode">
                    Impute numeric blanks with NumPy median & text with mode
                  </option>
                  <option value="fill_zero_unknown">Fill numeric blanks with 0 & text with Unknown</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeDuplicates}
                    onChange={(e) => setRemoveDuplicates(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Remove duplicate rows
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={coerceTypes}
                    onChange={(e) => setCoerceTypes(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Coerce date & numeric types
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeInvalidDates}
                    onChange={(e) => setRemoveInvalidDates(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Exclude invalid dates
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeInvalidQuantities}
                    onChange={(e) => setRemoveInvalidQuantities(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Exclude negative/zero quantity
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={removeInvalidPrices}
                    onChange={(e) => setRemoveInvalidPrices(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Exclude zero or negative unit prices / sales
                </label>
              </div>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5">
            {cleaning.is_cleaned && (
              <button
                type="button"
                onClick={handleRestoreOriginal}
                disabled={restoring || running}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {restoring ? 'Restoring...' : 'Restore Original Raw Copy'}
              </button>
            )}
            <button
              type="button"
              onClick={handleRunCleaning}
              disabled={running || !cleaning.capabilities?.core_analysis_available}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Running Pandas Pipeline...' : 'Run Data Cleaning'}
            </button>
          </div>
        </div>
      </div>

      {/* Data Cleaning Summary & Before/After Metrics */}
      {summary && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">3. Data Cleaning Summary</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Before-and-after audit metrics persisted to SQLite cleaning history
              </p>
            </div>
            <span className="text-xs font-medium text-teal-700">
              Cleaned Dataset Active
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pb-4 border-b border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Original Row Count</p>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular">
                {formatNumber(summary.original_rows)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Cleaned Row Count</p>
              <p className="text-lg font-bold text-teal-700 font-mono-tabular">
                {formatNumber(summary.cleaned_rows)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Missing Detected</p>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular">
                {formatNumber(summary.missing_values_before)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Missing Handled</p>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular">
                {formatNumber(summary.missing_values_handled)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Duplicates Removed</p>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular">
                {formatNumber(summary.duplicates_removed)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Invalid Identified</p>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular">
                {formatNumber(summary.total_invalid_excluded)}
              </p>
            </div>
          </div>

          {/* Before vs After Comparison Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-3 border-b border-slate-100 text-xs">
            <div className="bg-slate-50 rounded px-3 py-2 flex items-center justify-between">
              <span className="text-slate-600">Row Count Change</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {formatNumber(summary.original_rows)} &rarr; {formatNumber(summary.cleaned_rows)}
              </span>
            </div>
            <div className="bg-slate-50 rounded px-3 py-2 flex items-center justify-between">
              <span className="text-slate-600">Missing Cells Remaining</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {formatNumber(summary.missing_values_before)} &rarr; {formatNumber(summary.missing_values_after)}
              </span>
            </div>
            <div className="bg-slate-50 rounded px-3 py-2 flex items-center justify-between">
              <span className="text-slate-600">Net Rows Excluded</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {formatNumber(summary.rows_removed_total)} row(s)
              </span>
            </div>
          </div>

          <ul className="mt-4 space-y-1.5 text-xs text-slate-700 list-disc list-inside">
            {summary.actions_applied.map((action, idx) => (
              <li key={idx}>{action}</li>
            ))}
          </ul>

          {history.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-2">Recent Cleaning Runs (SQLite Log)</p>
              <div className="space-y-1 text-xs text-slate-600 font-mono-tabular">
                {history.slice(0, 3).map((item, i) => (
                  <p key={i}>
                    {item.cleaned_at} · {item.strategy_used} · {item.original_rows} &rarr; {item.cleaned_rows} rows ({item.duplicates_removed} dups, {item.invalid_excluded} invalid)
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Before and After Dataset Preview */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Before & After Dataset Preview</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare raw uploaded records with the cleaned Pandas DataFrame
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setPreviewTab('before')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                previewTab === 'before'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Before Cleaning (Raw)
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('after')}
              disabled={!summary}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors disabled:opacity-50 ${
                previewTab === 'after'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              After Cleaning
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3 text-slate-400 font-mono-tabular">#</th>
                {previewCols.map((col) => (
                  <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
              {previewRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/80">
                  <td className="py-2 px-3 text-slate-400 font-mono-tabular">{idx + 1}</td>
                  {previewCols.map((col) => (
                    <td key={col} className="py-2 px-3 whitespace-nowrap font-mono-tabular">
                      {row[col] === null || row[col] === undefined ? (
                        <span className="text-amber-600 italic">null</span>
                      ) : (
                        String(row[col])
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
