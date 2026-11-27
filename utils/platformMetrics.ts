import type { SupabaseClient } from '@supabase/supabase-js';

export interface PlatformMetricSnapshot {
  publication_id: string;
  ad_id: string | null;
  platform: string | null;
  impressions: number | null;
  clicks: number | null;
  spend: number | null;
  revenue: number | null;
  conversions: number | null;
  reach: number | null;
  ctr: number | null;
  cpc: number | null;
  fetched_at: string | null;
  additional_metrics: Record<string, unknown> | null;
}

const CHUNK_SIZE = 100;

export async function loadLatestPlatformMetrics(
  client: SupabaseClient,
  publicationIds: string[],
): Promise<Map<string, PlatformMetricSnapshot>> {
  const metricsMap = new Map<string, PlatformMetricSnapshot>();

  if (publicationIds.length === 0) {
    return metricsMap;
  }

  for (let index = 0; index < publicationIds.length; index += CHUNK_SIZE) {
    const chunk = publicationIds.slice(index, index + CHUNK_SIZE);
    const { data, error } = await client
      .from('ad_platform_metrics_latest')
      .select(
        `
        publication_id,
        ad_id,
        platform,
        impressions,
        clicks,
        spend,
        revenue,
        conversions,
        reach,
        ctr,
        cpc,
        fetched_at,
        additional_metrics
      `,
      )
      .in('publication_id', chunk);

    if (error) {
      throw error;
    }

    for (const row of data ?? []) {
      if (row && row.publication_id) {
        metricsMap.set(row.publication_id, row as PlatformMetricSnapshot);
      }
    }
  }

  return metricsMap;
}
