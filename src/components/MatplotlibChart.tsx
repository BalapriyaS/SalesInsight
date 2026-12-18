import { useEffect, useState } from 'react';
import { BarChart3, Download, Maximize2, X } from 'lucide-react';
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
  const [expanded, setExpanded] = useState(false);

  const src = getChartImageUrl(chartType, version, topN);

  useEffect(() => {
    setLoading(true);
    setError(false);
  }, [src]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const handleSaveChart = () => {
    void triggerBinaryDownload(src, `salesinsight_${chartType}.png`);
  };

  return (
    <>
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-4 mb-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!error && !loading && (
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                title="Inspect chart full screen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Expand</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveChart}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              title="Download PNG chart"
            >
              <Download className="w-3.5 h-3.5" />
              Export PNG
            </button>
          </div>
        </div>

        <div className="relative min-h-[220px] sm:min-h-[260px] flex items-center justify-center bg-white rounded border border-slate-100 overflow-hidden p-1 sm:p-2">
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
              onClick={() => setExpanded(true)}
              className={`w-full h-auto max-h-[560px] object-contain cursor-zoom-in transition-opacity duration-200 ${
                loading ? 'opacity-0' : 'opacity-100'
              }`}
            />
          )}
        </div>
      </div>

      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-3 sm:p-6"
          onClick={() => setExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">{title}</h3>
                {subtitle && <p className="text-xs text-slate-500 truncate">{subtitle}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSaveChart}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export PNG
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-200/70"
                  aria-label="Close expanded chart"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 sm:p-6 overflow-auto flex items-center justify-center bg-white">
              <img src={src} alt={title} className="w-full h-auto max-h-[78vh] object-contain" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
