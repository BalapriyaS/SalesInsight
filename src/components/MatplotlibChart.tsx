import { useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { getChartImageUrl, triggerBinaryDownload } from '../api/client';
import type { ChartType } from '../types';

interface MatplotlibChartProps {
  chartType: ChartType;
  title: string;
  subtitle?: string;
  version: number;
  topN?: number;
}

export function MatplotlibChart({
  chartType,
  title,
  subtitle,
  version,
  topN,
}: MatplotlibChartProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const src = getChartImageUrl(chartType, version, topN);

  const handleSaveChart = () => {
    void triggerBinaryDownload(src, `salesinsight_${chartType}.png`);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={handleSaveChart}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          title="Download PNG chart"
        >
          <Download className="w-3.5 h-3.5" />
          Export PNG
        </button>
      </div>

      <div className="relative min-h-[260px] flex items-center justify-center bg-slate-50/40 rounded border border-slate-100 overflow-hidden">
        {loading && !error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50 text-slate-400 text-xs gap-2">
            <div className="w-8 h-8 border-2 border-slate-300 border-t-blue-700 rounded-full animate-spin" />
            <span>Rendering Matplotlib chart...</span>
          </div>
        )}
        {error ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center text-slate-500">
            <BarChart3 className="w-8 h-8 text-slate-300 mb-2" />
            <p className="text-sm font-medium text-slate-700">Chart could not be rendered</p>
            <p className="text-xs text-slate-500 mt-1">
              Verify your dataset mapping and refresh the view.
            </p>
          </div>
        ) : (
          <img
            key={src}
            src={src}
            alt={title}
            onLoad={() => {
              setLoading(false);
              setError(false);
            }}
            onError={() => {
              setLoading(false);
              setError(true);
            }}
            className={`w-full h-auto max-h-[380px] object-contain transition-opacity duration-200 ${
              loading ? 'opacity-0' : 'opacity-100'
            }`}
          />
        )}
      </div>
    </div>
  );
}
