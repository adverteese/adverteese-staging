/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface ChartDatum {
  name: string;
  views: number;
  clicks: number;
  clickRate: number;
}

export interface StatusDatum {
  name: string;
  value: number;
  color: string;
}

export interface DailyDatum {
  date: string;
  views: number;
  clicks: number;
}

export interface AnalyticsData {
  totalViews: number;
  totalClicks: number;
  totalAds: number;
  clickRate: number;
  chartData: ChartDatum[];
  statusData: StatusDatum[];
  dailyData: DailyDatum[];
}

export type ExportStatus = 'idle' | 'collecting' | 'rendering' | 'packaging' | 'complete' | 'error';
