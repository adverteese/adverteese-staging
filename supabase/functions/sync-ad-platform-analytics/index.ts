import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  analyzeInternalInvocation,
  ensureInternalCallHeaders,
} from "../_shared/internal-call.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import {
  computePublicAudienceLabel,
  type DemographicRow,
  mergeDemographicRows,
  type StoredAudienceRow,
} from "../_shared/audience-demographics.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";

type SupportedPlatform =
  | "google_ads"
  | "facebook_ads"
  | "instagram_ads"
  | "tiktok_ads"
  | "youtube_ads";
type AdsPublishingBillingMode = "connected_account" | "platform_wallet";

interface PublicationRecord {
  id: string;
  ad_id: string;
  platform: SupportedPlatform;
  status: string;
  platform_campaign_id: string | null;
  platform_ad_id: string | null;
  metadata: Record<string, unknown> | null;
}

interface InvokeResult<TData = Record<string, unknown>> {
  success: boolean;
  data?: TData;
  error?: string;
}

interface NormalizedMetrics {
  impressions?: number;
  clicks?: number;
  spend?: number;
  revenue?: number;
  conversions?: number;
  reach?: number;
  ctr?: number;
  cpc?: number;
  videoViews?: number;
  viewRate?: number;
  dateStart?: string;
  dateStop?: string;
  fetchedAt: string;
  raw?: {
    performance?: Record<string, unknown> | null;
    targeting?: Record<string, unknown> | null;
    region?: string | null;
    locations?: string[] | null;
    [key: string]: unknown;
  } | null;
}

interface PlatformSummary {
  processed: number;
  updated: number;
  failed: number;
}

interface SyncSummary {
  processed: number;
  updated: number;
  failed: number;
  perPlatform: Record<SupportedPlatform, PlatformSummary>;
  errors: Array<
    { publicationId: string; platform: SupportedPlatform; error: string }
  >;
}

type GeoLocationType = "country" | "region" | "city";

interface GeoCurrentMetricRow {
  publication_id: string;
  ad_id: string;
  platform: SupportedPlatform;
  location_type: GeoLocationType;
  location_label: string;
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
  ctr: number;
  locations: string[];
  is_estimated: boolean;
  metadata: Record<string, unknown> | null;
  fetched_at: string;
}

const SUPPORTED_PLATFORMS: SupportedPlatform[] = [
  "google_ads",
  "facebook_ads",
  "instagram_ads",
  "tiktok_ads",
  "youtube_ads",
];

const SUCCESS_STATUSES = ["published", "paused"];
const CRON_AUTH_HEADER = "x-cron-key";
const CRON_QUERY_PARAM = "cron_secret";
const NON_GEO_LOCATION_TOKENS = new Set([
  "home",
  "recent",
  "feed",
  "stories",
  "story",
  "reels",
  "explore",
  "search",
  "instream",
  "marketplace",
  "rightcolumn",
  "unknown",
  "unknownlocation",
  "unknownregion",
  "notset",
  "na",
  "null",
  "undefined",
]);

function normalizeLocationToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function isLikelyGeoLocationLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return false;
  const normalized = normalizeLocationToken(trimmed);
  if (!normalized) return false;
  if (NON_GEO_LOCATION_TOKENS.has(normalized)) return false;
  if (/^\d{3,}$/.test(trimmed.replace(/\s+/g, ""))) return false;
  return /\p{L}/u.test(trimmed);
}

function readHeader(headers: Headers, name: string): string | null {
  const target = name.toLowerCase();
  for (const [key, value] of headers.entries()) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return null;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed" },
      405,
      corsHeaders,
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    logger.error(
      "[SYNC-ANALYTICS] Missing Supabase configuration environment variables.",
    );
    return jsonResponse(
      { error: "Service misconfigured" },
      500,
      corsHeaders,
    );
  }

  const supabaseClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const authHeader = req.headers.get("Authorization") ??
    req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  const { isServiceRoleToken, isMarkedInternal } = analyzeInternalInvocation({
    headers: req.headers,
    token,
    serviceRoleKey,
  });

  const cronSecret = Deno.env.get("SYNC_ANALYTICS_CRON_SECRET") ?? "";
  const cronHeaderValue = readHeader(req.headers, CRON_AUTH_HEADER);
  const cronQueryValue = new URL(req.url).searchParams.get(CRON_QUERY_PARAM);
  const hasCronSecret = Boolean(cronSecret);
  const isCronAuthorized = hasCronSecret &&
    (cronHeaderValue === cronSecret || cronQueryValue === cronSecret);
  const isTrustedServiceInvocation = isServiceRoleToken && isMarkedInternal;

  if (!isTrustedServiceInvocation && !isCronAuthorized) {
    logger.warn("[SYNC-ANALYTICS] Unauthorized invocation attempt detected.", {
      hasCronSecret,
      providedCronHeader: Boolean(cronHeaderValue),
      providedCronQuery: Boolean(cronQueryValue),
      isServiceRoleToken,
      isMarkedInternal,
    });
    return jsonResponse({ error: "Unauthorized" }, 401, corsHeaders);
  }

  if (!isTrustedServiceInvocation && isCronAuthorized) {
    logger.info("[SYNC-ANALYTICS] Cron invocation accepted via shared secret.");
    logger.debug("[SYNC-ANALYTICS] Cron auth details", {
      usedQuerySecret: cronQueryValue === cronSecret,
      usedHeaderSecret: cronHeaderValue === cronSecret,
    });
  }
  if (isServiceRoleToken && !isMarkedInternal) {
    logger.info(
      "[SYNC-ANALYTICS] Service role invocation without internal marker; continuing.",
    );
  }

  const { data: publications, error: publicationsError } = await supabaseClient
    .from("ad_platform_publications")
    .select(
      "id, ad_id, platform, status, platform_campaign_id, platform_ad_id, metadata",
    )
    .in("status", SUCCESS_STATUSES)
    .not("platform_campaign_id", "is", null);

  if (publicationsError) {
    logger.error("[SYNC-ANALYTICS] Failed to load publications", {
      error: publicationsError.message,
    });
    return jsonResponse(
      {
        error: "Failed to load publications",
        details: publicationsError.message,
      },
      500,
      corsHeaders,
    );
  }

  const publicationRecords = (publications ?? []) as PublicationRecord[];
  const summary: SyncSummary = {
    processed: 0,
    updated: 0,
    failed: 0,
    perPlatform: buildPlatformSummary(),
    errors: [],
  };

  const internalHeaders = ensureInternalCallHeaders({
    Authorization: `Bearer ${serviceRoleKey}`,
  });

  for (const publication of publicationRecords) {
    if (!SUPPORTED_PLATFORMS.includes(publication.platform)) {
      continue;
    }

    summary.processed += 1;
    const platformSummary = summary.perPlatform[publication.platform];
    platformSummary.processed += 1;

    if (!publication.platform_campaign_id) {
      logger.warn("[SYNC-ANALYTICS] Skipping publication without campaign id", {
        publicationId: publication.id,
        platform: publication.platform,
      });
      summary.failed += 1;
      platformSummary.failed += 1;
      summary.errors.push({
        publicationId: publication.id,
        platform: publication.platform,
        error: "Missing platform campaign id",
      });
      continue;
    }

    try {
      const metrics = await fetchPlatformMetrics(
        supabaseClient,
        publication,
        internalHeaders,
      );

      await persistMetrics(supabaseClient, publication, metrics);

      // Audience (age / gender) data. Separate and fail-soft: if it can't be
      // fetched, the metrics above are still saved and counted as updated.
      if ((metrics.impressions ?? 0) > 0) {
        try {
          await syncAudienceData(supabaseClient, publication, internalHeaders);
          await refreshPublicAudienceLabel(supabaseClient, publication.ad_id);
        } catch (audienceError) {
          logger.warn("[SYNC-ANALYTICS] Audience data step failed", {
            publicationId: publication.id,
            platform: publication.platform,
            error: audienceError instanceof Error
              ? audienceError.message
              : String(audienceError),
          });
        }
      }

      summary.updated += 1;
      platformSummary.updated += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("[SYNC-ANALYTICS] Failed to sync metrics", {
        publicationId: publication.id,
        platform: publication.platform,
        error: message,
      });
      summary.failed += 1;
      platformSummary.failed += 1;
      summary.errors.push({
        publicationId: publication.id,
        platform: publication.platform,
        error: message,
      });
    }
  }

  return jsonResponse(
    {
      processed: summary.processed,
      updated: summary.updated,
      failed: summary.failed,
      perPlatform: summary.perPlatform,
      errors: summary.errors,
      timestamp: new Date().toISOString(),
    },
    200,
    corsHeaders,
  );
});

function buildPlatformSummary(): Record<SupportedPlatform, PlatformSummary> {
  return SUPPORTED_PLATFORMS.reduce((acc, platform) => {
    acc[platform] = { processed: 0, updated: 0, failed: 0 };
    return acc;
  }, {} as Record<SupportedPlatform, PlatformSummary>);
}

async function fetchPlatformMetrics(
  supabaseClient: SupabaseClient,
  publication: PublicationRecord,
  headers: Record<string, string>,
): Promise<NormalizedMetrics> {
  const { platform, ad_id: adId, platform_campaign_id: campaignId } =
    publication;
  const nowIso = new Date().toISOString();
  const publicationMetadata = metadataAsRecord(publication.metadata);
  const platformConnectionId = extractPublicationConnectionId(
    publicationMetadata,
  );
  const credentialMode = extractPublicationBillingMode(publicationMetadata);

  switch (platform) {
    case "google_ads": {
      const { data, error } = await supabaseClient.functions.invoke<
        InvokeResult
      >(
        "google-ads-integration",
        {
          headers,
          body: {
            action: "get_performance",
            adId,
            campaignId,
            credentialMode,
            platformConnectionId,
          },
        },
      );
      handleFunctionError("google_ads", data, error);
      return normalizeGoogleMetrics(data?.data, nowIso);
    }

    case "facebook_ads":
    case "instagram_ads": {
      const { data, error } = await supabaseClient.functions.invoke<
        InvokeResult
      >(
        "facebook-ads-integration",
        {
          headers,
          body: {
            action: "get_performance",
            adId,
            campaignId,
            platform,
            credentialMode,
            platformConnectionId,
          },
        },
      );
      handleFunctionError(platform, data, error);
      return normalizeMetaMetrics(data?.data, nowIso);
    }

    case "tiktok_ads": {
      const { data, error } = await supabaseClient.functions.invoke<
        InvokeResult
      >(
        "tiktok-ads-integration",
        {
          headers,
          body: {
            action: "get_performance",
            adId,
            campaignId,
            credentialMode,
            platformConnectionId,
          },
        },
      );
      handleFunctionError("tiktok_ads", data, error);
      return normalizeTikTokMetrics(data?.data, nowIso);
    }

    case "youtube_ads": {
      const { data, error } = await supabaseClient.functions.invoke<
        InvokeResult
      >(
        "youtube-ads-integration",
        {
          headers,
          body: {
            action: "get_performance",
            adId,
            campaignId,
            credentialMode,
            platformConnectionId,
          },
        },
      );
      handleFunctionError("youtube_ads", data, error);
      return normalizeYouTubeMetrics(data?.data, nowIso);
    }
    default: {
      throw new Error(`Unsupported platform: ${platform}`);
    }
  }
}

const AUDIENCE_FUNCTION_BY_PLATFORM: Record<SupportedPlatform, string> = {
  google_ads: "google-ads-integration",
  facebook_ads: "facebook-ads-integration",
  instagram_ads: "facebook-ads-integration",
  tiktok_ads: "tiktok-ads-integration",
  youtube_ads: "youtube-ads-integration",
};

function isDemographicRow(value: unknown): value is DemographicRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (row.dimension === "age" || row.dimension === "gender") &&
    typeof row.bucket === "string" &&
    ["impressions", "clicks", "spend", "reach"].every((key) =>
      typeof row[key] === "number" && Number.isFinite(row[key] as number)
    );
}

/**
 * Fetch measured age / gender results for a publication and store them
 * against that platform only (never blended across platforms, never public).
 * Existing rows are only replaced when new rows actually arrive, so a
 * temporary platform error never wipes data we already have.
 */
async function syncAudienceData(
  supabaseClient: SupabaseClient,
  publication: PublicationRecord,
  headers: Record<string, string>,
) {
  const publicationMetadata = metadataAsRecord(publication.metadata);
  const { data, error } = await supabaseClient.functions.invoke<InvokeResult>(
    AUDIENCE_FUNCTION_BY_PLATFORM[publication.platform],
    {
      headers,
      body: {
        action: "get_demographics",
        adId: publication.ad_id,
        campaignId: publication.platform_campaign_id,
        platform: publication.platform,
        credentialMode: extractPublicationBillingMode(publicationMetadata),
        platformConnectionId: extractPublicationConnectionId(
          publicationMetadata,
        ),
      },
    },
  );
  handleFunctionError(publication.platform, data, error);

  const rawRows = (data?.data as { rows?: unknown } | undefined)?.rows;
  const rows = mergeDemographicRows(
    Array.isArray(rawRows) ? rawRows.filter(isDemographicRow) : [],
  );
  if (rows.length === 0) return;

  const fetchedAt = new Date().toISOString();
  const { error: deleteError } = await supabaseClient
    .from("ad_platform_demographics_current")
    .delete()
    .eq("publication_id", publication.id);
  if (deleteError) {
    throw new Error(`Failed to reset audience data: ${deleteError.message}`);
  }
  const { error: insertError } = await supabaseClient
    .from("ad_platform_demographics_current")
    .insert(rows.map((row) => ({
      publication_id: publication.id,
      ad_id: publication.ad_id,
      platform: publication.platform,
      dimension: row.dimension,
      bucket: row.bucket,
      impressions: row.impressions,
      clicks: row.clicks,
      spend: row.spend,
      reach: row.reach,
      fetched_at: fetchedAt,
    })));
  if (insertError) {
    throw new Error(`Failed to save audience data: ${insertError.message}`);
  }
}

// Only touches ads whose owner switched the public label on. The database
// clears the label by itself when the owner switches it off.
async function refreshPublicAudienceLabel(
  supabaseClient: SupabaseClient,
  adId: string,
) {
  const { data: ad, error: adError } = await supabaseClient
    .from("ads")
    .select("show_audience_label")
    .eq("id", adId)
    .maybeSingle();
  if (adError) {
    throw new Error(`Failed to read label setting: ${adError.message}`);
  }
  if (!ad?.show_audience_label) return;

  const { data: rows, error: rowsError } = await supabaseClient
    .from("ad_platform_demographics_current")
    .select("platform, dimension, bucket, impressions")
    .eq("ad_id", adId)
    .eq("dimension", "age");
  if (rowsError) {
    throw new Error(`Failed to read audience data: ${rowsError.message}`);
  }

  const label = computePublicAudienceLabel((rows ?? []) as StoredAudienceRow[]);
  const { error: updateError } = await supabaseClient
    .from("ads")
    .update({ audience_label: label })
    .eq("id", adId);
  if (updateError) {
    throw new Error(`Failed to save audience label: ${updateError.message}`);
  }
}

async function persistMetrics(
  supabaseClient: SupabaseClient,
  publication: PublicationRecord,
  metrics: NormalizedMetrics,
) {
  const metricsWithTargeting = applyPublicationTargeting(
    metadataAsRecord(publication.metadata),
    metrics,
  );
  const additionalMetrics = {
    videoViews: valueOrNull(metricsWithTargeting.videoViews),
    viewRate: valueOrNull(metricsWithTargeting.viewRate),
    dateStart: metricsWithTargeting.dateStart ?? null,
    dateStop: metricsWithTargeting.dateStop ?? null,
    raw: metricsWithTargeting.raw ?? null,
  };

  const { error: insertError } = await supabaseClient.from(
    "ad_platform_metrics",
  ).insert({
    ad_id: publication.ad_id,
    publication_id: publication.id,
    platform: publication.platform,
    impressions: valueOrNull(metricsWithTargeting.impressions),
    clicks: valueOrNull(metricsWithTargeting.clicks),
    spend: valueOrNull(metricsWithTargeting.spend),
    revenue: valueOrNull(metricsWithTargeting.revenue),
    conversions: valueOrNull(metricsWithTargeting.conversions),
    reach: valueOrNull(metricsWithTargeting.reach),
    ctr: valueOrNull(metricsWithTargeting.ctr),
    cpc: valueOrNull(metricsWithTargeting.cpc),
    additional_metrics: additionalMetrics,
    fetched_at: metricsWithTargeting.fetchedAt,
  });
  if (insertError) {
    throw new Error(`Failed to insert metrics: ${insertError.message}`);
  }

  const mergedMetadata = mergeMetadataWithPerformance(
    publication.metadata,
    metricsWithTargeting,
  );

  const { error: updateError } = await supabaseClient
    .from("ad_platform_publications")
    .update({
      metadata: mergedMetadata,
      updated_at: metrics.fetchedAt,
    })
    .eq("id", publication.id);
  if (updateError) {
    throw new Error(
      `Failed to update publication metadata: ${updateError.message}`,
    );
  }

  await upsertCurrentMetrics(
    supabaseClient,
    publication,
    metricsWithTargeting,
    additionalMetrics,
  );

  await replaceCurrentGeoMetrics(
    supabaseClient,
    publication,
    metricsWithTargeting,
    mergedMetadata,
  );
}

function mergeMetadataWithPerformance(
  metadata: Record<string, unknown> | null,
  metrics: NormalizedMetrics,
): Record<string, unknown> {
  const base =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? { ...metadata }
      : {};

  const existingPerformance =
    base.performance && typeof base.performance === "object" &&
      !Array.isArray(base.performance)
      ? (base.performance as Record<string, unknown>)
      : {};
  const performance = {
    impressions: metrics.impressions ?? 0,
    views: metrics.impressions ?? 0,
    clicks: metrics.clicks ?? 0,
    spend: metrics.spend ?? 0,
    revenue: metrics.revenue ?? metrics.spend ?? 0,
    conversions: metrics.conversions ?? 0,
    reach: metrics.reach ?? 0,
    ctr: metrics.ctr ?? 0,
    cpc: metrics.cpc ?? 0,
    videoViews: metrics.videoViews ?? 0,
    viewRate: metrics.viewRate ?? 0,
    dateStart: metrics.dateStart ?? null,
    dateStop: metrics.dateStop ?? null,
    fetchedAt: metrics.fetchedAt,
    source: "sync-ad-platform-analytics",
  };

  const targeting = metrics.raw?.targeting ?? base.targeting ?? null;
  const region = metrics.raw?.region ?? base.region ?? null;
  const locations = metrics.raw?.locations ?? base.locations ?? null;
  const breakdown =
    (Array.isArray((metrics.raw as { breakdown?: unknown }).breakdown)
      ? (metrics.raw as { breakdown?: Record<string, unknown>[] }).breakdown
      : Array.isArray(
          (metrics.raw as { performance?: { breakdown?: unknown } }).performance
            ?.breakdown,
        )
      ? ((metrics.raw as {
        performance?: { breakdown?: Record<string, unknown>[] };
      }).performance?.breakdown ??
        null)
      : null) ??
      (Array.isArray((existingPerformance as { breakdown?: unknown }).breakdown)
        ? ((existingPerformance as { breakdown?: Record<string, unknown>[] })
          .breakdown ?? null)
        : null);
  if (breakdown) {
    performance.breakdown = breakdown;
  }

  return {
    ...base,
    performance: {
      ...existingPerformance,
      ...performance,
    },
    ...(targeting ? { targeting } : {}),
    ...(region ? { region } : {}),
    ...(locations ? { locations } : {}),
  };
}

async function upsertCurrentMetrics(
  supabaseClient: SupabaseClient,
  publication: PublicationRecord,
  metrics: NormalizedMetrics,
  additionalMetrics: Record<string, unknown>,
) {
  const { error } = await supabaseClient
    .from("ad_platform_metrics_current")
    .upsert(
      {
        publication_id: publication.id,
        ad_id: publication.ad_id,
        platform: publication.platform,
        impressions: valueOrNull(metrics.impressions),
        clicks: valueOrNull(metrics.clicks),
        spend: valueOrNull(metrics.spend),
        revenue: valueOrNull(metrics.revenue),
        conversions: valueOrNull(metrics.conversions),
        reach: valueOrNull(metrics.reach),
        ctr: valueOrNull(metrics.ctr),
        cpc: valueOrNull(metrics.cpc),
        additional_metrics: additionalMetrics,
        fetched_at: metrics.fetchedAt,
      },
      { onConflict: "publication_id" },
    );

  if (error) {
    throw new Error(`Failed to upsert current metrics: ${error.message}`);
  }
}

async function replaceCurrentGeoMetrics(
  supabaseClient: SupabaseClient,
  publication: PublicationRecord,
  metrics: NormalizedMetrics,
  mergedMetadata: Record<string, unknown>,
) {
  const rows = buildGeoCurrentRows(publication, metrics, mergedMetadata);

  const { error: deleteError } = await supabaseClient
    .from("ad_platform_geo_metrics_current")
    .delete()
    .eq("publication_id", publication.id);

  if (deleteError) {
    throw new Error(
      `Failed to reset current geo metrics: ${deleteError.message}`,
    );
  }

  if (rows.length === 0) return;

  const { error: insertError } = await supabaseClient
    .from("ad_platform_geo_metrics_current")
    .insert(rows);

  if (insertError) {
    throw new Error(`Failed to insert current geo metrics: ${insertError.message}`);
  }
}

function buildGeoCurrentRows(
  publication: PublicationRecord,
  metrics: NormalizedMetrics,
  mergedMetadata: Record<string, unknown>,
): GeoCurrentMetricRow[] {
  const breakdownRows = extractPerformanceBreakdownRows(
    metrics.raw ?? null,
    mergedMetadata,
  );

  if (breakdownRows.length > 0) {
    return breakdownRows.map((row) => ({
      publication_id: publication.id,
      ad_id: publication.ad_id,
      platform: publication.platform,
      location_type: row.locationType,
      location_label: row.locationLabel,
      impressions: row.impressions,
      clicks: row.clicks,
      spend: row.spend,
      reach: row.reach,
      ctr: row.impressions > 0 ? (row.clicks / row.impressions) * 100 : 0,
      locations: [row.locationLabel],
      is_estimated: false,
      metadata: { source: "performance_breakdown" },
      fetched_at: metrics.fetchedAt,
    }));
  }

  const targetingContext = deriveTargetingContext(mergedMetadata);
  const fallbackLocations = new Set<string>();
  if (Array.isArray(metrics.raw?.locations)) {
    metrics.raw?.locations.forEach((location) => {
      const formatted = formatLocationEntry(location);
      if (formatted && isLikelyGeoLocationLabel(formatted)) {
        fallbackLocations.add(formatted);
      }
    });
  }
  (targetingContext?.locations ?? []).forEach((location) => {
    if (isLikelyGeoLocationLabel(location)) {
      fallbackLocations.add(location);
    }
  });

  if (
    fallbackLocations.size === 0 &&
    targetingContext?.region &&
    isLikelyGeoLocationLabel(targetingContext.region)
  ) {
    fallbackLocations.add(targetingContext.region);
  }

  if (fallbackLocations.size === 0) {
    fallbackLocations.add("All locations");
  }

  const labels = Array.from(fallbackLocations);
  const divisor = Math.max(labels.length, 1);
  const splitImpressions = (metrics.impressions ?? 0) / divisor;
  const splitClicks = (metrics.clicks ?? 0) / divisor;
  const splitSpend = (metrics.spend ?? 0) / divisor;
  const splitReach = (metrics.reach ?? 0) / divisor;

  return labels.map((label) => ({
    publication_id: publication.id,
    ad_id: publication.ad_id,
    platform: publication.platform,
    location_type: inferLocationType(label, targetingContext?.region ?? null),
    location_label: label,
    impressions: splitImpressions,
    clicks: splitClicks,
    spend: splitSpend,
    reach: splitReach,
    ctr: splitImpressions > 0 ? (splitClicks / splitImpressions) * 100 : 0,
    locations: [label],
    is_estimated: true,
    metadata: { source: "targeting_fallback" },
    fetched_at: metrics.fetchedAt,
  }));
}

function inferLocationType(label: string, region: string | null): GeoLocationType {
  const trimmed = label.trim();
  if (region && trimmed.toLowerCase() === region.trim().toLowerCase()) {
    return "region";
  }
  if (trimmed.includes(",")) {
    return "city";
  }
  return "country";
}

function extractPerformanceBreakdownRows(
  raw: NormalizedMetrics["raw"],
  metadata: Record<string, unknown>,
): Array<{
  locationType: GeoLocationType;
  locationLabel: string;
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
}> {
  const candidate = Array.isArray((raw as { breakdown?: unknown })?.breakdown)
    ? ((raw as { breakdown?: unknown[] }).breakdown ?? [])
    : Array.isArray(
      (raw as { performance?: { breakdown?: unknown } })?.performance?.breakdown,
    )
    ? (((raw as { performance?: { breakdown?: unknown[] } }).performance?.breakdown ??
      []) as unknown[])
    : Array.isArray(
      (metadata.performance as { breakdown?: unknown } | undefined)?.breakdown,
    )
    ? ((((metadata.performance as { breakdown?: unknown[] }).breakdown ?? []) as unknown[]))
    : [];

  return candidate
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const record = entry as Record<string, unknown>;
      const city = typeof record.city === "string" && record.city.trim().length > 0
        ? record.city.trim()
        : null;
      const region = typeof record.region === "string" && record.region.trim().length > 0
        ? record.region.trim()
        : null;
      const country = typeof record.country === "string" && record.country.trim().length > 0
        ? record.country.trim()
        : null;
      const locationLabel = city ?? region ?? country;
      const locationType: GeoLocationType | null = city
        ? "city"
        : region
        ? "region"
        : country
        ? "country"
        : null;
      if (!locationLabel || !locationType || !isLikelyGeoLocationLabel(locationLabel)) return null;
      return {
        locationType,
        locationLabel,
        impressions: parseNumber(record.impressions) ?? 0,
        clicks: parseNumber(record.clicks) ?? 0,
        spend: parseNumber(record.spend) ?? 0,
        reach: parseNumber(record.reach) ?? 0,
      };
    })
    .filter((entry): entry is {
      locationType: GeoLocationType;
      locationLabel: string;
      impressions: number;
      clicks: number;
      spend: number;
      reach: number;
    } => Boolean(entry));
}

function handleFunctionError(
  platform: SupportedPlatform,
  response: InvokeResult | null | undefined,
  error: { message?: string } | null,
) {
  if (error) {
    throw new Error(
      error.message ?? `Failed to invoke ${platform} integration`,
    );
  }
  if (!response?.success) {
    throw new Error(
      response?.error ?? `Integration ${platform} returned unsuccessful result`,
    );
  }
}

function normalizeGoogleMetrics(
  raw: Record<string, unknown> | undefined,
  fetchedAt: string,
): NormalizedMetrics {
  return {
    impressions: parseNumber(raw?.impressions),
    clicks: parseNumber(raw?.clicks),
    spend: parseNumber(raw?.cost),
    conversions: parseNumber(raw?.conversions),
    ctr: parseNumber(raw?.ctr),
    cpc: parseNumber(raw?.cpc),
    dateStart: extractString(raw?.dateRange?.startDate),
    dateStop: extractString(raw?.dateRange?.endDate),
    fetchedAt,
    raw: raw ?? null,
  };
}

function normalizeMetaMetrics(
  raw: Record<string, unknown> | undefined,
  fetchedAt: string,
): NormalizedMetrics {
  const totals = raw && typeof raw === "object" && "totals" in raw &&
      typeof (raw as { totals?: unknown }).totals === "object"
    ? ((raw as { totals?: Record<string, unknown> }).totals ?? null)
    : raw ?? null;
  const totalsRecord =
    (totals && typeof totals === "object" ? totals : {}) as Record<
      string,
      unknown
    >;
  const targeting = raw && typeof raw === "object" && "targeting" in raw &&
      typeof (raw as { targeting?: unknown }).targeting === "object"
    ? ((raw as { targeting?: Record<string, unknown> }).targeting ?? null)
    : null;
  const region = raw && typeof raw === "object" &&
      typeof (raw as { region?: string }).region === "string"
    ? (raw as { region?: string }).region ?? null
    : null;
  const locations = raw && typeof raw === "object" &&
      Array.isArray((raw as { locations?: unknown[] }).locations)
    ? ((raw as { locations?: string[] }).locations ?? null)
    : null;

  return {
    impressions: parseNumber(totalsRecord?.impressions),
    clicks: parseNumber(totalsRecord?.clicks),
    spend: parseNumber(totalsRecord?.spend),
    reach: parseNumber(totalsRecord?.reach),
    ctr: parseNumber(totalsRecord?.ctr),
    cpc: parseNumber(totalsRecord?.cpc),
    revenue: parseNumber(totalsRecord?.revenue),
    dateStart: extractString(totalsRecord?.date_start),
    dateStop: extractString(totalsRecord?.date_stop),
    fetchedAt,
    raw: raw
      ? {
        ...raw,
        totals: totalsRecord,
        targeting: targeting ?? null,
        region: region ?? null,
        locations: locations ?? null,
      }
      : null,
  };
}

function normalizeTikTokMetrics(
  raw: Record<string, unknown> | undefined,
  fetchedAt: string,
): NormalizedMetrics {
  const targeting = raw && typeof raw === "object" && "targeting" in raw &&
      typeof (raw as { targeting?: unknown }).targeting === "object"
    ? ((raw as { targeting?: Record<string, unknown> }).targeting ?? null)
    : null;
  const region = raw && typeof raw === "object" &&
      typeof (raw as { region?: string }).region === "string"
    ? (raw as { region?: string }).region ?? null
    : null;

  return {
    impressions: parseNumber(raw?.impressions),
    clicks: parseNumber(raw?.clicks),
    spend: parseNumber(raw?.spend),
    conversions: parseNumber(raw?.conversions),
    ctr: parseNumber(raw?.ctr),
    cpc: parseNumber(raw?.cpc),
    viewRate: parseNumber(raw?.video_view_rate),
    dateStart: extractString(raw?.date_start),
    dateStop: extractString(raw?.date_stop),
    fetchedAt,
    raw: raw
      ? {
        ...raw,
        targeting: targeting ?? null,
        region: region ?? null,
      }
      : null,
  };
}

function normalizeYouTubeMetrics(
  raw: Record<string, unknown> | undefined,
  fetchedAt: string,
): NormalizedMetrics {
  const targeting = raw && typeof raw === "object" && "targeting" in raw &&
      typeof (raw as { targeting?: unknown }).targeting === "object"
    ? ((raw as { targeting?: Record<string, unknown> }).targeting ?? null)
    : null;
  return {
    impressions: parseNumber(raw?.impressions),
    clicks: parseNumber(raw?.clicks),
    spend: parseNumber(raw?.spend),
    conversions: parseNumber(raw?.conversions),
    ctr: parseNumber(raw?.ctr),
    cpc: parseNumber(raw?.cpc ?? raw?.average_cpc),
    videoViews: parseNumber(raw?.video_views),
    viewRate: parseNumber(raw?.view_rate),
    dateStart: extractString(raw?.date_start),
    dateStop: extractString(raw?.date_stop),
    fetchedAt,
    raw: raw
      ? {
        ...raw,
        targeting: targeting ?? null,
      }
      : null,
  };
}

function parseNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.replace(/[^0-9.+-]/g, "");
    if (normalized.length === 0) return undefined;
    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function extractString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function valueOrNull(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function metadataAsRecord(
  metadata: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    return metadata;
  }
  return null;
}

function extractPublicationConnectionId(
  metadata: Record<string, unknown> | null,
): string | undefined {
  if (!metadata) return undefined;

  const direct = extractString(
    metadata.selected_connection_id ?? metadata.selectedConnectionId,
  );
  if (direct) return direct;

  const preflightSnapshot = metadata.preflight_snapshot;
  if (
    preflightSnapshot &&
    typeof preflightSnapshot === "object" &&
    !Array.isArray(preflightSnapshot)
  ) {
    return extractString(
      (preflightSnapshot as Record<string, unknown>).selected_connection_id ??
        (preflightSnapshot as Record<string, unknown>).selectedConnectionId,
    );
  }

  return undefined;
}

function extractPublicationBillingMode(
  metadata: Record<string, unknown> | null,
): AdsPublishingBillingMode {
  if (!metadata) return "connected_account";
  const billingMode = extractString(
    metadata.billing_mode ?? metadata.billingMode,
  );
  return billingMode === "platform_wallet"
    ? "platform_wallet"
    : "connected_account";
}

function applyPublicationTargeting(
  metadata: Record<string, unknown> | null,
  metrics: NormalizedMetrics,
): NormalizedMetrics {
  const targetingContext = metadata ? deriveTargetingContext(metadata) : null;
  if (!targetingContext) {
    return metrics;
  }

  const nextRaw: NormalizedMetrics["raw"] = { ...(metrics.raw ?? {}) };
  let mutated = false;

  if (!nextRaw?.targeting && targetingContext.targeting) {
    nextRaw.targeting = targetingContext.targeting;
    mutated = true;
  }
  if (!nextRaw?.region && targetingContext.region) {
    nextRaw.region = targetingContext.region;
    mutated = true;
  }
  const hasLocations = Array.isArray(nextRaw?.locations) &&
    nextRaw.locations.length > 0;
  if (!hasLocations && targetingContext.locations.length > 0) {
    nextRaw.locations = targetingContext.locations;
    mutated = true;
  }

  if (!mutated) {
    return metrics;
  }

  return {
    ...metrics,
    raw: nextRaw,
  };
}

function deriveTargetingContext(metadata: Record<string, unknown>) {
  const targetingValue = metadata.targeting;
  if (!targetingValue || typeof targetingValue !== "object") {
    return null;
  }
  const targeting = targetingValue as Record<string, unknown>;
  const applied = targeting.applied && typeof targeting.applied === "object"
    ? (targeting.applied as Record<string, unknown>)
    : null;
  const requested =
    targeting.requested && typeof targeting.requested === "object"
      ? (targeting.requested as Record<string, unknown>)
      : null;

  const region =
    typeof applied?.region === "string" && applied.region.trim().length > 0
      ? applied.region
      : typeof requested?.region === "string" &&
          requested.region.trim().length > 0
      ? requested.region
      : null;

  const locations = new Set<string>();
  const addLocationsFromValue = (value: unknown) => {
    collectLocationStrings(value).forEach((location) =>
      locations.add(location)
    );
  };

  addLocationsFromValue(applied?.locations);
  addLocationsFromValue(applied?.cities);
  addLocationsFromValue(applied?.regions);
  addLocationsFromValue(applied?.geo_locations);
  addLocationsFromValue(requested?.locations);
  addLocationsFromValue(requested?.cities);
  addLocationsFromValue(requested?.regions);
  addLocationsFromValue(requested?.geo_locations);

  return {
    targeting,
    region,
    locations: Array.from(locations),
  };
}

function collectLocationStrings(value: unknown): string[] {
  if (!value) return [];
  const results: string[] = [];

  const pushEntry = (entry: unknown) => {
    if (!entry) return;
    if (Array.isArray(entry)) {
      entry.forEach(pushEntry);
      return;
    }
    if (typeof entry === "object") {
      const record = entry as Record<string, unknown>;
      const formatted = formatLocationEntry(record);
      if (formatted) {
        results.push(formatted);
      }
      if ("cities" in record) pushEntry(record.cities);
      if ("regions" in record) pushEntry(record.regions);
      return;
    }
    const formatted = formatLocationEntry(entry);
    if (formatted) {
      results.push(formatted);
    }
  };

  pushEntry(value);
  return results;
}

function formatLocationEntry(entry: unknown): string | null {
  if (typeof entry === "string") {
    const trimmed = entry.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (!entry || typeof entry !== "object") {
    return null;
  }
  const record = entry as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name : undefined;
  const city = typeof record.city === "string"
    ? record.city
    : typeof record.city_name === "string"
    ? record.city_name
    : undefined;
  const region = typeof record.region === "string"
    ? record.region
    : typeof record.region_name === "string"
    ? record.region_name
    : undefined;
  const country = typeof record.country === "string"
    ? record.country
    : typeof record.country_code === "string"
    ? record.country_code
    : undefined;
  const parts = [name ?? city, region, country].filter(
    (part): part is string =>
      typeof part === "string" && part.trim().length > 0,
  );
  if (parts.length > 0) {
    const label = parts.join(", ");
    return isLikelyGeoLocationLabel(label) ? label : null;
  }

  if (typeof record.key === "string" && isLikelyGeoLocationLabel(record.key)) {
    return record.key.trim();
  }
  return null;
}

function jsonResponse(
  payload: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
  });
}
