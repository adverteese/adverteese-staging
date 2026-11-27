'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { describeWhatWorked, type WhatWorkedSummary } from '@/utils/whatWorked';

interface WhatWorkedCardProps {
  userId?: string;
}

interface Item {
  adId: string;
  title: string;
  summary: WhatWorkedSummary;
}

// One plain sentence per ad, built from Adverteese's own records plus what the
// platforms reported. Hidden until at least one ad has enough results.
export default function WhatWorkedCard({ userId }: WhatWorkedCardProps) {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!userId) return;
      // The database only returns this person's own ads.
      const { data, error } = await supabase
        .from('ad_impact_dataset')
        .select('*')
        .eq('user_id', userId)
        .order('platform_clicks', { ascending: false })
        .limit(50);
      if (error || !data) return;

      const ids = data.map((row) => row.ad_id).filter((id): id is string => Boolean(id));
      const titles = new Map<string, string>();
      if (ids.length > 0) {
        const { data: ads } = await supabase.from('ads').select('id, title').in('id', ids);
        for (const ad of ads ?? []) titles.set(ad.id, ad.title);
      }

      const next: Item[] = [];
      for (const row of data) {
        if (!row.ad_id) continue;
        const summary = describeWhatWorked(row);
        if (summary) next.push({ adId: row.ad_id, title: titles.get(row.ad_id) ?? 'Your ad', summary });
        if (next.length === 5) break;
      }
      if (!cancelled) setItems(next);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>What worked<InfoTip term="whatWorked" /></CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {items.map(({ adId, title, summary }) => (
          <div key={adId} className="space-y-2">
            <p className="text-sm font-semibold">{title}</p>
            <p className="text-sm">{summary.headline}</p>
            <div className="flex flex-wrap gap-2">
              {summary.facts.map((fact) => (
                <Badge key={fact.label} variant="secondary" className="font-normal">
                  {fact.label}: {fact.value}
                </Badge>
              ))}
            </div>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          Based on how each ad did on Adverteese and on the ad platforms. A summary appears once
          an ad has had enough views to compare fairly.
        </p>
      </CardContent>
    </Card>
  );
}
