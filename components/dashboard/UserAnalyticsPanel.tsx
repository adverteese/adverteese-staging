import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Eye, MousePointer, Target, TrendingUp } from 'lucide-react';
import { calculateClickRate } from '@/utils/metrics';

interface UserAnalyticsPanelProps {
  adData: Array<{
    id: string;
    title: string;
    views_count: number;
    clicks_count: number;
    created_at: string;
    status: string;
  }>;
}

export const UserAnalyticsPanel: React.FC<UserAnalyticsPanelProps> = ({ adData }) => {
  // Calculate real analytics metrics from ad data
  const totalViews = adData.reduce((sum, ad) => sum + ad.views_count, 0);
  const totalClicks = adData.reduce((sum, ad) => sum + ad.clicks_count, 0);
  const ctr = calculateClickRate(totalViews, totalClicks);

  // Prepare chart data from real ad data
  const chartData = adData.slice(0, 5).map((ad) => ({
    name: ad.title.length > 20 ? ad.title.substring(0, 20) + '...' : ad.title,
    views: ad.views_count,
    clicks: ad.clicks_count,
  }));

  return (
    <div className="space-y-6">
      {/* Key Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Views</CardTitle>
            <Eye className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalViews.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground flex items-center mt-1">
              <TrendingUp className="w-3 h-3 mr-1" />
              Across {adData.length} ads
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Clicks</CardTitle>
            <MousePointer className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalClicks.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground flex items-center mt-1">
              <Target className="w-3 h-3 mr-1" />
              User engagement
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Click-Through Rate</CardTitle>
            <Target className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{ctr.toFixed(2)}%</div>
            <div className="w-full bg-muted rounded-full h-2 mt-2">
              <div
                className="bg-primary h-2 rounded-full transition-all"
                style={{ width: `${Math.min(ctr * 10, 100)}%` }}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Ad Performance Chart */}
      {chartData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Ad Performance Overview</CardTitle>
            <p className="text-sm text-muted-foreground">Views and clicks for your ads</p>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis stroke="hsl(var(--muted-foreground))" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: 'var(--radius)',
                  }}
                />
                <Bar dataKey="views" fill="hsl(var(--primary))" name="Views" />
                <Bar dataKey="clicks" fill="hsl(var(--chart-2))" name="Clicks" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {chartData.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Eye className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">No ad data available</h3>
            <p className="text-muted-foreground text-center mb-4">
              Create your first ad to start seeing performance analytics
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
