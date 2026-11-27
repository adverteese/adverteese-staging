'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { isPremiumPlanTier } from '@/utils/premium';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';

interface AudienceInsightsProps {
  // "mine": only the ads owned by userId.
  // "all": every ad (admins only; the database returns nothing to others).
  scope?: 'mine' | 'all';
  userId?: string;
  title?: string;
}

interface Row {
  platform: string;
  dimension: string;
  bucket: string;
  impressions: number;
}

const AGE_ORDER = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '55+', '65+'];
const GENDER_LABEL: Record<string, string> = { female: 'Women', male: 'Men' };
const PLATFORM_LABEL: Record<string, string> = {
  facebook_ads: 'Facebook',
  instagram_ads: 'Instagram',
  google_ads: 'Google',
  youtube_ads: 'YouTube',
  tiktok_ads: 'TikTok',
};
const PLATFORM_ORDER = Object.keys(PLATFORM_LABEL);
const PLATFORM_COLOR: Record<string, string> = {
  facebook_ads: '#2f6fe0',
  instagram_ads: '#c2358f',
  google_ads: '#d98a00',
  youtube_ads: '#d6342b',
  tiktok_ads: '#0f9b8e',
};
// Only the combined chart uses these. Platforms report older ages in different
// groups (TikTok has one "55+", Meta and Google split it), so for the combined
// chart alone they are added together. The per-platform charts never do this.
const COMBINED_BUCKETS = ['13-17', '18-24', '25-34', '35-44', '45-54', '55+'];
const toCombinedBucket = (bucket: string) =>
  bucket === '55-64' || bucket === '65+' ? '55+' : bucket;

function summarise(rows: Row[], dimension: 'age' | 'gender') {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.dimension !== dimension || row.bucket === 'unknown') continue;
    totals.set(row.bucket, (totals.get(row.bucket) ?? 0) + Number(row.impressions || 0));
  }
  const sum = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  const entries = Array.from(totals.entries()).map(([bucket, impressions]) => ({
    bucket,
    impressions,
    percent: sum > 0 ? Math.round((impressions / sum) * 100) : 0,
  }));
  if (dimension === 'age') {
    entries.sort((a, b) => AGE_ORDER.indexOf(a.bucket) - AGE_ORDER.indexOf(b.bucket));
  } else {
    entries.sort((a, b) => b.impressions - a.impressions);
  }
  return { entries, sum };
}

interface CombinedSeries {
  platform: string;
  values: number[];
}

function CombinedChart({ series, buckets }: { series: CombinedSeries[]; buckets: string[] }) {
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const W = 640;
  const H = 280;
  const L = 44;
  const R = 16;
  const T = 12;
  const B = 36;
  const shown = series.filter((item) => !hidden[item.platform]);
  const top = Math.max(10, ...series.flatMap((item) => item.values));
  const max = Math.ceil(top / 10) * 10;
  const x = (i: number) => L + ((W - L - R) * i) / Math.max(buckets.length - 1, 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = Array.from({ length: max / 10 + 1 }, (_, i) => i * 10);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show or hide platforms">
        {series.map((item) => (
          <button
            key={item.platform}
            type="button"
            aria-pressed={!hidden[item.platform]}
            onClick={() => setHidden((prev) => ({ ...prev, [item.platform]: !prev[item.platform] }))}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
              hidden[item.platform] ? 'opacity-40' : ''
            }`}
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: PLATFORM_COLOR[item.platform] }}
            />
            {PLATFORM_LABEL[item.platform]}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full min-w-[420px] text-muted-foreground"
          role="img"
          aria-label="Line chart comparing the age groups reached on each platform"
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={L}
                x2={W - R}
                y1={y(tick)}
                y2={y(tick)}
                stroke="currentColor"
                strokeOpacity={0.18}
              />
              <text x={L - 8} y={y(tick) + 4} textAnchor="end" fontSize={12} fill="currentColor">
                {tick}%
              </text>
            </g>
          ))}
          {buckets.map((bucket, i) => (
            <text key={bucket} x={x(i)} y={H - 12} textAnchor="middle" fontSize={12} fill="currentColor">
              {bucket}
            </text>
          ))}
          {shown.map((item) => (
            <g key={item.platform}>
              <path
                d={item.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ')}
                fill="none"
                stroke={PLATFORM_COLOR[item.platform]}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {item.values.map((v, i) => (
                <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={PLATFORM_COLOR[item.platform]}>
                  <title>{`${PLATFORM_LABEL[item.platform]}, ${buckets[i]}: ${v}%`}</title>
                </circle>
              ))}
            </g>
          ))}
        </svg>
      </div>
      <p className="text-xs text-muted-foreground">
        Share of people reached, by age group. In this chart only, &quot;55-64&quot; and
        &quot;65+&quot; are added together so every platform lines up. The separate charts below
        keep each platform&apos;s own groups.
      </p>
    </div>
  );
}

function Bars({
  entries,
  label,
}: {
  entries: { bucket: string; percent: number }[];
  label: (bucket: string) => string;
}) {
  return (
    <div className="space-y-2">
      {entries.map((entry) => (
        <div key={entry.bucket} className="flex items-center gap-3 text-sm">
          <span className="w-16 shrink-0 text-muted-foreground">{label(entry.bucket)}</span>
          <div className="h-2 flex-1 rounded bg-muted">
            <div
              className="h-2 rounded bg-primary"
              style={{ width: `${Math.max(entry.percent, 2)}%` }}
            />
          </div>
          <span className="w-10 shrink-0 text-right tabular-nums">{entry.percent}%</span>
        </div>
      ))}
    </div>
  );
}

export default function AudienceInsights({
  scope = 'mine',
  userId,
  title = 'Who your ads are reaching',
}: AudienceInsightsProps) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const { subscriptionStatus, loading: planLoading } = useSubscriptionStatus();
  // Admin views (scope "all") are never gated; a business needs a Premium plan.
  const allowed =
    scope === 'all' ||
    (subscriptionStatus.isActive && isPremiumPlanTier(subscriptionStatus.plan?.tier));

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    const load = async () => {
      let query = supabase
        .from('ad_platform_demographics_current')
        .select('platform, dimension, bucket, impressions')
        .limit(5000);
      if (scope === 'mine') {
        if (!userId) {
          if (!cancelled) setRows([]);
          return;
        }
        const { data: ownAds, error: adsError } = await supabase
          .from('ads')
          .select('id')
          .eq('user_id', userId)
          .limit(1000);
        const ids = (ownAds ?? []).map((ad) => ad.id);
        if (adsError || ids.length === 0) {
          if (!cancelled) setRows([]);
          return;
        }
        query = query.in('ad_id', ids);
      }
      const { data, error } = await query;
      if (!cancelled) setRows(error ? [] : ((data ?? []) as Row[]));
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [scope, userId, allowed]);

  // Kept separate per platform: the same ad reaches different people on
  // different apps, so blending them would hide what's actually happening.
  const platforms = PLATFORM_ORDER.map((platform) => {
    const platformRows = (rows ?? []).filter((row) => row.platform === platform);
    return {
      platform,
      age: summarise(platformRows, 'age'),
      gender: summarise(platformRows, 'gender'),
    };
  }).filter((p) => p.age.entries.length > 0 || p.gender.entries.length > 0);
  const hasData = platforms.length > 0;

  const combinedSeries: CombinedSeries[] = platforms
    .filter((p) => p.age.sum > 0)
    .map((p) => {
      const byBucket = new Map<string, number>();
      for (const entry of p.age.entries) {
        const key = toCombinedBucket(entry.bucket);
        byBucket.set(key, (byBucket.get(key) ?? 0) + entry.impressions);
      }
      return {
        platform: p.platform,
        values: COMBINED_BUCKETS.map((bucket) =>
          p.age.sum > 0 ? Math.round(((byBucket.get(bucket) ?? 0) / p.age.sum) * 100) : 0,
        ),
      };
    });
  const combinedBuckets = COMBINED_BUCKETS.filter((_, i) =>
    combinedSeries.some((item) => item.values[i] > 0),
  );
  const combinedFiltered = combinedSeries.map((item) => ({
    platform: item.platform,
    values: item.values.filter((_, i) => combinedBuckets.includes(COMBINED_BUCKETS[i])),
  }));

  if (planLoading) return null;
  if (!allowed) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}<InfoTip term="audience" /></CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            On Premium plans you can see who the ad platforms say your ads reached, platform by
            platform. This stays private to you.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}<InfoTip term="audience" /></CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {rows === null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : !hasData ? (
          <p className="text-sm text-muted-foreground">
            Audience details appear here once your ads have been live for a while and reached
            enough people. Ad platforms only share them when there are enough views to protect
            privacy.
          </p>
        ) : (
          <>
            {combinedFiltered.length >= 2 && (
              <CombinedChart series={combinedFiltered} buckets={combinedBuckets} />
            )}
            {platforms.map(({ platform, age, gender }) => (
              <div key={platform} className="space-y-3">
                <h3 className="text-sm font-semibold">{PLATFORM_LABEL[platform]}</h3>
                <div className="grid gap-6 md:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-xs font-medium text-muted-foreground">Age</h4>
                    <Bars entries={age.entries} label={(b) => b} />
                  </div>
                  <div>
                    <h4 className="mb-2 text-xs font-medium text-muted-foreground">Gender</h4>
                    <Bars entries={gender.entries} label={(b) => GENDER_LABEL[b] ?? b} />
                  </div>
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Shown separately for each platform, because the same ad reaches different people
              on different apps. These are group totals reported by the platforms
              {scope === 'all' ? ' across all ads' : ' for your ads'}. They don&apos;t identify
              anyone, and they are only visible to you and used to improve your future campaigns.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
