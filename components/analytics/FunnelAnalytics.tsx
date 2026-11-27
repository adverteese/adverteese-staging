import { InfoTip } from '@/components/ui/info-tip';
import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Target,
  Users,
  ArrowRight,
  Download,
  Activity,
  Zap,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import logger from '@/lib/logger';

interface FunnelStage {
  name: string;
  value: number;
  percentage: number;
  dropoffRate: number;
  color: string;
  insights: string[];
}

interface UserJourney {
  stage: string;
  users: number;
  conversionRate: number;
  avgTimeSpent: number;
  bounceRate: number;
  topExitReasons: string[];
}

interface ConversionPath {
  path: string;
  users: number;
  conversionRate: number;
  revenue: number;
}

interface FunnelAnalyticsProps {
  userId?: string;
  timeframe?: '7d' | '30d' | '90d';
  adId?: string;
}

const FunnelAnalytics: React.FC<FunnelAnalyticsProps> = ({ userId, timeframe = '30d', adId }) => {
  const [funnelData, setFunnelData] = useState<FunnelStage[]>([]);
  const [userJourneys, setUserJourneys] = useState<UserJourney[]>([]);
  const [conversionPaths, setConversionPaths] = useState<ConversionPath[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSegment, setSelectedSegment] = useState('all');

  useEffect(() => {
    generateFunnelData();
  }, [userId, timeframe, adId, selectedSegment]);

  const generateFunnelData = () => {
    setLoading(true);

    // Simulate comprehensive funnel data
    const mockFunnelData: FunnelStage[] = [
      {
        name: 'Ad Impressions',
        value: 125430,
        percentage: 100,
        dropoffRate: 0,
        color: '#3b82f6',
        insights: ['Peak performance during 2-4 PM', 'Mobile users show 23% higher engagement'],
      },
      {
        name: 'Ad Clicks',
        value: 8765,
        percentage: 7.0,
        dropoffRate: 93.0,
        color: '#10b981',
        insights: ['Highest CTR from UK traffic', 'Video ads perform 45% better'],
      },
      {
        name: 'Landing Page Views',
        value: 6543,
        percentage: 5.2,
        dropoffRate: 25.4,
        color: '#f59e0b',
        insights: ['28% bounce rate needs improvement', 'Page load time impacts 15% of users'],
      },
      {
        name: 'Product Views',
        value: 4321,
        percentage: 3.4,
        dropoffRate: 34.0,
        color: '#8b5cf6',
        insights: ['Mobile users scroll 2x more', 'Price visibility increases engagement'],
      },
      {
        name: 'Add to Cart',
        value: 2876,
        percentage: 2.3,
        dropoffRate: 33.4,
        color: '#f97316',
        insights: ['Cart abandonment spikes at shipping page', 'Guest checkout reduces friction'],
      },
      {
        name: 'Checkout Started',
        value: 1654,
        percentage: 1.3,
        dropoffRate: 42.5,
        color: '#06b6d4',
        insights: ['Payment options affect completion', '2-step checkout shows better results'],
      },
      {
        name: 'Purchase Complete',
        value: 1234,
        percentage: 1.0,
        dropoffRate: 25.4,
        color: '#84cc16',
        insights: ['Average order value: $87.50', 'Return customers convert 3x better'],
      },
    ];

    const mockUserJourneys: UserJourney[] = [
      {
        stage: 'Awareness',
        users: 125430,
        conversionRate: 7.0,
        avgTimeSpent: 12.5,
        bounceRate: 65.2,
        topExitReasons: ['Not interested', 'Looking around', 'Price comparison'],
      },
      {
        stage: 'Interest',
        users: 8765,
        conversionRate: 74.6,
        avgTimeSpent: 145.8,
        bounceRate: 25.4,
        topExitReasons: ['Slow loading', 'Confusing navigation', 'No mobile optimization'],
      },
      {
        stage: 'Consideration',
        users: 6543,
        conversionRate: 66.0,
        avgTimeSpent: 320.5,
        bounceRate: 34.0,
        topExitReasons: ['High shipping cost', 'No reviews', 'Limited payment options'],
      },
      {
        stage: 'Purchase Intent',
        users: 4321,
        conversionRate: 66.5,
        avgTimeSpent: 420.2,
        bounceRate: 33.5,
        topExitReasons: ['Complex checkout', 'Unexpected fees', 'Security concerns'],
      },
      {
        stage: 'Purchase',
        users: 2876,
        conversionRate: 57.5,
        avgTimeSpent: 680.1,
        bounceRate: 42.5,
        topExitReasons: ['Payment failed', 'Changed mind', 'Found better deal'],
      },
    ];

    const mockConversionPaths: ConversionPath[] = [
      {
        path: 'Google Ads → Landing → Product → Purchase',
        users: 456,
        conversionRate: 12.4,
        revenue: 39840,
      },
      {
        path: 'Facebook → Blog → Product → Cart → Purchase',
        users: 321,
        conversionRate: 8.7,
        revenue: 28035,
      },
      {
        path: 'Instagram → Direct → Purchase',
        users: 234,
        conversionRate: 15.6,
        revenue: 20475,
      },
      {
        path: 'TikTok → Landing → Signup → Purchase',
        users: 189,
        conversionRate: 6.3,
        revenue: 16533,
      },
      {
        path: 'YouTube → Video → Product → Purchase',
        users: 156,
        conversionRate: 11.2,
        revenue: 13644,
      },
    ];

    setFunnelData(mockFunnelData);
    setUserJourneys(mockUserJourneys);
    setConversionPaths(mockConversionPaths);
    setLoading(false);
  };

  const exportFunnelReport = () => {
    logger.debug('Exporting funnel report');
  };

  const getStageColor = (index: number) => {
    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#f97316', '#06b6d4', '#84cc16'];
    return colors[index % colors.length];
  };

  const getConversionRate = (current: number, previous: number) => {
    return previous > 0 ? ((current / previous) * 100).toFixed(1) : '0';
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-96">
          <div className="text-center space-y-4">
            <Activity className="w-12 h-12 animate-spin mx-auto text-primary" />
            <p className="text-muted-foreground">Analyzing funnel data...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Target className="w-5 h-5" />
                Conversion Funnel Analysis
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Detailed user journey and conversion optimization insights
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select value={selectedSegment} onValueChange={setSelectedSegment}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  <SelectItem value="mobile">Mobile Users</SelectItem>
                  <SelectItem value="desktop">Desktop Users</SelectItem>
                  <SelectItem value="new">New Users</SelectItem>
                  <SelectItem value="returning">Returning Users</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={exportFunnelReport}>
                <Download className="w-4 h-4 mr-2" />
                Export
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="funnel" className="space-y-4">
            <TabsList>
              <TabsTrigger value="funnel" className="flex items-center gap-2">
                <Target className="w-4 h-4" />
                Funnel View
              </TabsTrigger>
              <TabsTrigger value="journey" className="flex items-center gap-2">
                <Users className="w-4 h-4" />
                User Journey
              </TabsTrigger>
              <TabsTrigger value="paths" className="flex items-center gap-2">
                <Activity className="w-4 h-4" />
                Conversion Paths
              </TabsTrigger>
              <TabsTrigger value="insights" className="flex items-center gap-2">
                <Zap className="w-4 h-4" />
                Insights
              </TabsTrigger>
            </TabsList>

            <TabsContent value="funnel" className="space-y-6">
              {/* Funnel Visualization */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">Conversion Funnel</h3>
                <div className="space-y-2">
                  {funnelData.map((stage, index) => (
                    <div key={stage.name} className="relative">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-3">
                          <span className="font-medium">{stage.name}</span>
                          <Badge variant="outline" className="text-xs">
                            {stage.value.toLocaleString()} users
                          </Badge>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-lg">{stage.percentage}%</div>
                          {index > 0 && (
                            <div className="text-xs text-destructive">
                              -{stage.dropoffRate}% drop-off
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="relative mb-4">
                        <Progress value={stage.percentage * 10} className="h-12" />
                        <div
                          className="absolute inset-0 rounded-full opacity-80"
                          style={{
                            backgroundColor: stage.color,
                            width: `${stage.percentage * 10}%`,
                            borderRadius: '6px',
                          }}
                        />
                        <div className="absolute inset-0 flex items-center justify-center text-white font-bold">
                          {stage.percentage}%
                        </div>
                      </div>

                      {index < funnelData.length - 1 && (
                        <div className="flex items-center justify-center mb-2">
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <ArrowRight className="w-3 h-3" />
                            <span>
                              {getConversionRate(funnelData[index + 1].value, stage.value)}%
                              conversion rate
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Stage Comparison */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Stage Performance Comparison</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={funnelData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis
                        dataKey="name"
                        className="text-xs"
                        angle={-45}
                        textAnchor="end"
                        height={100}
                      />
                      <YAxis className="text-xs" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'hsl(var(--background))',
                          border: '1px solid hsl(var(--border))',
                          borderRadius: '8px',
                        }}
                      />
                      <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="journey" className="space-y-6">
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">User Journey Analysis</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {userJourneys.map((journey, index) => (
                    <Card key={journey.stage}>
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center justify-between text-base">
                          <span>{journey.stage}</span>
                          <Badge style={{ backgroundColor: getStageColor(index) }}>
                            {journey.users.toLocaleString()}
                          </Badge>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-2 gap-4 text-sm">
                          <div>
                            <span className="text-muted-foreground">Conversion Rate</span>
                            <div className="font-bold text-primary">{journey.conversionRate}%</div>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Avg Time</span>
                            <div className="font-bold">{Math.round(journey.avgTimeSpent)}s</div>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Bounce Rate</span>
                            <div className="font-bold text-destructive">{journey.bounceRate}%</div>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Users</span>
                            <div className="font-bold">{journey.users.toLocaleString()}</div>
                          </div>
                        </div>

                        <div>
                          <span className="text-xs text-muted-foreground">Top Exit Reasons:</span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {journey.topExitReasons.slice(0, 2).map((reason, idx) => (
                              <Badge key={idx} variant="outline" className="text-xs">
                                {reason}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="paths" className="space-y-6">
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">Top Conversion Paths</h3>
                <div className="space-y-3">
                  {conversionPaths.map((path, index) => (
                    <Card key={index}>
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex-1">
                            <div className="font-medium text-sm mb-1">{path.path}</div>
                            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                              <span>{path.users} users</span>
                              <span>{path.conversionRate}% conversion</span>
                              <span>${path.revenue.toLocaleString()} revenue</span>
                            </div>
                          </div>
                          <div className="text-right">
                            <Badge variant={index < 2 ? 'default' : 'outline'}>#{index + 1}</Badge>
                          </div>
                        </div>
                        <div className="mt-2">
                          <Progress value={path.conversionRate * 5} className="h-2" />
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="insights" className="space-y-6">
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">Optimization Insights</h3>

                {/* Critical Issues */}
                <Card className="border-destructive/20">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-destructive">
                      <AlertTriangle className="w-5 h-5" />
                      Critical Issues
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="p-3 bg-destructive/10 rounded-lg">
                      <div className="font-medium">High Drop-off at Checkout</div>
                      <div className="text-sm text-muted-foreground">
                        42.5% of users abandon at checkout stage - consider simplifying the process
                      </div>
                    </div>
                    <div className="p-3 bg-destructive/10 rounded-lg">
                      <div className="font-medium">Mobile Experience Issues</div>
                      <div className="text-sm text-muted-foreground">
                        Page load time on mobile is 3.2s above optimal - affecting 28% of
                        conversions
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Opportunities */}
                <Card className="border-success/20">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-success">
                      <CheckCircle className="w-5 h-5" />
                      Optimization Opportunities
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="p-3 bg-success/10 rounded-lg">
                      <div className="font-medium">Improve Landing Page</div>
                      <div className="text-sm text-muted-foreground">
                        A/B testing shows 23% improvement with video hero section
                      </div>
                      <Badge className="mt-2 bg-success text-success-foreground">
                        +$12,400 potential revenue
                      </Badge>
                    </div>
                    <div className="p-3 bg-success/10 rounded-lg">
                      <div className="font-medium">Retargeting Campaign<InfoTip term="retargeting" /></div>
                      <div className="text-sm text-muted-foreground">
                        6,543 users viewed products but didn't purchase - high retargeting potential
                      </div>
                      <Badge className="mt-2 bg-success text-success-foreground">
                        +$8,200 potential revenue
                      </Badge>
                    </div>
                  </CardContent>
                </Card>

                {/* Stage-specific Insights */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {funnelData.slice(0, 4).map((stage) => (
                    <Card key={stage.name}>
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base">{stage.name}</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-2">
                          {stage.insights.map((insight, idx) => (
                            <div key={idx} className="text-sm p-2 bg-muted/50 rounded">
                              {insight}
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
};

export default FunnelAnalytics;
