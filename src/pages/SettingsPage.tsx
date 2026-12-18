import { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, Save } from 'lucide-react';
import { resetDataset, saveSettings } from '../api/client';
import type { WorkspaceSettings } from '../types';

interface SettingsPageProps {
  settings: WorkspaceSettings;
  hasDataset: boolean;
  onRefreshAll: () => Promise<void>;
}

export function SettingsPage({
  settings,
  hasDataset,
  onRefreshAll,
}: SettingsPageProps) {
  const [currency, setCurrency] = useState<WorkspaceSettings['currency_symbol']>(
    settings.currency_symbol,
  );
  const [topN, setTopN] = useState<WorkspaceSettings['default_top_n']>(settings.default_top_n);
  const [dateFormat, setDateFormat] = useState<WorkspaceSettings['date_format']>(
    settings.date_format,
  );
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCurrency(settings.currency_symbol);
    setTopN(settings.default_top_n);
    setDateFormat(settings.date_format);
  }, [settings]);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await saveSettings({
        currency_symbol: currency,
        default_top_n: topN,
        date_format: dateFormat,
      });
      setMessage('Display and Matplotlib chart preferences saved.');
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetWorkspace = async () => {
    setResetting(true);
    setMessage(null);
    setError(null);
    try {
      await resetDataset();
      setMessage('Uploaded dataset and cleaned outputs have been cleared.');
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset workspace.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {error && (
        <div className="bg-white border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="bg-white border border-teal-200 rounded-lg px-4 py-3 flex items-center gap-2 text-sm text-slate-800">
          <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Display & Reporting Preferences</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Applied to KPI cards, data tables, Matplotlib chart labels, and PDF exports.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Currency Symbol
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as WorkspaceSettings['currency_symbol'])}
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="$">$ (USD)</option>
              <option value="€">€ (EUR)</option>
              <option value="£">£ (GBP)</option>
              <option value="₹">₹ (INR)</option>
              <option value="¥">¥ (JPY)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Top Products Chart Limit
            </label>
            <select
              value={topN}
              onChange={(e) => setTopN(Number(e.target.value) as WorkspaceSettings['default_top_n'])}
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value={5}>Top 5 Products</option>
              <option value={10}>Top 10 Products</option>
              <option value={15}>Top 15 Products</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Date Display Format
            </label>
            <select
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as WorkspaceSettings['date_format'])}
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="DD MMM YYYY">DD MMM YYYY</option>
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </div>

      {/* Workspace Data Reset */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Clear Workspace Dataset</h3>
          <p className="text-xs text-slate-500 mt-1">
            Remove uploaded CSV files, cached Matplotlib charts, and cleaned outputs from the server.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetWorkspace}
          disabled={!hasDataset || resetting}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {resetting ? 'Clearing...' : 'Reset Dataset'}
        </button>
      </div>
    </div>
  );
}
