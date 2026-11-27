import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type Supabase = SupabaseClient<Database>;

interface AdRow {
  id: string;
  title: string;
  description: string;
  cta_text: string | null;
  target_audience: string | null;
  audience_demographics: string | null;
  category_id: string | null;
  objective: Database['public']['Enums']['campaign_objective'];
  created_at: string;
}

interface MetricsRow {
  ad_id: string;
  impressions: number | null;
  clicks: number | null;
  spend: number | null;
  conversions: number | null;
  reach: number | null;
  ctr: number | null;
  cpc: number | null;
  fetched_at: string | null;
  additional_metrics: Database['public']['Tables']['ad_platform_metrics']['Row']['additional_metrics'] | null;
}

export interface RelatedAdMatch {
  ad: AdRow;
  score: number;
  matchSignals: string[];
  metrics: {
    impressions: number;
    clicks: number;
    spend: number;
    conversions: number;
    reach: number;
    ctr: number | null;
    cpc: number | null;
    lastFetchedAt: string | null;
    locations: string[];
  } | null;
}

const STOPWORDS = new Set([
  'with',
  'that',
  'this',
  'from',
  'your',
  'have',
  'about',
  'into',
  'you',
  'our',
  'and',
  'for',
  'the',
  'their',
  'they',
  'them',
  'will',
  'can',
  'need',
  'want',
  'new',
  'get',
  'make',
  'create',
  'generate',
  'copy',
  'ad',
  'ads',
]);

const tokenize = (value: string): string[] =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));

const uniqueLower = (values: string[]): string[] => {
  const set = new Set(values.map((value) => value.toLowerCase()));
  return Array.from(set);
};

const extractLocationsFromValue = (value: unknown, accumulator: Set<string>) => {
  if (!value) return;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed) accumulator.add(trimmed);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => extractLocationsFromValue(entry, accumulator));
    return;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    Object.values(record).forEach((entry) => extractLocationsFromValue(entry, accumulator));
  }
};

const extractLocationsFromMetrics = (
  metrics: MetricsRow['additional_metrics'],
): string[] => {
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) {
    return [];
  }
  const locations = new Set<string>();
  const record = metrics as Record<string, unknown>;
  extractLocationsFromValue(record.locations, locations);
  extractLocationsFromValue(record.region, locations);
  extractLocationsFromValue(record.targeting, locations);
  if (record.raw && typeof record.raw === 'object') {
    const raw = record.raw as Record<string, unknown>;
    extractLocationsFromValue(raw.locations, locations);
    extractLocationsFromValue(raw.region, locations);
    extractLocationsFromValue(raw.targeting, locations);
  }
  return uniqueLower(Array.from(locations));
};

const buildAdKeywordSet = (ad: AdRow): Set<string> => {
  const fields = [
    ad.title,
    ad.description,
    ad.target_audience ?? '',
    ad.audience_demographics ?? '',
  ];
  return new Set(fields.flatMap(tokenize));
};

const aggregateMetrics = (rows: MetricsRow[]): RelatedAdMatch['metrics'] => {
  if (!rows.length) return null;
  let impressions = 0;
  let clicks = 0;
  let spend = 0;
  let conversions = 0;
  let reach = 0;
  let cpc: number | null = null;
  let ctr: number | null = null;
  let lastFetchedAt: string | null = null;
  const locations = new Set<string>();

  rows.forEach((row) => {
    impressions += row.impressions ?? 0;
    clicks += row.clicks ?? 0;
    spend += row.spend ?? 0;
    conversions += row.conversions ?? 0;
    reach += row.reach ?? 0;
    if (typeof row.cpc === 'number') {
      cpc = cpc === null ? row.cpc : Math.min(cpc, row.cpc);
    }
    if (row.fetched_at && (!lastFetchedAt || row.fetched_at > lastFetchedAt)) {
      lastFetchedAt = row.fetched_at;
    }
    extractLocationsFromMetrics(row.additional_metrics).forEach((loc) => locations.add(loc));
  });

  if (impressions > 0) {
    ctr = (clicks / impressions) * 100;
  } else if (rows.some((row) => typeof row.ctr === 'number')) {
    const ctrValues = rows
      .map((row) => (typeof row.ctr === 'number' ? row.ctr : null))
      .filter((value): value is number => value !== null);
    if (ctrValues.length > 0) {
      ctr = ctrValues.reduce((sum, value) => sum + value, 0) / ctrValues.length;
    }
  }

  return {
    impressions,
    clicks,
    spend,
    conversions,
    reach,
    ctr,
    cpc,
    lastFetchedAt,
    locations: Array.from(locations),
  };
};

const scoreMatch = ({
  adKeywords,
  promptKeywords,
  desiredLocations,
  metrics,
}: {
  adKeywords: Set<string>;
  promptKeywords: Set<string>;
  desiredLocations: string[];
  metrics: RelatedAdMatch['metrics'];
}): { score: number; matchSignals: string[] } => {
  let score = 0;
  const matchSignals: string[] = [];

  if (desiredLocations.length > 0) {
    const availableLocations = new Set<string>(metrics?.locations ?? []);
    const overlap = desiredLocations.filter((loc) => availableLocations.has(loc.toLowerCase()));
    if (overlap.length > 0) {
      score += overlap.length * 3;
      matchSignals.push('location match');
    }
  }

  const interestOverlap = Array.from(promptKeywords).filter((token) => adKeywords.has(token));
  if (interestOverlap.length > 0) {
    score += interestOverlap.length * 2;
    matchSignals.push('interest match');
  }

  if (metrics?.ctr && metrics.ctr > 0) {
    score += Math.min(metrics.ctr, 5) / 5;
  }

  return { score, matchSignals };
};

export const fetchRelatedAds = async ({
  supabase,
  userId,
  prompt,
  targetLocations,
  limit = 3,
}: {
  supabase: Supabase;
  userId: string;
  prompt: string;
  targetLocations: string[];
  limit?: number;
}): Promise<RelatedAdMatch[]> => {
  const adsResponse = await supabase
    .from('ads')
    .select(
      'id, title, description, cta_text, target_audience, audience_demographics, category_id, objective, created_at',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);

  if (adsResponse.error || !adsResponse.data?.length) {
    return [];
  }

  const ads = adsResponse.data as AdRow[];
  const adIds = ads.map((ad) => ad.id);
  const metricsResponse = await supabase
    .from('ad_platform_metrics_latest')
    .select(
      'ad_id, impressions, clicks, spend, conversions, reach, ctr, cpc, fetched_at, additional_metrics',
    )
    .in('ad_id', adIds);

  const metricsByAd = new Map<string, MetricsRow[]>();
  if (metricsResponse.data) {
    metricsResponse.data.forEach((row) => {
      const entry = row as MetricsRow;
      if (!metricsByAd.has(entry.ad_id)) {
        metricsByAd.set(entry.ad_id, []);
      }
      metricsByAd.get(entry.ad_id)?.push(entry);
    });
  }

  const desiredLocations = targetLocations
    .map((loc) => loc.trim())
    .filter(Boolean)
    .map((loc) => loc.toLowerCase());
  const promptKeywords = new Set(tokenize(prompt));

  const matches = ads
    .map((ad) => {
      const metrics = aggregateMetrics(metricsByAd.get(ad.id) ?? []);
      const adKeywords = buildAdKeywordSet(ad);
      const { score, matchSignals } = scoreMatch({
        adKeywords,
        promptKeywords,
        desiredLocations,
        metrics,
      });
      return {
        ad,
        score,
        matchSignals,
        metrics,
      } as RelatedAdMatch;
    })
    .filter((match) => match.matchSignals.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return matches;
};
