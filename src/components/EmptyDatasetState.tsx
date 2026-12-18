import { Database, Upload } from 'lucide-react';

interface EmptyDatasetStateProps {
  title: string;
  description: string;
  onGoToUpload: () => void;
  onLoadSample: () => void;
  loadingSample?: boolean;
}

export function EmptyDatasetState({
  title,
  description,
  onGoToUpload,
  onLoadSample,
  loadingSample = false,
}: EmptyDatasetStateProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-8 md:p-12 text-center max-w-2xl mx-auto my-8">
      <div className="w-12 h-12 mx-auto mb-4 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600">
        <Database className="w-5 h-5" />
      </div>
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-600 mt-2 max-w-lg mx-auto leading-relaxed">{description}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onGoToUpload}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          Upload CSV Dataset
        </button>
        <button
          type="button"
          onClick={onLoadSample}
          disabled={loadingSample}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          {loadingSample ? 'Loading sample...' : 'Load Fictional Sample Dataset'}
        </button>
      </div>
    </div>
  );
}
