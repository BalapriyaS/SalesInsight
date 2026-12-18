export type PageId =
  | 'overview'
  | 'upload'
  | 'cleaning'
  | 'sales'
  | 'products'
  | 'cities'
  | 'insights'
  | 'reports'
  | 'settings';

export type CanonicalField =
  | 'order_date'
  | 'order_id'
  | 'product'
  | 'category'
  | 'quantity'
  | 'unit_price'
  | 'total_sales'
  | 'customer'
  | 'city';

export type ChartType =
  | 'monthly_revenue'
  | 'monthly_orders'
  | 'product_performance'
  | 'city_sales'
  | 'category_revenue'
  | 'revenue_distribution';

export interface UploadedFileMeta {
  filename: string;
  stored_name: string;
  is_sample_file?: boolean;
  size_bytes: number;
  rows: number;
  columns: number;
  column_names: string[];
  status: string;
}

export interface DatasetCapabilities {
  core_analysis_available: boolean;
  order_id_available: boolean;
  category_analysis_available: boolean;
  city_analysis_available: boolean;
  customer_analysis_available?: boolean;
  unit_price_available?: boolean;
  total_sales_available?: boolean;
  unavailable_explanations: string[];
}

export interface WorkspaceSettings {
  currency_symbol: '$' | '€' | '£' | '₹' | '¥';
  default_top_n: 5 | 10 | 15;
  date_format: 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'DD MMM YYYY';
}

export interface PreviewResponse {
  has_dataset: boolean;
  is_cleaned?: boolean;
  is_sample?: boolean;
  uploaded_at?: string | null;
  files: UploadedFileMeta[];
  concat_warnings?: string[];
  columns: string[];
  mapping: Record<CanonicalField, string | null>;
  field_labels: Record<CanonicalField, string>;
  required_fields: CanonicalField[];
  missing_required?: string[];
  capabilities?: DatasetCapabilities;
  total_rows?: number;
  total_columns?: number;
  preview: Record<string, string | number | null>[];
  version?: number;
}

export interface MissingColumnStat {
  field: CanonicalField;
  label: string;
  source_column: string | null;
  missing_count: number;
  missing_pct: number;
}

export interface CleaningWarning {
  severity: 'warning' | 'error';
  type: string;
  message: string;
}

export interface DatasetInspection {
  total_rows: number;
  total_columns: number;
  total_missing_cells: number;
  missing_by_column: MissingColumnStat[];
  duplicate_rows: number;
  duplicate_order_ids: number;
  invalid_dates: number;
  non_numeric_quantities: number;
  negative_or_zero_quantities: number;
  non_numeric_prices: number;
  invalid_prices: number;
  total_invalid_records?: number;
  warnings: CleaningWarning[];
  raw_preview: Record<string, string | number | null>[];
}

export interface CleaningSummaryResult {
  original_rows: number;
  cleaned_rows: number;
  rows_removed_total: number;
  missing_values_before: number;
  missing_values_after: number;
  missing_values_handled: number;
  duplicates_removed: number;
  rows_dropped_missing: number;
  invalid_dates_excluded: number;
  invalid_quantities_excluded: number;
  invalid_prices_excluded: number;
  total_invalid_excluded: number;
  strategy_used: string;
  actions_applied: string[];
  cleaned_preview: Record<string, string | number | null>[];
}

export interface CleaningHistoryEntry {
  original_rows: number;
  cleaned_rows: number;
  missing_detected: number;
  missing_handled: number;
  duplicates_removed: number;
  invalid_excluded: number;
  strategy_used: string;
  cleaned_at: string;
}

export interface CleaningResponse {
  has_dataset: boolean;
  is_cleaned?: boolean;
  capabilities?: DatasetCapabilities;
  missing_required?: string[];
  inspection?: DatasetInspection;
  last_cleaning_summary?: CleaningSummaryResult | null;
  cleaning_summary?: CleaningSummaryResult;
  cleaning_history?: CleaningHistoryEntry[];
  message?: string;
  version?: number;
}

export interface RecentTransaction {
  order_id: string;
  order_date: string;
  product: string;
  category: string;
  city: string;
  quantity: number;
  unit_price: number;
  revenue: number;
}

export interface DashboardKPIs {
  empty: boolean;
  total_revenue: number;
  total_orders: number;
  units_sold: number;
  average_order_value: number;
  median_order_value: number;
  total_products?: number;
  total_customers?: number | null;
  best_selling_product: {
    name: string;
    revenue: number;
    units: number;
  } | null;
  top_performing_city: {
    name: string;
    revenue: number;
    orders: number;
  } | null;
  date_range: {
    start: string;
    end: string;
  } | null;
  recent_transactions: RecentTransaction[];
}

export interface MonthlyMetric {
  month_key: string;
  month_label: string;
  revenue: number;
  orders: number;
  units: number;
  avg_order_value: number;
  mom_growth_pct: number | null;
}

export interface ProductMetric {
  rank: number;
  product: string;
  category: string;
  units_sold: number;
  revenue: number;
  orders: number;
  avg_unit_price: number;
  revenue_share_pct: number;
}

export interface CategoryMetric {
  category: string;
  revenue: number;
  units_sold: number;
  orders: number;
  product_count: number;
  revenue_share_pct: number;
}

export interface CityMetric {
  rank: number;
  city: string;
  revenue: number;
  orders: number;
  units_sold: number;
  avg_order_value: number;
  revenue_share_pct: number;
}

export interface BusinessInsight {
  category: string;
  title: string;
  detail: string;
}

export interface InsightsResponse {
  has_dataset: boolean;
  is_cleaned?: boolean;
  version?: number;
  kpis?: DashboardKPIs;
  highest_month?: MonthlyMetric | null;
  top_product_revenue?: ProductMetric | null;
  top_product_units?: ProductMetric | null;
  top_city?: CityMetric | null;
  top_category?: CategoryMetric | null;
  insights: BusinessInsight[];
}

export interface DashboardResponse {
  has_dataset: boolean;
  mapping_incomplete?: boolean;
  missing_required?: string[];
  empty?: boolean;
  is_cleaned?: boolean;
  is_sample?: boolean;
  files?: UploadedFileMeta[];
  capabilities?: DatasetCapabilities;
  settings?: WorkspaceSettings;
  version?: number;
  kpis?: DashboardKPIs;
  highest_month?: MonthlyMetric | null;
  monthly_months?: MonthlyMetric[];
  top_products?: ProductMetric[];
  category_breakdown?: CategoryMetric[];
  top_cities?: CityMetric[];
  city_available?: boolean;
}

export interface MonthlySalesResponse {
  has_dataset: boolean;
  is_cleaned?: boolean;
  months: MonthlyMetric[];
  highest_month: MonthlyMetric | null;
  lowest_month: MonthlyMetric | null;
  total_months: number;
  avg_monthly_revenue: number;
  total_revenue?: number;
  total_orders?: number;
  version?: number;
}

export interface ProductSalesResponse {
  has_dataset: boolean;
  is_cleaned?: boolean;
  total_products: number;
  top_5_by_units: ProductMetric[];
  top_10_by_units?: ProductMetric[];
  top_10_by_revenue: ProductMetric[];
  lowest_performing: ProductMetric[];
  all_products: ProductMetric[];
  category_breakdown: CategoryMetric[];
  category_available: boolean;
  version?: number;
}

export interface CitySalesResponse {
  has_dataset: boolean;
  is_cleaned?: boolean;
  available: boolean;
  reason?: string | null;
  cities: CityMetric[];
  highest_city: CityMetric | null;
  lowest_city: CityMetric | null;
  total_cities: number;
  total_revenue?: number;
  version?: number;
}
