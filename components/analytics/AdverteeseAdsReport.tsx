'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';

// How ads perform on Adverteese's own ads page. Visitors there are anonymous,
// so this shows views and clicks only. An ad appears once it has real traction.
export const ADVERTEESE_REPORT_MIN_VIEWS = 1000;

interface AdverteeseAdsReportProps {
  scope?: 'mine' | 'all';
  userId?: string;
  title?: string;
}

interface AdRow {
  id: string;
  title: string;
  views_count: number;
  clicks_count: number;
}

export default function AdverteeseAdsReport({
  scope = 'mine',
  userId,
  title = 'Performing on Adverteese',
}: AdverteeseAdsReportProps) {
  const [rows, setRows] = useState<AdRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (scope === 'mine' && !userId) return;
      let query = supabase
        .from('ads')
        .select('id, title, views_count, clicks_count')
        .eq('status', 'approved')
        .gte('views_count', ADVERTEESE_REPORT_MIN_VIEWS)
        .order('views_count', { ascending: false })
        .limit(10);
      if (scope === 'mine' && userId) query = query.eq('user_id', userId);
      const { data, error } = await query;
      if (!cancelled) setRows(error ? [] : ((data ?? []) as AdRow[]));
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [scope, userId]);

  // Hidden until at least one ad has real traction.
  if (rows.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}<InfoTip term="adsPageReport" /></CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          {rows.map((row) => {
            const views = Number(row.views_count || 0);
            const clicks = Number(row.clicks_count || 0);
            const rate = views > 0 ? ((clicks / views) * 100).toFixed(1) : '0.0';
            return (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span className="min-w-0 flex-1 truncate font-medium">{row.title}</span>
                <span className="tabular-nums text-muted-foreground">
                  {views.toLocaleString('en-GB')} views · {clicks.toLocaleString('en-GB')} clicks ·{' '}
                  {rate}% clicked
                </span>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Shown once an ad has had {ADVERTEESE_REPORT_MIN_VIEWS.toLocaleString('en-GB')} views on
          the Adverteese ads page. Visitors there are anonymous, so this shows views and clicks
          only.
        </p>
      </CardContent>
    </Card>
  );
}
