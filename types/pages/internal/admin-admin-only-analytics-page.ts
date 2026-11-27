/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface UserGrowthRecord {
  created_at: string;
}

export interface AdRecord {
  title?: string | null;
  created_at: string;
  status: string;
  views_count: number | null;
  clicks_count: number | null;
}

export interface PaymentRecord {
  created_at: string;
  amount: number;
  status: string;
  currency: string;
}

export interface CategoryRecord {
  category_id: string;
  ad_categories: { name: string } | null;
}

export interface TimeSeriesPoint {
  date: string;
  count: number;
}

export interface RevenuePoint {
  date: string;
  amount: number;
}

export interface CategoryPoint {
  name: string;
  value: number;
}

export interface AdPerformancePoint {
  title: string;
  views: number;
  clicks: number;
  ctr: string;
}

export interface AnalyticsData {
  userGrowth: TimeSeriesPoint[];
  adPerformance: AdPerformancePoint[];
  revenueData: RevenuePoint[];
  categoryDistribution: CategoryPoint[];
  userEngagement: TimeSeriesPoint[];
  monthlyStats: {
    totalUsers: number;
    totalAds: number;
    totalRevenue: number;
    growthRate: number;
  };
}
