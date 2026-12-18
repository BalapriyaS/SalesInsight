import type {
  CanonicalField,
  ChartType,
  CitySalesResponse,
  CleaningResponse,
  DashboardResponse,
  InsightsResponse,
  MonthlySalesResponse,
  PreviewResponse,
  ProductSalesResponse,
  WorkspaceSettings,
} from '../types';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 25000,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(buildApiUrl(path), {
      ...init,
      signal: controller.signal,
    });
    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;

    if (!response.ok) {
      const message =
        (data && typeof data.error === 'string' && data.error) ||
        `Request failed with status ${response.status}.`;
      const code = data && typeof data.code === 'string' ? data.code : undefined;
      throw new ApiError(message, response.status, code);
    }
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(
        'Request timed out waiting for the Python analytics service. Please retry.',
        504,
        'CLIENT_TIMEOUT',
      );
    }
    throw new ApiError(
      err instanceof Error ? err.message : 'Network error connecting to the analytics backend.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkHealth(): Promise<{
  status: string;
  has_dataset: boolean;
  is_cleaned: boolean;
  version: number;
}> {
  return requestJson('/api/health', undefined, 10000);
}

export async function uploadCsvFiles(
  files: File[],
  combineWithExisting = false,
): Promise<PreviewResponse & { message: string }> {
  const formData = new FormData();
  files.forEach((file) => formData.append('files', file));
  if (combineWithExisting) {
    formData.append('combine_with_existing', 'true');
  }
  return requestJson(
    '/api/upload',
    {
      method: 'POST',
      body: formData,
    },
    60000,
  );
}

export async function loadSampleDataset(): Promise<PreviewResponse & { message: string }> {
  return requestJson(
    '/api/upload',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ load_sample: true }),
    },
    30000,
  );
}

export async function removeUploadedFile(storedName: string): Promise<{
  message: string;
  version: number;
}> {
  return requestJson(`/api/dataset/file/${encodeURIComponent(storedName)}`, {
    method: 'DELETE',
  });
}

export async function saveColumnMapping(
  mapping: Record<CanonicalField, string | null>,
): Promise<{
  mapping: Record<CanonicalField, string | null>;
  mapping_valid: boolean;
  missing_required: string[];
  version: number;
}> {
  return requestJson('/api/mapping', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mapping }),
  });
}

export async function getPreview(): Promise<PreviewResponse> {
  return requestJson('/api/preview');
}

export async function resetDataset(): Promise<{
  message: string;
  has_dataset: boolean;
  version: number;
}> {
  return requestJson('/api/dataset', { method: 'DELETE' });
}

export async function getCleaningSummary(): Promise<CleaningResponse> {
  return requestJson('/api/cleaning-summary');
}

export async function runDataCleaning(options: {
  missing_strategy: 'drop_rows' | 'fill_median_mode' | 'fill_zero_unknown';
  remove_duplicates: boolean;
  coerce_types: boolean;
  remove_invalid_dates: boolean;
  remove_invalid_quantities: boolean;
  remove_invalid_prices: boolean;
}): Promise<CleaningResponse> {
  return requestJson(
    '/api/clean',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    },
    60000,
  );
}

export async function restoreRawDataset(): Promise<{
  message: string;
  is_cleaned: boolean;
  version: number;
}> {
  return requestJson('/api/clean/restore', { method: 'POST' });
}

export async function getDashboard(): Promise<DashboardResponse> {
  return requestJson('/api/dashboard');
}

export async function getMonthlySales(): Promise<MonthlySalesResponse> {
  return requestJson('/api/sales/monthly');
}

export async function getProductSales(): Promise<ProductSalesResponse> {
  return requestJson('/api/sales/products');
}

export async function getCitySales(): Promise<CitySalesResponse> {
  return requestJson('/api/sales/cities');
}

export async function getInsights(): Promise<InsightsResponse> {
  return requestJson('/api/insights');
}

export async function getSettings(): Promise<{
  settings: WorkspaceSettings;
  has_dataset: boolean;
}> {
  return requestJson('/api/settings');
}

export async function saveSettings(
  settings: Partial<WorkspaceSettings>,
): Promise<{ settings: WorkspaceSettings; version: number }> {
  return requestJson('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
}

export function getChartImageUrl(
  chartType: ChartType,
  version: number,
  topN?: number,
): string {
  const params = new URLSearchParams({ v: String(version) });
  if (topN) params.set('top_n', String(topN));
  return buildApiUrl(`/api/charts/${chartType}?${params.toString()}`);
}

export async function triggerBinaryDownload(
  path: string,
  fallbackFilename: string,
): Promise<void> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 90000);

  try {
    const response = await fetch(buildApiUrl(path), { signal: controller.signal });
    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const err = await response.json();
        throw new Error(err.error || 'Download failed.');
      }
      throw new Error(`Download failed with status ${response.status}.`);
    }

    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match?.[1] || fallbackFilename;

    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Report download timed out. Please retry.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
