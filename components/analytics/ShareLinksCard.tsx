'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { supabase } from '@/integrations/supabase/client';
import { SHARE_SOURCES, buildShareLink } from '@/utils/shareLinks';
import { toast } from 'sonner';

interface ShareAd {
  id: string;
  title: string;
  unique_slug: string;
}

// Share links that tell the business where their visitors came from.
export default function ShareLinksCard({ userId }: { userId?: string }) {
  const [ads, setAds] = useState<ShareAd[]>([]);
  const [counts, setCounts] = useState<Record<string, Record<string, number>>>({});

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('ads')
        .select('id, title, unique_slug')
        .eq('user_id', userId)
        .eq('status', 'approved')
        .not('unique_slug', 'is', null)
        .order('created_at', { ascending: false })
        .limit(10);
      const list = (data ?? []) as ShareAd[];
      if (cancelled) return;
      setAds(list);
      if (list.length === 0) return;
      const { data: rows } = await supabase
        .from('ad_daily_source_stats')
        .select('ad_id, source, views')
        .in('ad_id', list.map((ad) => ad.id));
      const next: Record<string, Record<string, number>> = {};
      for (const row of (rows ?? []) as { ad_id: string; source: string; views: number }[]) {
        next[row.ad_id] ??= {};
        next[row.ad_id][row.source] = (next[row.ad_id][row.source] ?? 0) + row.views;
      }
      if (!cancelled) setCounts(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId || ads.length === 0) return null;

  const copy = async (ad: ShareAd, source: string) => {
    try {
      await navigator.clipboard.writeText(buildShareLink(window.location.origin, ad.unique_slug, source));
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link');
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Share your ads and see where visitors come from
          <InfoTip term="shareLinks" />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {ads.map((ad) => {
          const adCounts = counts[ad.id] ?? {};
          const entries = Object.entries(adCounts).sort((a, b) => b[1] - a[1]);
          return (
            <div key={ad.id} className="space-y-2">
              <p className="text-sm font-medium">{ad.title}</p>
              <div className="flex flex-wrap gap-2">
                {SHARE_SOURCES.map((source) => (
                  <Button
                    key={source.key}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void copy(ad, source.key)}
                  >
                    Copy {source.label} link
                  </Button>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                {entries.length === 0
                  ? 'No visits from shared links yet.'
                  : entries.map(([name, views]) => `${name}: ${views}`).join(' · ')}
              </p>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
