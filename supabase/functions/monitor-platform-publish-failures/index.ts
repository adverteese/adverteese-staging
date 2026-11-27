import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { analyzeInternalInvocation } from "../_shared/internal-call.ts";
import {
  classifyProviderError,
  type ProviderErrorClass,
} from "../_shared/publish-error-taxonomy.ts";
import { isPublishingPlatform } from "../_shared/social-connections.ts";

type MonitorRequest = {
  lookbackHours?: number;
  baselineHours?: number;
  thresholdDefault?: number;
  spikeFactor?: number;
  thresholdOverrides?: Record<string, number>;
  dryRun?: boolean;
};

type PublicationRow = {
  id: string;
  ad_id: string;
  platform: string;
  status: string;
  error_message: string | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
  created_at: string | null;
};

type FailureBucket = {
  platform: string;
  errorClass: ProviderErrorClass;
  count: number;
  samplePublicationIds: string[];
  sampleErrorMessages: string[];
};

const CRON_AUTH_HEADER = "x-cron-key";
const CRON_QUERY_PARAM = "cron_secret";

const jsonResponse = (
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const readHeader = (headers: Headers, name: string): string | null => {
  const target = name.toLowerCase();
  for (const [key, value] of headers.entries()) {
    if (key.toLowerCase() === target) return value;
  }
  return null;
};

const parsePositiveInt = (
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number => {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
    ? Number(value)
    : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
};

const parsePositiveFloat = (
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number => {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
    ? Number(value)
    : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};

const parseThresholdOverrides = (
  value: unknown,
): Record<string, number> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const parsed: Record<string, number> = {};
  for (const [key, raw] of Object.entries(record)) {
    const threshold = parsePositiveInt(raw, 0, 1, 10_000);
    if (threshold > 0) parsed[key] = threshold;
  }
  return parsed;
};

const loadThresholdOverridesFromEnv = (): Record<string, number> => {
  const raw = (Deno.env.get("PLATFORM_PUBLISH_FAILURE_ALERT_THRESHOLD_OVERRIDES_JSON") ?? "")
    .trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parseThresholdOverrides(parsed);
  } catch {
    logger.warn("monitor-platform-publish-failures invalid overrides JSON");
    return {};
  }
};

const asMetadataRecord = (
  metadata: unknown,
): Record<string, unknown> | null => {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  return metadata as Record<string, unknown>;
};

const resolveErrorClass = (row: PublicationRow): ProviderErrorClass => {
  const metadata = asMetadataRecord(row.metadata);
  const metadataClass = metadata?.error_class;
  if (typeof metadataClass === "string" && metadataClass.trim().length > 0) {
    return metadataClass as ProviderErrorClass;
  }
  const classification = classifyProviderError(
    row.platform,
    row.error_message,
    metadata ?? undefined,
  );
  return classification.errorClass;
};

const buildFailureBuckets = (rows: PublicationRow[]): Map<string, FailureBucket> => {
  const buckets = new Map<string, FailureBucket>();
  for (const row of rows) {
    if (!isPublishingPlatform(row.platform)) continue;
    const errorClass = resolveErrorClass(row);
    const key = `${row.platform}:${errorClass}`;
    const current = buckets.get(key);
    if (current) {
      current.count += 1;
      if (current.samplePublicationIds.length < 20) {
        current.samplePublicationIds.push(row.id);
      }
      if (row.error_message && current.sampleErrorMessages.length < 5) {
        current.sampleErrorMessages.push(row.error_message);
      }
      continue;
    }
    buckets.set(key, {
      platform: row.platform,
      errorClass,
      count: 1,
      samplePublicationIds: [row.id],
      sampleErrorMessages: row.error_message ? [row.error_message] : [],
    });
  }
  return buckets;
};

const resolveThreshold = (
  platform: string,
  errorClass: ProviderErrorClass,
  defaultThreshold: number,
  overrides: Record<string, number>,
): number => {
  const platformSpecific = overrides[`${platform}:${errorClass}`];
  if (typeof platformSpecific === "number" && platformSpecific > 0) {
    return platformSpecific;
  }
  const classSpecific = overrides[errorClass];
  if (typeof classSpecific === "number" && classSpecific > 0) {
    return classSpecific;
  }
  return defaultThreshold;
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" }, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse(500, { error: "Service misconfigured" }, corsHeaders);
  }

  let body: MonitorRequest = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const authHeader = req.headers.get("Authorization") ??
    req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  const invocation = analyzeInternalInvocation({
    headers: req.headers,
    token,
    serviceRoleKey,
  });

  const cronSecret = Deno.env.get("PLATFORM_PUBLISH_FAILURE_ALERTS_CRON_SECRET") ??
    "";
  const cronHeaderValue = readHeader(req.headers, CRON_AUTH_HEADER);
  const cronQueryValue = new URL(req.url).searchParams.get(CRON_QUERY_PARAM);
  const isCronAuthorized = Boolean(cronSecret) &&
    (cronHeaderValue === cronSecret || cronQueryValue === cronSecret);
  const isTrustedInternal = invocation.isTrustedInternal;

  if (!isTrustedInternal && !isCronAuthorized) {
    if (!authHeader) {
      return jsonResponse(401, { error: "Unauthorized" }, corsHeaders);
    }
    const supabaseUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userRes, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !userRes?.user) {
      return jsonResponse(401, { error: "Unauthorized" }, corsHeaders);
    }
    const { data: roleData, error: roleErr } = await supabaseUser.rpc(
      "get_current_user_role",
    );
    if (roleErr) {
      logger.error("monitor-platform-publish-failures role check failed", roleErr);
      return jsonResponse(403, { error: "Role check failed" }, corsHeaders);
    }
    const role = typeof roleData === "string" ? roleData : null;
    if (role !== "admin" && role !== "sub_admin") {
      return jsonResponse(403, { error: "Forbidden" }, corsHeaders);
    }
  }

  const defaultLookback = parsePositiveInt(
    Deno.env.get("PLATFORM_PUBLISH_FAILURE_ALERT_WINDOW_HOURS"),
    6,
    1,
    168,
  );
  const lookbackHours = parsePositiveInt(body.lookbackHours, defaultLookback, 1, 168);
  const baselineHours = parsePositiveInt(
    body.baselineHours,
    lookbackHours,
    1,
    720,
  );
  const thresholdDefault = parsePositiveInt(
    body.thresholdDefault ??
      Deno.env.get("PLATFORM_PUBLISH_FAILURE_ALERT_THRESHOLD_DEFAULT"),
    5,
    1,
    10_000,
  );
  const spikeFactor = parsePositiveFloat(
    body.spikeFactor ??
      Deno.env.get("PLATFORM_PUBLISH_FAILURE_ALERT_SPIKE_FACTOR"),
    2,
    1,
    100,
  );
  const thresholdOverrides = {
    ...loadThresholdOverridesFromEnv(),
    ...parseThresholdOverrides(body.thresholdOverrides),
  };
  const dryRun = body.dryRun === true;

  const now = new Date();
  const currentWindowEndIso = now.toISOString();
  const currentWindowStartIso = new Date(
    now.getTime() - lookbackHours * 60 * 60 * 1000,
  ).toISOString();
  const baselineWindowStartIso = new Date(
    now.getTime() - (lookbackHours + baselineHours) * 60 * 60 * 1000,
  ).toISOString();

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const { data: currentRowsRaw, error: currentError } = await supabaseAdmin
    .from("ad_platform_publications")
    .select("id, ad_id, platform, status, error_message, metadata, updated_at, created_at")
    .eq("status", "failed")
    .gte("updated_at", currentWindowStartIso)
    .lt("updated_at", currentWindowEndIso);

  if (currentError) {
    logger.error("monitor-platform-publish-failures current window query failed", currentError);
    return jsonResponse(500, { error: "Failed to load current failure window" }, corsHeaders);
  }

  const { data: baselineRowsRaw, error: baselineError } = await supabaseAdmin
    .from("ad_platform_publications")
    .select("id, ad_id, platform, status, error_message, metadata, updated_at, created_at")
    .eq("status", "failed")
    .gte("updated_at", baselineWindowStartIso)
    .lt("updated_at", currentWindowStartIso);

  if (baselineError) {
    logger.error(
      "monitor-platform-publish-failures baseline window query failed",
      baselineError,
    );
    return jsonResponse(500, { error: "Failed to load baseline failure window" }, corsHeaders);
  }

  const currentRows = (currentRowsRaw ?? []) as PublicationRow[];
  const baselineRows = (baselineRowsRaw ?? []) as PublicationRow[];
  const currentBuckets = buildFailureBuckets(currentRows);
  const baselineBuckets = buildFailureBuckets(baselineRows);

  const triggeredGroups = Array.from(currentBuckets.values())
    .map((bucket) => {
      const baselineKey = `${bucket.platform}:${bucket.errorClass}`;
      const baselineCount = baselineBuckets.get(baselineKey)?.count ?? 0;
      const threshold = resolveThreshold(
        bucket.platform,
        bucket.errorClass,
        thresholdDefault,
        thresholdOverrides,
      );
      const exceedsThreshold = bucket.count >= threshold;
      const exceedsSpike = baselineCount <= 0
        ? exceedsThreshold
        : bucket.count >= Math.ceil(baselineCount * spikeFactor);
      return {
        ...bucket,
        baselineCount,
        threshold,
        triggered: exceedsThreshold && exceedsSpike,
      };
    })
    .filter((bucket) => bucket.triggered)
    .sort((a, b) => b.count - a.count);

  let alertsWritten = 0;
  if (!dryRun && triggeredGroups.length > 0) {
    const upsertRows = triggeredGroups.map((group) => ({
      platform: group.platform,
      error_class: group.errorClass,
      window_start: currentWindowStartIso,
      window_end: currentWindowEndIso,
      failure_count: group.count,
      previous_failure_count: group.baselineCount,
      threshold: group.threshold,
      spike_factor: spikeFactor,
      status: "open",
      metadata: {
        lookback_hours: lookbackHours,
        baseline_hours: baselineHours,
        sample_publication_ids: group.samplePublicationIds,
        sample_error_messages: group.sampleErrorMessages,
      },
    }));

    const { error: alertUpsertError } = await supabaseAdmin
      .from("platform_publish_failure_alerts")
      .upsert(upsertRows, {
        onConflict: "platform,error_class,window_start,window_end",
      });
    if (alertUpsertError) {
      logger.error(
        "monitor-platform-publish-failures failed writing alerts",
        alertUpsertError,
      );
      return jsonResponse(500, { error: "Failed to persist alert rows" }, corsHeaders);
    }
    alertsWritten = upsertRows.length;
  }

  return jsonResponse(
    200,
    {
      success: true,
      dryRun,
      window: {
        currentStart: currentWindowStartIso,
        currentEnd: currentWindowEndIso,
        baselineStart: baselineWindowStartIso,
      },
      thresholds: {
        defaultThreshold: thresholdDefault,
        spikeFactor,
        overrides: thresholdOverrides,
      },
      totals: {
        currentFailureRows: currentRows.length,
        baselineFailureRows: baselineRows.length,
        triggeredGroups: triggeredGroups.length,
      },
      triggeredGroups,
      alertsWritten,
    },
    corsHeaders,
  );
});
