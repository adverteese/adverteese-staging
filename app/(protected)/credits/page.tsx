'use client';

import { InfoTip } from '@/components/ui/info-tip';
import type { ElementType } from 'react';
import { Link } from '@/lib/navigation';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useAICredits, AI_CREDIT_COSTS, AICreditType } from '@/hooks/useAICredits';
import { RefreshCw, Sparkles, Video, Image as ImageIcon, PenLine, TrendingUp } from 'lucide-react';

const CREDIT_CONFIG: Record<
  AICreditType,
  { label: string; description: string; icon: ElementType; gradient: string }
> = {
  text: { label: 'Text generation', description: 'Ad copy + CTA scripting', icon: PenLine, gradient: 'from-sky-500 to-indigo-500' },
  image: { label: 'Image generation', description: 'Hero images & variations', icon: ImageIcon, gradient: 'from-emerald-500 to-teal-500' },
  video: { label: 'Video generation', description: '8-second cinematic clips', icon: Video, gradient: 'from-orange-500 to-rose-500' },
};

const formatCredits = (value: number) =>
  Number.isInteger(value) ? value.toString() : value.toFixed(1).replace(/\.0$/, '');

const Credits = () => {
  const { summary, loading, error, refresh } = useAICredits();
  const bundleCost =
    AI_CREDIT_COSTS.text + AI_CREDIT_COSTS.image + AI_CREDIT_COSTS.video;

  const actions = (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={refresh}>
        <RefreshCw className="mr-2 h-4 w-4" />
        Refresh
      </Button>
      <Button asChild size="sm">
        <Link to="/billing">Manage plan</Link>
      </Button>
    </div>
  );

  const renderUsageBreakdown = () => {
    if (!summary) return null;
    return (
      <Card>
        <CardHeader className="space-y-1">
          <CardTitle>Asset usage</CardTitle>
          <p className="text-sm text-muted-foreground">
            Every generation draws from the shared credit pool. Below shows how you’re spending it.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {(Object.keys(CREDIT_CONFIG) as AICreditType[]).map((type) => {
            const config = CREDIT_CONFIG[type];
            const cost = AI_CREDIT_COSTS[type];
            const usedCredits = summary.usageByType[type];
            const runsCompleted = cost > 0 ? Math.floor(usedCredits / cost) : 0;
            const Icon = config.icon;
            return (
              <div
                key={type}
                className="flex items-center justify-between gap-4 rounded-lg border p-3"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-r ${config.gradient} text-white`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-medium">{config.label}</p>
                    <p className="text-xs text-muted-foreground">{config.description}</p>
                  </div>
                </div>
                <div className="text-right text-sm">
                  <p className="font-semibold">{formatCredits(usedCredits)} credits used</p>
                  <p className="text-xs text-muted-foreground">
                    ≈ {runsCompleted} {type} run{runsCompleted === 1 ? '' : 's'} (cost {cost}{' '}
                    credit{cost === 1 ? '' : 's'} each)
                  </p>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    );
  };

  const renderPlanSummary = () => {
    if (!summary) return null;
    const totalCredits = summary.totalCredits;
    const percent =
      totalCredits > 0
        ? Math.max(Math.min((summary.remainingCredits / totalCredits) * 100, 100), 0)
        : 0;
    return (
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Current plan</CardTitle>
            <p className="text-sm text-muted-foreground">
              Credits reset when your subscription renews.
            </p>
          </div>
          <Badge variant="outline" className="uppercase">
            {summary.planName || 'Unknown plan'}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-semibold">
                {formatCredits(summary.remainingCredits)}
              </span>
              <span className="text-muted-foreground">credits remaining<InfoTip term="credits" /></span>
            </div>
            <Progress value={percent} className="mt-3 h-2" />
          </div>
          <p className="text-sm text-muted-foreground">
            Credits are shared across all assets. A full run (copy + image + video) uses{' '}
            {formatCredits(bundleCost)} credits, so you can request approximately{' '}
            {bundleCost > 0
              ? Math.max(Math.floor(summary.remainingCredits / bundleCost), 0)
              : 0}{' '}
            more full bundles.
          </p>
        </CardContent>
      </Card>
    );
  };

  const renderEmptyState = () => (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle>No AI credits yet<InfoTip term="credits" /></CardTitle>
        <p className="text-sm text-muted-foreground">
          Subscribe to a paid plan to unlock AI copy, image, and video generation credits.
        </p>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/pricing">View plans</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/billing">Open billing</Link>
        </Button>
      </CardContent>
    </Card>
  );

  return (
    <DashboardLayout
      title="AI Credits"
      subtitle="Monitor and plan the credits consumed by Anabel's copy, image, and video generation."
      actions={actions}
    >
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : summary ? (
        <div className="space-y-4">
          {renderPlanSummary()}
          {renderUsageBreakdown()}
          <Card className="border border-dashed">
            <CardHeader className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <div>
                <CardTitle className="text-base">Optimize your usage</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Credits refresh on renewal. Prioritize the assets that move your funnel forward.
                </p>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <div className="rounded-lg border p-3">
                <TrendingUp className="mb-2 h-4 w-4 text-primary" />
                <p className="text-sm font-medium">Bundle generations</p>
                <p className="text-sm text-muted-foreground">
                  Brief Anabel once to produce copy, visuals, and video in a single request.
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <TrendingUp className="mb-2 h-4 w-4 text-primary" />
                <p className="text-sm font-medium">Reuse successful assets</p>
                <p className="text-sm text-muted-foreground">
                  Save top-performing prompts in Templates to conserve credits.
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <TrendingUp className="mb-2 h-4 w-4 text-primary" />
                <p className="text-sm font-medium">Review before regenerating</p>
                <p className="text-sm text-muted-foreground">
                  Small edits often beat re-runs. Use edit tools before requesting new assets.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        renderEmptyState()
      )}
    </DashboardLayout>
  );
};

export default Credits;

