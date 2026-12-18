import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Lightbulb,
  MapPin,
  Menu,
  Package,
  RefreshCw,
  Settings,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  ApiError,
  getCitySales,
  getCleaningSummary,
  getDashboard,
  getInsights,
  getMonthlySales,
  getPreview,
  getProductSales,
  getSettings,
  loadSampleDataset,
} from './api/client';
import { BusinessInsightsPage } from './pages/BusinessInsightsPage';
import { CityAnalysisPage } from './pages/CityAnalysisPage';
import { DataCleaningPage } from './pages/DataCleaningPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProductPerformancePage } from './pages/ProductPerformancePage';
import { ReportsPage } from './pages/ReportsPage';
import { SalesAnalysisPage } from './pages/SalesAnalysisPage';
import { SettingsPage } from './pages/SettingsPage';
import { UploadDatasetPage } from './pages/UploadDatasetPage';
import type {
  BusinessInsight,
  CitySalesResponse,
  CleaningResponse,
  DashboardResponse,
  InsightsResponse,
  MonthlySalesResponse,
  PageId,
  PreviewResponse,
  ProductSalesResponse,
  WorkspaceSettings,
} from './types';

const NAV_ITEMS: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload Dataset', icon: Upload },
  { id: 'cleaning', label: 'Data Cleaning', icon: Sparkles },
  { id: 'sales', label: 'Sales Analysis', icon: BarChart3 },
  { id: 'products', label: 'Product Analysis', icon: Package },
  { id: 'cities', label: 'Geographic Analysis', icon: MapPin },
  { id: 'insights', label: 'Business Insights', icon: Lightbulb },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DEFAULT_SETTINGS: WorkspaceSettings = {
  currency_symbol: '$',
  default_top_n: 10,
  date_format: 'YYYY-MM-DD',
};

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [cleaning, setCleaning] = useState<CleaningResponse | null>(null);
  const [monthly, setMonthly] = useState<MonthlySalesResponse | null>(null);
  const [products, setProducts] = useState<ProductSalesResponse | null>(null);
  const [cities, setCities] = useState<CitySalesResponse | null>(null);
  const [insightsData, setInsightsData] = useState<InsightsResponse | null>(null);
  const [insights, setInsights] = useState<BusinessInsight[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);

  const [loading, setLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [backendCode, setBackendCode] = useState<string | null>(null);

  const loadedVersionRef = useRef<Partial<Record<PageId, number>>>({});
  const currentVersionRef = useRef<number>(0);
  const previewRef = useRef<PreviewResponse | null>(null);
  const settingsRef = useRef<WorkspaceSettings>(DEFAULT_SETTINGS);

  const loadPageData = useCallback(async (page: PageId, force = false) => {
    const knownVersion = currentVersionRef.current;
    if (!force && knownVersion > 0 && loadedVersionRef.current[page] === knownVersion) {
      return;
    }

    setPageLoading(true);
    setGlobalError(null);
    setBackendCode(null);

    try {
      const needBase = force || loadedVersionRef.current.upload !== knownVersion || !previewRef.current;
      let latestPreview = previewRef.current;
      let activeSettings = settingsRef.current;
      if (needBase) {
        const [settingsRes, previewRes] = await Promise.all([getSettings(), getPreview()]);
        activeSettings = settingsRes.settings || DEFAULT_SETTINGS;
        settingsRef.current = activeSettings;
        setSettings(activeSettings);
        previewRef.current = previewRes;
        setPreview(previewRes);
        latestPreview = previewRes;
        const ver = previewRes.version || 1;
        currentVersionRef.current = ver;
        loadedVersionRef.current.upload = ver;
      }

      const activeVer = currentVersionRef.current || 1;
      const hasDataset = Boolean(latestPreview?.has_dataset);

      if (!hasDataset) {
        setDashboard({ has_dataset: false, settings: activeSettings });
        setCleaning({ has_dataset: false });
        setMonthly({
          has_dataset: false,
          months: [],
          highest_month: null,
          lowest_month: null,
          total_months: 0,
          avg_monthly_revenue: 0,
        });
        setProducts({
          has_dataset: false,
          total_products: 0,
          top_5_by_units: [],
          top_10_by_units: [],
          top_10_by_revenue: [],
          lowest_performing: [],
          all_products: [],
          category_breakdown: [],
          category_available: false,
        });
        setCities({
          has_dataset: false,
          available: false,
          cities: [],
          highest_city: null,
          lowest_city: null,
          total_cities: 0,
        });
        setInsightsData({ has_dataset: false, insights: [] });
        setInsights([]);
        loadedVersionRef.current[page] = activeVer;
        return;
      }

      if (page === 'overview' || page === 'reports') {
        const dashRes = await getDashboard();
        setDashboard(dashRes);
        loadedVersionRef.current.overview = activeVer;
        loadedVersionRef.current.reports = activeVer;
      } else if (page === 'cleaning') {
        const cleanRes = await getCleaningSummary();
        setCleaning(cleanRes);
        loadedVersionRef.current.cleaning = activeVer;
      } else if (page === 'sales') {
        const [monthlyRes, insightsRes] = await Promise.all([getMonthlySales(), getInsights()]);
        setMonthly(monthlyRes);
        setInsightsData(insightsRes);
        setInsights(insightsRes.insights || []);
        loadedVersionRef.current.sales = activeVer;
        loadedVersionRef.current.insights = activeVer;
      } else if (page === 'products') {
        const prodRes = await getProductSales();
        setProducts(prodRes);
        loadedVersionRef.current.products = activeVer;
      } else if (page === 'cities') {
        const cityRes = await getCitySales();
        setCities(cityRes);
        loadedVersionRef.current.cities = activeVer;
      } else if (page === 'insights') {
        const insightsRes = await getInsights();
        setInsightsData(insightsRes);
        setInsights(insightsRes.insights || []);
        loadedVersionRef.current.insights = activeVer;
      } else if (page === 'settings') {
        const settingsRes = await getSettings();
        const nextSettings = settingsRes.settings || DEFAULT_SETTINGS;
        settingsRef.current = nextSettings;
        setSettings(nextSettings);
        loadedVersionRef.current.settings = activeVer;
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setGlobalError(err.message);
        setBackendCode(err.code || null);
      } else {
        setGlobalError(
          err instanceof Error ? err.message : 'Unable to connect to the Python analytics backend.',
        );
      }
    } finally {
      setLoading(false);
      setPageLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPageData(activePage, false);
  }, [activePage, loadPageData]);

  useEffect(() => {
    if (backendCode !== 'PYTHON_BOOTSTRAPPING') return;
    const timer = window.setTimeout(() => {
      void loadPageData(activePage, true);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [backendCode, activePage, loadPageData]);

  const fetchAllWorkspaceData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    }
    loadedVersionRef.current = {};
    await loadPageData(activePage, true);
  }, [activePage, loadPageData]);

  const handleLoadSample = async () => {
    setLoadingSample(true);
    setGlobalError(null);
    setBackendCode(null);
    try {
      await loadSampleDataset();
      loadedVersionRef.current = {};
      await loadPageData(activePage, true);
    } catch (err) {
      if (err instanceof ApiError) {
        setGlobalError(err.message);
        setBackendCode(err.code || null);
      } else {
        setGlobalError(err instanceof Error ? err.message : 'Failed to load sample dataset.');
      }
    } finally {
      setLoadingSample(false);
    }
  };

  const handleNavigate = (page: PageId) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) || NAV_ITEMS[0];

  const datasetStatusText = (() => {
    if (!preview?.has_dataset) return 'No dataset loaded';
    const fileLabel =
      preview.files.length === 1
        ? preview.files[0].filename
        : `${preview.files.length} combined CSV files`;
    const rowLabel = `${(preview.total_rows || 0).toLocaleString('en-US')} rows`;
    const cleanLabel = preview.is_cleaned ? 'Cleaned' : 'Raw (uncleaned)';
    return `${fileLabel} · ${rowLabel} · ${cleanLabel}`;
  })();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-8 h-8 rounded-md bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              SalesInsight
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Sidebar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-slate-200 text-xs text-slate-500">
          <p className="font-medium text-slate-700">Python Analytics Engine</p>
          <p className="mt-0.5">Flask · Pandas · NumPy · Matplotlib</p>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-md hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span
              className="hidden md:inline text-xs text-slate-500 font-mono-tabular max-w-xs truncate"
              title={datasetStatusText}
            >
              {datasetStatusText}
            </span>

            <button
              type="button"
              onClick={() => void fetchAllWorkspaceData(true)}
              disabled={refreshing || pageLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              title="Refresh analytics and Matplotlib charts"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || pageLoading ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>

            <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200 shrink-0">
              <img
                src="/src/assets/images/analyst_profile_avatar_1797603683718.jpg"
                alt="Analyst profile"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-slate-200"
              />
              <div className="hidden sm:block text-left leading-tight">
                <p className="text-xs font-medium text-slate-900 whitespace-nowrap">Alex Morgan</p>
                <p className="text-[11px] text-slate-500 whitespace-nowrap">Data Analyst</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {globalError && (
            <div className="mb-5 bg-white border border-red-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-red-700">
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => void fetchAllWorkspaceData(true)}
                className="px-3 py-1 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded transition-colors whitespace-nowrap"
              >
                Retry Connection
              </button>
            </div>
          )}

          {activePage === 'overview' && (
            <OverviewPage
              data={dashboard}
              loading={loading || pageLoading}
              error={globalError}
              settings={settings}
              onNavigate={handleNavigate}
              onLoadSample={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activePage === 'upload' && (
            <UploadDatasetPage
              preview={preview}
              onRefreshAll={() => fetchAllWorkspaceData(true)}
              onNavigate={handleNavigate}
            />
          )}

          {activePage === 'cleaning' && (
            <DataCleaningPage
              cleaning={cleaning}
              loading={loading || pageLoading}
              onRefreshAll={() => fetchAllWorkspaceData(true)}
              onNavigate={handleNavigate}
              onLoadSample={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activePage === 'sales' && (
            <SalesAnalysisPage
              monthly={monthly}
              insights={insights}
              loading={loading || pageLoading}
              settings={settings}
              onNavigate={handleNavigate}
              onLoadSample={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activePage === 'products' && (
            <ProductPerformancePage
              products={products}
              loading={loading || pageLoading}
              settings={settings}
              onNavigate={handleNavigate}
              onLoadSample={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activePage === 'cities' && (
            <CityAnalysisPage
              cities={cities}
              loading={loading || pageLoading}
              settings={settings}
              onNavigate={handleNavigate}
              onLoadSample={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activePage === 'insights' && (
            <BusinessInsightsPage
              data={insightsData}
              loading={loading || pageLoading}
              settings={settings}
              onNavigate={handleNavigate}
              onLoadSample={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activePage === 'reports' && (
            <ReportsPage
              dashboard={dashboard}
              onNavigate={handleNavigate}
              onLoadSample={handleLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              settings={settings}
              hasDataset={Boolean(preview?.has_dataset)}
              onRefreshAll={() => fetchAllWorkspaceData(true)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
