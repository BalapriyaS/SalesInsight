import { useRef, useState, type DragEvent } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import {
  loadSampleDataset,
  removeUploadedFile,
  resetDataset,
  saveColumnMapping,
  triggerBinaryDownload,
  uploadCsvFiles,
} from '../api/client';
import type { CanonicalField, PageId, PreviewResponse } from '../types';
import { formatBytes, formatNumber } from '../utils/format';

interface UploadDatasetPageProps {
  preview: PreviewResponse | null;
  onRefreshAll: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

const CANONICAL_ORDER: CanonicalField[] = [
  'order_date',
  'order_id',
  'product',
  'category',
  'quantity',
  'unit_price',
  'total_sales',
  'customer',
  'city',
];

export function UploadDatasetPage({
  preview,
  onRefreshAll,
  onNavigate,
}: UploadDatasetPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [combineWithExisting, setCombineWithExisting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingMap, setSavingMap] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [draftMapping, setDraftMapping] = useState<Record<CanonicalField, string | null> | null>(null);

  const activeMapping = draftMapping || preview?.mapping || null;

  const addFilesToQueue = (incoming: FileList | File[]) => {
    setErrorMessage(null);
    setStatusMessage(null);
    const list = Array.from(incoming);
    const invalid = list.find((f) => !f.name.toLowerCase().endsWith('.csv'));
    if (invalid) {
      setErrorMessage(`Unsupported format "${invalid.name}". Only .csv files are supported.`);
      return;
    }
    setStagedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => `${f.name}-${f.size}`));
      const uniqueNew = list.filter((f) => !existingNames.has(`${f.name}-${f.size}`));
      return [...prev, ...uniqueNew];
    });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      addFilesToQueue(e.dataTransfer.files);
    }
  };

  const handleRemoveStaged = (index: number) => {
    setStagedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUploadStaged = async () => {
    if (stagedFiles.length === 0) return;
    setUploading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await uploadCsvFiles(
        stagedFiles,
        Boolean(preview?.has_dataset && combineWithExisting),
      );
      setStatusMessage(res.message);
      setStagedFiles([]);
      setCombineWithExisting(false);
      setDraftMapping(null);
      await onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to upload CSV files.');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadSample = async () => {
    setUploading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await loadSampleDataset();
      setStatusMessage(`${res.message} (Fictional demonstration dataset loaded)`);
      setDraftMapping(null);
      await onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load sample dataset.');
    } finally {
      setUploading(false);
    }
  };

  const handleClearActiveDataset = async () => {
    setUploading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await resetDataset();
      setDraftMapping(null);
      setStatusMessage('Active dataset removed from workspace.');
      await onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not remove dataset.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveSingleFile = async (storedName: string, filename: string) => {
    setUploading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await removeUploadedFile(storedName);
      setDraftMapping(null);
      setStatusMessage(res.message || `Removed "${filename}".`);
      await onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not remove file.');
    } finally {
      setUploading(false);
    }
  };

  const handleMappingChange = (field: CanonicalField, colName: string) => {
    const base = activeMapping || {
      order_date: null,
      order_id: null,
      product: null,
      category: null,
      quantity: null,
      unit_price: null,
      total_sales: null,
      customer: null,
      city: null,
    };
    setDraftMapping({
      ...base,
      [field]: colName === '' ? null : colName,
    });
  };

  const handleSaveMapping = async () => {
    if (!activeMapping) return;
    setSavingMap(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await saveColumnMapping(activeMapping);
      setDraftMapping(null);
      setStatusMessage('Column mapping updated and validated.');
      await onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save column mapping.');
    } finally {
      setSavingMap(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Feedback Banners */}
      {errorMessage && (
        <div className="bg-white border border-red-200 rounded-lg px-4 py-3 flex items-start gap-2.5 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}
      {statusMessage && (
        <div className="bg-white border border-teal-200 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-slate-800">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <span>{statusMessage}</span>
          </div>
          {preview?.has_dataset && (
            <button
              type="button"
              onClick={() => onNavigate('cleaning')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Proceed to Data Cleaning &rarr;
            </button>
          )}
        </div>
      )}

      {/* Upload Dropzone & Sample CSV Downloads */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-6">
          <h2 className="text-base font-semibold text-slate-900">Upload Sales CSV Files</h2>
          <p className="text-xs text-slate-500 mt-1">
            Select one or multiple compatible CSV files. Multiple files are combined automatically on the Python backend using <span className="font-mono-tabular">pandas.concat()</span>.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className={`mt-4 border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-300 hover:border-slate-400 bg-slate-50/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) addFilesToQueue(e.target.files);
                e.target.value = '';
              }}
            />
            <Upload className="w-7 h-7 text-slate-500 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-900">
              Drag and drop CSV files here, or click to browse
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Supports single or multiple .csv files up to 50 MB
            </p>
          </div>

          {/* Staged Files Queue before uploading */}
          {stagedFiles.length > 0 && (
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700">
                  Selected files ready to upload ({stagedFiles.length})
                </p>
                <button
                  type="button"
                  onClick={() => setStagedFiles([])}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Clear queue
                </button>
              </div>
              <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                {stagedFiles.map((file, idx) => (
                  <div key={`${file.name}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileSpreadsheet className="w-4 h-4 text-teal-600 shrink-0" />
                      <span className="text-sm text-slate-800 truncate">{file.name}</span>
                      <span className="text-xs text-slate-500 font-mono-tabular shrink-0">
                        {formatBytes(file.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStaged(idx)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                      aria-label={`Remove ${file.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              {preview?.has_dataset && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={combineWithExisting}
                    onChange={(e) => setCombineWithExisting(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Combine with currently active dataset ({preview.files.length} file(s)) instead of replacing it
                </label>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleUploadStaged}
                  disabled={uploading}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  {uploading
                    ? 'Processing in Python...'
                    : combineWithExisting && preview?.has_dataset
                      ? `Combine ${stagedFiles.length} File(s) with Active Dataset`
                      : `Upload ${stagedFiles.length} File(s)`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sample Fictional Dataset Panel */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Sample Demonstration Data</h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Download or load <span className="font-mono-tabular">fictional_sales_sample.csv</span> (63 rows, 7 columns). It spans Q1–Q2 across multiple categories and cities—and includes intentional missing and duplicate records.
            </p>
            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() =>
                  void triggerBinaryDownload('/api/sample-csv?variant=primary', 'salesinsight_fictional_demo_q1_q2.csv')
                }
                className="w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
              >
                <span>Download Sample CSV (Q1–Q2 · 63 rows)</span>
                <Download className="w-3.5 h-3.5 text-slate-500" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void triggerBinaryDownload('/api/sample-csv?variant=supplement', 'salesinsight_fictional_demo_q3.csv')
                }
                className="w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
              >
                <span>Download Q3 Supplement CSV (23 rows)</span>
                <Download className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>
          </div>

          <div className="pt-5 mt-5 border-t border-slate-100">
            <button
              type="button"
              onClick={handleLoadSample}
              disabled={uploading}
              className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors disabled:opacity-60"
            >
              {uploading ? 'Loading...' : 'Load Sample Dataset Now'}
            </button>
          </div>
        </div>
      </div>

      {/* Active Loaded Dataset Status & Column Mapping */}
      {preview?.has_dataset && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Loaded Files Summary */}
            <div className="bg-white border border-slate-200 rounded-lg p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Active Loaded Files</h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                    {formatNumber(preview.total_rows)} total rows · {formatNumber(preview.total_columns)} columns
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearActiveDataset}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove All
                </button>
              </div>

              <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
                {preview.files.map((file, idx) => (
                  <div key={`${file.stored_name}-${idx}`} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{file.filename}</p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                        {formatBytes(file.size_bytes)} · {formatNumber(file.rows)} rows · {file.columns} cols
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs font-medium text-teal-700">Loaded</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveSingleFile(file.stored_name, file.filename)}
                        disabled={uploading}
                        className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors disabled:opacity-50"
                        title={`Remove ${file.filename}`}
                        aria-label={`Remove ${file.filename}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {preview.concat_warnings && preview.concat_warnings.length > 0 && (
                <div className="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-3 space-y-1">
                  {preview.concat_warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}

              {preview.capabilities?.unavailable_explanations &&
                preview.capabilities.unavailable_explanations.length > 0 && (
                  <div className="mt-4 border border-slate-200 bg-slate-50 rounded-md p-3.5 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-800">Optional Column Notices</p>
                    {preview.capabilities.unavailable_explanations.map((msg, i) => (
                      <p key={i} className="text-xs text-slate-600">{msg}</p>
                    ))}
                  </div>
                )}
            </div>

            {/* Column Mapping Interface */}
            <div className="bg-white border border-slate-200 rounded-lg p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Column Field Mapping</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Map alternative CSV headers (e.g., Invoice ID, Units Sold, Sales/Amount, Location).
                  </p>
                </div>
                {draftMapping && (
                  <button
                    type="button"
                    onClick={handleSaveMapping}
                    disabled={savingMap}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60"
                  >
                    {savingMap ? 'Applying...' : 'Apply Mapping'}
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {CANONICAL_ORDER.map((field) => {
                  const isRequired =
                    preview.required_fields.includes(field) ||
                    (field === 'unit_price' && !activeMapping?.total_sales);
                  const currentVal = activeMapping?.[field] ?? '';
                  return (
                    <div key={field} className="grid grid-cols-12 items-center gap-3">
                      <label className="col-span-5 text-xs font-medium text-slate-700">
                        {preview.field_labels[field] || field}{' '}
                        <span className="text-slate-400 font-normal">
                          ({isRequired ? 'Required' : 'Optional'})
                        </span>
                      </label>
                      <select
                        value={currentVal}
                        onChange={(e) => handleMappingChange(field, e.target.value)}
                        className="col-span-7 text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="">-- Not mapped --</option>
                        {preview.columns.map((col) => (
                          <option key={col} value={col}>
                            {col}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Raw Data Preview Table (First 20 rows) */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Raw Dataset Preview</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Showing first {preview.preview.length} of {formatNumber(preview.total_rows)} rows
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('cleaning')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
              >
                Inspect & Clean Data &rarr;
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-3 text-slate-400 font-mono-tabular">#</th>
                    {preview.columns.map((col) => (
                      <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  {preview.preview.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 text-slate-400 font-mono-tabular">{rIdx + 1}</td>
                      {preview.columns.map((col) => (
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
        </>
      )}
    </div>
  );
}
