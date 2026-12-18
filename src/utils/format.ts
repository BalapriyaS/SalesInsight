import type { WorkspaceSettings } from '../types';

export function formatCurrency(value: number | null | undefined, symbol = '$'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return `${symbol}0.00`;
  return `${symbol}${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactCurrency(value: number | null | undefined, symbol = '$'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return `${symbol}0`;
  return `${symbol}${value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '0';
  return value.toLocaleString('en-US');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateValue(
  isoDate: string | null | undefined,
  dateFormat: WorkspaceSettings['date_format'] = 'YYYY-MM-DD',
): string {
  if (!isoDate || isoDate === 'N/A') return 'N/A';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const [, yyyy, mm, dd] = match;
  if (dateFormat === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (dateFormat === 'DD MMM YYYY') {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mIdx = Number(mm) - 1;
    const mName = months[mIdx] || mm;
    return `${dd} ${mName} ${yyyy}`;
  }
  return `${yyyy}-${mm}-${dd}`;
}
