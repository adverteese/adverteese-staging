import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  isPublishingPlatform,
  type PublishingPlatform,
} from "../_shared/social-connections.ts";
import { ISO_COUNTRY_CODE_MAP } from "../_shared/countryCodes.ts";
import {
  TIKTOK_COUNTRY_LOCATION_ID_BY_ISO2,
} from "../_shared/tiktok-country-location-ids.ts";
import { asPublicationErrorMetadata } from "../_shared/publish-error-taxonomy.ts";
import {
  resolvePublishingBillingMode,
  type AdsPublishingBillingMode,
} from "../_shared/publishing-billing-mode.ts";

type PlatformSettings = {
  budget?: number | string;
  placement?: string;
  minAge?: number | string;
  maxAge?: number | string;
  locations?: string;
  keywords?: string;
  interests?: string;
  frequencyCap?: number | string;
  frequencySchedule?: number | string;
  startDate?: string;
  endDate?: string;
};

type PreflightRequestContext = "ads_create" | "ads_edit" | "ads_manage_retry";

type PlatformConnectionRow = {
  id: string;
  platform: PublishingPlatform;
  status: string;
  is_default: boolean;
  billing_status: "verified" | "unverified" | "unknown" | "error" | null;
  account_id: string | null;
  account_name: string | null;
  access_token: string | null;
  refresh_token: string | null;
};

type PlatformConfigurationRow = {
  platform: PublishingPlatform;
  enabled: boolean;
  access_token: string | null;
  refresh_token: string | null;
  api_key: string | null;
  api_secret: string | null;
  developer_token: string | null;
  client_id: string | null;
  client_secret: string | null;
};

type BlockingIssue = {
  platform: PublishingPlatform;
  errorClass:
    | "config_missing"
    | "auth_missing_scope"
    | "token_invalid_or_expired"
    | "billing_not_ready"
    | "permission_denied"
    | "targeting_invalid"
    | "creative_invalid"
    | "provider_transient"
    | "provider_permanent";
  errorCode: string;
  message: string;
  field?: string;
  details?: Record<string, unknown>;
};

type PreflightCheck = {
  platform: PublishingPlatform;
  passed: boolean;
  selectedConnectionId: string | null;
  billingMode: AdsPublishingBillingMode;
  estimatedCharge: number;
  campaignDays: number;
  issues: BlockingIssue[];
};

type PreflightBillingSummary = {
  mode: AdsPublishingBillingMode;
  currency: "USD";
  estimatedTotalCharge: number;
  estimatedChargeByPlatform: Partial<Record<PublishingPlatform, number>>;
  campaignDaysByPlatform: Partial<Record<PublishingPlatform, number>>;
  availableWalletBalance?: number;
  walletSufficient?: boolean;
};

type PreflightResponse = {
  success: boolean;
  checks: PreflightCheck[];
  blockingIssues: BlockingIssue[];
  billing?: PreflightBillingSummary;
  persistedIssuesCount?: number;
};

type PublicationRow = {
  id: string;
  platform: PublishingPlatform;
  status: string;
  metadata: Record<string, unknown> | null;
  error_message: string | null;
};

const parseBudgetValue = (
  value: number | string | null | undefined,
): number | null => {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.round(value * 100) / 100;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return Math.round(parsed * 100) / 100;
  }
  return null;
};

const parseOptionalNumber = (
  value: number | string | undefined,
): number | undefined => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

const roundCurrency = (value: number): number =>
  Math.round(value * 100) / 100;

const resolveCampaignDays = (
  platformConfig: PlatformSettings,
  fallbackDurationDays: number | null | undefined,
): number => {
  const startRaw = typeof platformConfig.startDate === "string"
    ? platformConfig.startDate.trim()
    : "";
  const endRaw = typeof platformConfig.endDate === "string"
    ? platformConfig.endDate.trim()
    : "";

  if (startRaw && endRaw) {
    const start = new Date(startRaw);
    const end = new Date(endRaw);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      const diffMs = end.getTime() - start.getTime();
      if (diffMs >= 0) {
        return Math.max(1, Math.floor(diffMs / 86_400_000) + 1);
      }
    }
  }

  if (
    typeof fallbackDurationDays === "number" &&
    Number.isFinite(fallbackDurationDays) &&
    fallbackDurationDays > 0
  ) {
    return Math.max(1, Math.floor(fallbackDurationDays));
  }
  return 1;
};

const estimatePlatformCharge = (
  dailyBudget: number,
  campaignDays: number,
): number => roundCurrency(dailyBudget * Math.max(1, campaignDays));

const normalizeNonEmpty = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const firstNonEmpty = (...values: unknown[]): string | null => {
  for (const value of values) {
    const normalized = normalizeNonEmpty(value);
    if (normalized) return normalized;
  }
  return null;
};

const splitList = (value: string | undefined): string[] => {
  if (!value) return [];
  return value
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
};

const normalizeGoogleCustomerId = (value: string | null | undefined): string => {
  if (!value) return "";
  const digitsOnly = value.replace(/[^\d]/g, "");
  return digitsOnly.length === 10 ? digitsOnly : "";
};

const mapGoogleAccessibleCustomerIds = (payload: unknown): string[] => {
  if (!payload || typeof payload !== "object") return [];
  const resourceNames = (payload as { resourceNames?: unknown }).resourceNames;
  if (!Array.isArray(resourceNames)) return [];
  return resourceNames
    .map((item) => {
      if (typeof item !== "string") return null;
      const match = /^customers\/(\d{10})$/u.exec(item.trim());
      return match?.[1] ?? null;
    })
    .filter((item): item is string => Boolean(item));
};

type OAuthClientCredentials = {
  clientId: string;
  clientSecret: string;
};

type GoogleTokenRefreshResponse = {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
};

type GoogleAccessibleCustomersCheckResult =
  | {
    ok: true;
    requestId: string | null;
    accessibleIds: string[];
  }
  | {
    ok: false;
    requestId: string | null;
    status: number;
    errorText: string;
  };

const refreshGoogleFamilyAccessToken = async (
  refreshToken: string,
  credentials: OAuthClientCredentials,
): Promise<{ accessToken: string; expiresAt: string | null }> => {
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
    }).toString(),
  });

  const tokenResponseText = await tokenResponse.text();
  let tokenJson: GoogleTokenRefreshResponse;
  try {
    tokenJson = JSON.parse(tokenResponseText) as GoogleTokenRefreshResponse;
  } catch {
    throw new Error(
      `Google OAuth refresh returned non-JSON response: ${tokenResponseText.slice(0, 200)}`,
    );
  }

  if (!tokenResponse.ok || !tokenJson.access_token) {
    const providerMessage = [
      tokenJson.error,
      tokenJson.error_description,
    ].filter(Boolean).join(": ");
    throw new Error(
      providerMessage ||
        `Google OAuth refresh failed (${tokenResponse.status})`,
    );
  }

  const expiresAt = typeof tokenJson.expires_in === "number" &&
      Number.isFinite(tokenJson.expires_in)
    ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString()
    : null;

  return {
    accessToken: tokenJson.access_token,
    expiresAt,
  };
};

const checkGoogleAccessibleCustomers = async (
  params: {
    accessToken: string;
    developerToken: string;
    loginCustomerId: string;
  },
): Promise<GoogleAccessibleCustomersCheckResult> => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${params.accessToken}`,
    "developer-token": params.developerToken,
  };
  if (params.loginCustomerId) {
    headers["login-customer-id"] = params.loginCustomerId;
  }

  const response = await fetch(
    "https://googleads.googleapis.com/v23/customers:listAccessibleCustomers",
    {
      method: "GET",
      headers,
    },
  );
  const requestId = response.headers.get("request-id");

  if (!response.ok) {
    const errorText = await response.text();
    return {
      ok: false,
      requestId,
      status: response.status,
      errorText,
    };
  }

  const payloadJson = await response.json().catch(() => ({}));
  return {
    ok: true,
    requestId,
    accessibleIds: mapGoogleAccessibleCustomerIds(payloadJson),
  };
};

const ALLOWED_TIKTOK_PLACEMENTS = new Set(["in_feed", "topview", "stories"]);
const COUNTRY_CODE_LOOKUP = ISO_COUNTRY_CODE_MAP as Record<string, string>;

const validateTikTokPlacementConfig = (
  placementValue: string | undefined,
): string[] => {
  const values = splitList(placementValue).map((value) =>
    value.trim().toLowerCase()
  ).filter((value) => value.length > 0);
  return values.filter((value) => !ALLOWED_TIKTOK_PLACEMENTS.has(value));
};

const resolveTikTokLocationId = (location: string): string | undefined => {
  const upper = location.trim().toUpperCase();
  if (!upper) return undefined;
  if (/^\d+$/u.test(upper)) {
    return upper;
  }
  if (COUNTRY_CODE_LOOKUP[upper]) {
    const iso2 = COUNTRY_CODE_LOOKUP[upper];
    return TIKTOK_COUNTRY_LOCATION_ID_BY_ISO2[iso2];
  }
  const compact = upper.replace(/[^A-Z0-9]/g, "");
  if (compact && COUNTRY_CODE_LOOKUP[compact]) {
    const iso2 = COUNTRY_CODE_LOOKUP[compact];
    return TIKTOK_COUNTRY_LOCATION_ID_BY_ISO2[iso2];
  }
  return undefined;
};

const normalizeTikTokLocationIds = (locations: string | undefined): string[] => {
  const normalized = new Set<string>();
  splitList(locations).forEach((raw) => {
    const locationId = resolveTikTokLocationId(raw);
    if (locationId) normalized.add(locationId);
  });
  return Array.from(normalized);
};

const mapPlatformConfigurationRows = (
  rows: Array<Record<string, unknown>>,
): Partial<Record<PublishingPlatform, PlatformConfigurationRow>> => {
  const byPlatform: Partial<Record<PublishingPlatform, PlatformConfigurationRow>> =
    {};
  for (const row of rows) {
    const platform = typeof row.platform === "string" ? row.platform : "";
    if (!isPublishingPlatform(platform)) continue;
    byPlatform[platform] = {
      platform,
      enabled: row.enabled === true,
      access_token: normalizeNonEmpty(row.access_token),
      refresh_token: normalizeNonEmpty(row.refresh_token),
      api_key: normalizeNonEmpty(row.api_key),
      api_secret: normalizeNonEmpty(row.api_secret),
      developer_token: normalizeNonEmpty(row.developer_token),
      client_id: normalizeNonEmpty(row.client_id),
      client_secret: normalizeNonEmpty(row.client_secret),
    };
  }
  return byPlatform;
};

const checkPlatformManagedConfigReadiness = (
  platform: PublishingPlatform,
  byPlatform: Partial<Record<PublishingPlatform, PlatformConfigurationRow>>,
): { ready: boolean; missingFields: string[] } => {
  const requiredMissing = new Set<string>();

  const requireEnabled = (row: PlatformConfigurationRow | undefined) => {
    if (!row || row.enabled !== true) requiredMissing.add("platform_enabled");
  };

  const requireOAuth = (
    accessToken: string | null,
    refreshToken: string | null,
    clientId: string | null,
    clientSecret: string | null,
  ) => {
    if (!accessToken && !refreshToken) {
      requiredMissing.add("access_token_or_refresh_token");
      return;
    }
    if (!accessToken && refreshToken && (!clientId || !clientSecret)) {
      requiredMissing.add("client_id");
      requiredMissing.add("client_secret");
    }
  };

  if (platform === "facebook_ads" || platform === "instagram_ads") {
    const row = byPlatform[platform];
    requireEnabled(row);
    if (!row?.access_token) requiredMissing.add("access_token");
    if (!row?.api_key) requiredMissing.add("api_key");
    if (!row?.api_secret) requiredMissing.add("api_secret");
  } else if (platform === "google_ads") {
    const row = byPlatform.google_ads;
    requireEnabled(row);
    if (!row?.developer_token) requiredMissing.add("developer_token");
    if (!row?.api_key) requiredMissing.add("api_key");
    requireOAuth(
      row?.access_token ?? null,
      row?.refresh_token ?? null,
      row?.client_id ?? null,
      row?.client_secret ?? null,
    );
  } else if (platform === "youtube_ads") {
    const youtube = byPlatform.youtube_ads;
    const google = byPlatform.google_ads;
    if ((youtube?.enabled !== true) && (google?.enabled !== true)) {
      requiredMissing.add("platform_enabled");
    }
    const developerToken = firstNonEmpty(
      youtube?.developer_token,
      google?.developer_token,
    );
    const customerId = firstNonEmpty(youtube?.api_key, google?.api_key);
    const accessToken = firstNonEmpty(
      youtube?.access_token,
      google?.access_token,
    );
    const refreshToken = firstNonEmpty(
      youtube?.refresh_token,
      google?.refresh_token,
    );
    const clientId = firstNonEmpty(youtube?.client_id, google?.client_id);
    const clientSecret = firstNonEmpty(
      youtube?.client_secret,
      google?.client_secret,
    );

    if (!developerToken) requiredMissing.add("developer_token");
    if (!customerId) requiredMissing.add("api_key");
    requireOAuth(accessToken, refreshToken, clientId, clientSecret);
  } else if (platform === "tiktok_ads") {
    const row = byPlatform.tiktok_ads;
    requireEnabled(row);
    if (!row?.access_token && !row?.refresh_token) {
      requiredMissing.add("access_token_or_refresh_token");
    }
    if (!row?.api_key) requiredMissing.add("api_key");
  }

  return {
    ready: requiredMissing.size === 0,
    missingFields: Array.from(requiredMissing),
  };
};

const PROTECTED_PUBLICATION_STATUSES = new Set(["published", "paused"]);

const asRecord = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return { ...(value as Record<string, unknown>) };
};

const sanitizeRequestContext = (value: unknown): PreflightRequestContext => {
  if (
    value === "ads_create" || value === "ads_edit" ||
    value === "ads_manage_retry"
  ) {
    return value;
  }
  return "ads_create";
};

const remediationByIssue = (issue: BlockingIssue): string => {
  switch (issue.errorClass) {
    case "config_missing":
      return "Add or correct the missing configuration fields, then retry publishing.";
    case "auth_missing_scope":
      return "Reconnect this platform account with all required OAuth scopes.";
    case "token_invalid_or_expired":
      return "Reconnect this platform account to refresh credentials.";
    case "billing_not_ready":
      return "Verify billing/payment readiness for the selected default account.";
    case "permission_denied":
      return "Use a platform account with required advertiser/customer permissions.";
    case "targeting_invalid":
      return "Review targeting values (locations, placements, schedule) and retry.";
    case "creative_invalid":
      return "Fix creative asset requirements for this platform and retry.";
    case "provider_transient":
      return "Retry shortly; provider returned a transient error.";
    case "provider_permanent":
    default:
      return "Review provider error details and update configuration before retrying.";
  }
};

const persistPreflightChecks = async (
  supabaseAdmin: any,
  params: {
    adId: string;
    checks: PreflightCheck[];
    existingRows: PublicationRow[];
    platformConfigs: Record<string, PlatformSettings>;
    requestContext: PreflightRequestContext;
    billingSummary?: PreflightBillingSummary;
  },
): Promise<number> => {
  const nowIso = new Date().toISOString();
  const existingByPlatform = new Map<PublishingPlatform, PublicationRow>(
    params.existingRows.map((row) => [row.platform, row]),
  );
  let persisted = 0;

  for (const check of params.checks) {
    const existing = existingByPlatform.get(check.platform);
    const existingMetadata = asRecord(existing?.metadata);
    const firstIssue = check.issues[0];
    const platformConfigSnapshot = asRecord(params.platformConfigs[check.platform]);

    const preflightSnapshot = {
      checked_at: nowIso,
      platform: check.platform,
      passed: check.passed,
      selected_connection_id: check.selectedConnectionId,
      issue_count: check.issues.length,
      request_context: params.requestContext,
      billing_mode: check.billingMode,
      estimated_charge: check.estimatedCharge,
      campaign_days: check.campaignDays,
    };

    const baseMetadata: Record<string, unknown> = {
      ...existingMetadata,
      request_context: params.requestContext,
      selected_connection_id: check.selectedConnectionId,
      platform_config_snapshot: platformConfigSnapshot,
      preflight_snapshot: preflightSnapshot,
      billing_mode: check.billingMode,
      billing_estimated_charge: check.estimatedCharge,
      billing_campaign_days: check.campaignDays,
      ...(params.billingSummary
        ? {
          billing_summary: params.billingSummary,
        }
        : {}),
    };

    let nextStatus = existing?.status ?? "pending";
    let nextErrorMessage = existing?.error_message ?? null;
    let nextMetadata = baseMetadata;

    if (firstIssue) {
      const taxonomy = asPublicationErrorMetadata(
        check.platform,
        firstIssue.message,
        firstIssue.details,
      );
      const blockMetadata = {
        ...taxonomy,
        error_class: firstIssue.errorClass,
        error_code: firstIssue.errorCode,
        message: firstIssue.message,
        field: firstIssue.field ?? null,
        details: firstIssue.details ?? null,
        remediation: remediationByIssue(firstIssue),
        request_context: params.requestContext,
        checked_at: nowIso,
      };

      if (existing && PROTECTED_PUBLICATION_STATUSES.has(existing.status)) {
        nextStatus = existing.status;
        nextErrorMessage = existing.error_message ?? null;
        nextMetadata = {
          ...baseMetadata,
          last_preflight_block: blockMetadata,
        };
      } else {
        nextStatus = "failed";
        nextErrorMessage = firstIssue.message;
        nextMetadata = {
          ...baseMetadata,
          ...blockMetadata,
        };
      }
    } else if (!existing || !PROTECTED_PUBLICATION_STATUSES.has(existing.status)) {
      nextStatus = "pending";
      nextErrorMessage = null;
      nextMetadata = {
        ...baseMetadata,
        preflight_passed: true,
      };
    }

    const payload: Record<string, unknown> = {
      ad_id: params.adId,
      platform: check.platform,
      status: nextStatus,
      error_message: nextErrorMessage,
      metadata: nextMetadata,
      updated_at: nowIso,
    };

    const { error } = await (supabaseAdmin
      .from("ad_platform_publications") as any)
      .upsert(payload, { onConflict: "ad_id,platform" });
    if (error) {
      throw error;
    }

    persisted += 1;
  }

  return persisted;
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return new Response(JSON.stringify({ error: "Service misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  let payload: {
    adId?: string;
    userId?: string;
    platforms?: string[];
    platformConfigs?: Record<string, PlatformSettings>;
    platformConnectionIds?: Record<string, string>;
    persistBlockingIssues?: boolean;
    requestContext?: PreflightRequestContext;
  } = {};
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  const isServiceRoleRequest = token === serviceRoleKey;

  let requesterUserId: string | null = null;
  if (isServiceRoleRequest) {
    requesterUserId = payload.userId?.trim() || null;
  } else {
    const supabaseUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const {
      data: userData,
      error: userError,
    } = await supabaseUser.auth.getUser();
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    requesterUserId = userData.user.id;
  }

  if (!payload.adId || typeof payload.adId !== "string") {
    return new Response(JSON.stringify({ error: "adId is required" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const normalizedPlatforms = Array.from(
    new Set((payload.platforms ?? []).filter((platform): platform is PublishingPlatform =>
      isPublishingPlatform(platform)
    )),
  );
  if (!normalizedPlatforms.length) {
    return new Response(
      JSON.stringify({ error: "No supported platforms were provided" }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const { data: adRecord, error: adError } = await supabaseAdmin
    .from("ads")
    .select("id, user_id, budget, duration_days")
    .eq("id", payload.adId)
    .maybeSingle<{
      id: string;
      user_id: string;
      budget?: number | null;
      duration_days?: number | null;
    }>();

  if (adError || !adRecord) {
    return new Response(JSON.stringify({ error: "Ad not found" }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!requesterUserId) requesterUserId = adRecord.user_id;
  if (!isServiceRoleRequest && requesterUserId !== adRecord.user_id) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const billingResolution = await resolvePublishingBillingMode(
    supabaseAdmin,
    adRecord.user_id,
  );
  const billingMode = billingResolution.mode;

  const platformConfigPlatformsToLoad = Array.from(
    new Set([
      ...normalizedPlatforms,
      ...(normalizedPlatforms.includes("youtube_ads") ? ["google_ads"] : []),
    ]),
  );
  const { data: platformConfigRowsRaw, error: platformConfigRowsError } =
    await supabaseAdmin
      .from("platform_configurations")
      .select(
        "platform, enabled, access_token, refresh_token, api_key, api_secret, developer_token, client_id, client_secret",
      )
      .in("platform", platformConfigPlatformsToLoad);

  if (platformConfigRowsError) {
    return new Response(
      JSON.stringify({ error: "Unable to load platform configuration" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
  const platformConfigRowsByPlatform = mapPlatformConfigurationRows(
    (platformConfigRowsRaw ?? []) as Array<Record<string, unknown>>,
  );

  let walletBalance = 0;
  if (billingMode === "platform_wallet") {
    const { data: walletRow, error: walletError } = await supabaseAdmin
      .from("ad_wallets")
      .select("balance")
      .eq("user_id", adRecord.user_id)
      .maybeSingle<{ balance?: number | null }>();
    if (walletError) {
      return new Response(
        JSON.stringify({ error: "Unable to load wallet balance" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    walletBalance = typeof walletRow?.balance === "number" &&
        Number.isFinite(walletRow.balance)
      ? roundCurrency(walletRow.balance)
      : 0;
  }

  let connectedRows: PlatformConnectionRow[] = [];
  if (billingMode === "connected_account") {
    const { data: connectionsRaw, error: connectionsError } = await supabaseAdmin
      .from("user_platform_connections")
      .select(
        "id, platform, status, is_default, billing_status, account_id, account_name, access_token, refresh_token",
      )
      .eq("user_id", requesterUserId);

    if (connectionsError) {
      return new Response(
        JSON.stringify({ error: "Unable to load platform connections" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    connectedRows = ((connectionsRaw ?? []) as Array<Record<string, unknown>>)
      .map((row) => ({
        id: String(row.id ?? ""),
        platform: String(row.platform ?? ""),
        status: String(row.status ?? ""),
        is_default: Boolean(row.is_default),
        billing_status: (row.billing_status ??
          null) as PlatformConnectionRow["billing_status"],
        account_id: typeof row.account_id === "string" ? row.account_id : null,
        account_name: typeof row.account_name === "string" ? row.account_name : null,
        access_token: typeof row.access_token === "string" ? row.access_token : null,
        refresh_token: typeof row.refresh_token === "string" ? row.refresh_token : null,
      }))
      .filter((row): row is PlatformConnectionRow =>
        isPublishingPlatform(row.platform) && row.status === "connected"
      );
  }

  const platformConfigs = payload.platformConfigs ?? {};
  const requestedConnectionIds = billingMode === "connected_account"
    ? payload.platformConnectionIds ?? {}
    : {};
  const persistBlockingIssues = payload.persistBlockingIssues === true;
  const requestContext = sanitizeRequestContext(payload.requestContext);
  const checks: PreflightCheck[] = [];
  const blockingIssues: BlockingIssue[] = [];
  const estimatedChargeByPlatform:
    Partial<Record<PublishingPlatform, number>> = {};
  const campaignDaysByPlatform:
    Partial<Record<PublishingPlatform, number>> = {};
  const oauthClientCredentialCache = new Map<
    "google_ads" | "youtube_ads",
    OAuthClientCredentials | null
  >();
  const refreshedTokenByConnectionId = new Map<string, string>();

  const resolveGoogleFamilyOAuthCredentials = async (
    platform: "google_ads" | "youtube_ads",
  ): Promise<OAuthClientCredentials | null> => {
    if (oauthClientCredentialCache.has(platform)) {
      return oauthClientCredentialCache.get(platform) ?? null;
    }

    const preferredClientId = (platform === "youtube_ads"
      ? (Deno.env.get("SOCIAL_YOUTUBE_CLIENT_ID") ?? "")
      : (Deno.env.get("SOCIAL_GOOGLE_CLIENT_ID") ?? "")).trim();
    const preferredClientSecret = (platform === "youtube_ads"
      ? (Deno.env.get("SOCIAL_YOUTUBE_CLIENT_SECRET") ?? "")
      : (Deno.env.get("SOCIAL_GOOGLE_CLIENT_SECRET") ?? "")).trim();
    const fallbackClientId = (platform === "youtube_ads"
      ? (Deno.env.get("SOCIAL_GOOGLE_CLIENT_ID") ?? "")
      : (Deno.env.get("SOCIAL_YOUTUBE_CLIENT_ID") ?? "")).trim();
    const fallbackClientSecret = (platform === "youtube_ads"
      ? (Deno.env.get("SOCIAL_GOOGLE_CLIENT_SECRET") ?? "")
      : (Deno.env.get("SOCIAL_YOUTUBE_CLIENT_SECRET") ?? "")).trim();

    if (preferredClientId && preferredClientSecret) {
      const resolved = {
        clientId: preferredClientId,
        clientSecret: preferredClientSecret,
      };
      oauthClientCredentialCache.set(platform, resolved);
      return resolved;
    }
    if (fallbackClientId && fallbackClientSecret) {
      const resolved = {
        clientId: fallbackClientId,
        clientSecret: fallbackClientSecret,
      };
      oauthClientCredentialCache.set(platform, resolved);
      return resolved;
    }

    const platformPriority = platform === "youtube_ads"
      ? ["youtube_ads", "google_ads"]
      : ["google_ads", "youtube_ads"];
    const { data: oauthConfigRows, error: oauthConfigError } = await supabaseAdmin
      .from("platform_configurations")
      .select("platform, client_id, client_secret")
      .in("platform", platformPriority);
    if (!oauthConfigError && Array.isArray(oauthConfigRows)) {
      const rows = oauthConfigRows as Array<Record<string, unknown>>;
      for (const platformName of platformPriority) {
        const row = rows.find((candidate) =>
          typeof candidate.platform === "string" &&
          candidate.platform === platformName
        );
        const clientId = typeof row?.client_id === "string"
          ? row.client_id.trim()
          : "";
        const clientSecret = typeof row?.client_secret === "string"
          ? row.client_secret.trim()
          : "";
        if (clientId && clientSecret) {
          const resolved = { clientId, clientSecret };
          oauthClientCredentialCache.set(platform, resolved);
          return resolved;
        }
      }
    }

    oauthClientCredentialCache.set(platform, null);
    return null;
  };

  const tryRefreshGoogleConnectionAccessToken = async (
    platform: "google_ads" | "youtube_ads",
    connection: PlatformConnectionRow,
  ): Promise<{ accessToken: string | null; refreshError: string | null }> => {
    const cachedToken = refreshedTokenByConnectionId.get(connection.id);
    if (cachedToken) {
      connection.access_token = cachedToken;
      return { accessToken: cachedToken, refreshError: null };
    }

    const refreshToken = (connection.refresh_token ?? "").trim();
    if (!refreshToken) {
      return {
        accessToken: null,
        refreshError:
          "Selected connection has no refresh token. Reconnect this account.",
      };
    }

    const credentials = await resolveGoogleFamilyOAuthCredentials(platform);
    if (!credentials) {
      return {
        accessToken: null,
        refreshError:
          "Google OAuth client credentials are missing for token refresh.",
      };
    }

    try {
      const refreshed = await refreshGoogleFamilyAccessToken(
        refreshToken,
        credentials,
      );
      const nowIso = new Date().toISOString();
      const { error: persistError } = await supabaseAdmin
        .from("user_platform_connections")
        .update({
          access_token: refreshed.accessToken,
          token_expires_at: refreshed.expiresAt,
          last_validated_at: nowIso,
          last_error: null,
        })
        .eq("id", connection.id);

      if (persistError) {
        return {
          accessToken: null,
          refreshError:
            `Refreshed Google access token but failed to persist it: ${persistError.message}`,
        };
      }

      refreshedTokenByConnectionId.set(connection.id, refreshed.accessToken);
      connection.access_token = refreshed.accessToken;
      return { accessToken: refreshed.accessToken, refreshError: null };
    } catch (error) {
      return {
        accessToken: null,
        refreshError: error instanceof Error
          ? error.message
          : "Google OAuth token refresh failed.",
      };
    }
  };

  const pushIssue = (
    check: PreflightCheck,
    issue: BlockingIssue,
  ) => {
    check.issues.push(issue);
    blockingIssues.push(issue);
  };

  for (const platform of normalizedPlatforms) {
    const platformConfig = platformConfigs[platform] ?? {};
    const campaignDays = resolveCampaignDays(
      platformConfig,
      adRecord.duration_days ?? null,
    );
    const resolvedBudget = parseBudgetValue(platformConfig.budget ?? null) ??
      parseBudgetValue(adRecord.budget ?? null);
    const estimatedCharge = resolvedBudget
      ? estimatePlatformCharge(resolvedBudget, campaignDays)
      : 0;
    estimatedChargeByPlatform[platform] = estimatedCharge;
    campaignDaysByPlatform[platform] = campaignDays;

    const check: PreflightCheck = {
      platform,
      passed: false,
      selectedConnectionId: null,
      billingMode: billingMode,
      estimatedCharge,
      campaignDays,
      issues: [],
    };
    const platformRows = billingMode === "connected_account"
      ? connectedRows.filter((row) => row.platform === platform)
      : [];
    const requestedConnectionId = billingMode === "connected_account"
      ? requestedConnectionIds[platform]?.trim()
      : undefined;
    const selectedConnection = billingMode === "connected_account"
      ? (requestedConnectionId
        ? platformRows.find((row) => row.id === requestedConnectionId)
        : platformRows.find((row) => row.is_default) ??
          (platformRows.length === 1 ? platformRows[0] : undefined))
      : undefined;

    check.selectedConnectionId = selectedConnection?.id ?? null;

    if (billingMode === "connected_account") {
      if (!selectedConnection) {
        pushIssue(check, {
          platform,
          errorClass: "permission_denied",
          errorCode: "CONNECTION_REQUIRED",
          message:
            "A connected default account is required for this platform before publishing.",
        });
        checks.push(check);
        continue;
      }

      if (selectedConnection.billing_status !== "verified") {
        pushIssue(check, {
          platform,
          errorClass: "billing_not_ready",
          errorCode: "BILLING_NOT_VERIFIED",
          message:
            "Billing is not verified for the selected account. Verify billing before publishing.",
        });
      }
    } else {
      const readiness = checkPlatformManagedConfigReadiness(
        platform,
        platformConfigRowsByPlatform,
      );
      if (!readiness.ready) {
        pushIssue(check, {
          platform,
          errorClass: "config_missing",
          errorCode: "PLATFORM_CONFIG_NOT_READY",
          message:
            "Platform-managed credentials are incomplete for this platform.",
          details: { missingFields: readiness.missingFields },
        });
      }
    }

    if (!resolvedBudget) {
      pushIssue(check, {
        platform,
        errorClass: "config_missing",
        errorCode: "BUDGET_REQUIRED",
        message: "A valid daily budget is required.",
        field: "budget",
      });
    }

    const hasStartDate = typeof platformConfig.startDate === "string" &&
      platformConfig.startDate.trim().length > 0;
    const hasEndDate = typeof platformConfig.endDate === "string" &&
      platformConfig.endDate.trim().length > 0;
    if (hasStartDate !== hasEndDate) {
      pushIssue(check, {
        platform,
        errorClass: "targeting_invalid",
        errorCode: "SCHEDULE_INCOMPLETE",
        message:
          "Both startDate and endDate are required when scheduling is provided.",
      });
    }

    if (platform === "google_ads" || platform === "youtube_ads") {
      if (splitList(platformConfig.locations).length === 0) {
        pushIssue(check, {
          platform,
          errorClass: "targeting_invalid",
          errorCode: "LOCATIONS_REQUIRED",
          message: `${
            platform === "google_ads" ? "Google Ads" : "YouTube Ads"
          } requires at least one target location.`,
          field: "locations",
        });
      }

      if (splitList(platformConfig.keywords).length === 0) {
        pushIssue(check, {
          platform,
          errorClass: "targeting_invalid",
          errorCode: "KEYWORDS_REQUIRED",
          message: `${
            platform === "google_ads" ? "Google Ads" : "YouTube Ads"
          } requires at least one keyword theme.`,
          field: "keywords",
        });
      }
    }

    if (platform === "tiktok_ads") {
      const invalidPlacements = validateTikTokPlacementConfig(
        platformConfig.placement,
      );
      if (invalidPlacements.length > 0) {
        pushIssue(check, {
          platform,
          errorClass: "targeting_invalid",
          errorCode: "TIKTOK_PLACEMENTS_INVALID",
          message: `Invalid TikTok placement(s): ${invalidPlacements.join(", ")}`,
          field: "placement",
          details: { invalidPlacements },
        });
      }

      const locationIds = normalizeTikTokLocationIds(platformConfig.locations);
      if (locationIds.some((id) => !/^\d+$/.test(id))) {
        pushIssue(check, {
          platform,
          errorClass: "targeting_invalid",
          errorCode: "TIKTOK_LOCATION_IDS_INVALID",
          message:
            "TikTok target markets must map to valid integer location_ids.",
          field: "locations",
          details: { locationIds },
        });
      }

      const frequencyCap = parseOptionalNumber(platformConfig.frequencyCap);
      const frequencySchedule = parseOptionalNumber(
        platformConfig.frequencySchedule,
      );
      if (
        (frequencyCap && !frequencySchedule) ||
        (!frequencyCap && frequencySchedule)
      ) {
        pushIssue(check, {
          platform,
          errorClass: "targeting_invalid",
          errorCode: "TIKTOK_FREQUENCY_INCOMPLETE",
          message:
            "TikTok frequency cap requires both frequencyCap and frequencySchedule.",
          details: { frequencyCap, frequencySchedule },
        });
      }
    }

    if (
      billingMode === "connected_account" &&
      selectedConnection &&
      (platform === "google_ads" || platform === "youtube_ads")
    ) {
      const developerToken = (Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN") ?? "")
        .trim();
      if (!developerToken) {
        pushIssue(check, {
          platform,
          errorClass: "config_missing",
          errorCode: "GOOGLE_DEVELOPER_TOKEN_MISSING",
          message: "GOOGLE_ADS_DEVELOPER_TOKEN is not configured.",
        });
      }

      const normalizedCustomerId = normalizeGoogleCustomerId(
        selectedConnection.account_id ?? "",
      );
      if (!normalizedCustomerId) {
        pushIssue(check, {
          platform,
          errorClass: "config_missing",
          errorCode: "GOOGLE_CUSTOMER_ID_INVALID",
          message:
            "Selected Google connection account_id must be a 10-digit customer ID.",
        });
      }

      let connectionAccessToken = (selectedConnection.access_token ?? "").trim();
      let refreshError: string | null = null;
      if (!connectionAccessToken) {
        const refreshed = await tryRefreshGoogleConnectionAccessToken(
          platform,
          selectedConnection,
        );
        connectionAccessToken = (refreshed.accessToken ?? "").trim();
        refreshError = refreshed.refreshError;
      }

      if (!connectionAccessToken) {
        pushIssue(check, {
          platform,
          errorClass: "token_invalid_or_expired",
          errorCode: "GOOGLE_ACCESS_TOKEN_MISSING",
          message: refreshError
            ? `Selected Google connection does not have a usable access token. ${refreshError}`
            : "Selected Google connection has no access token. Reconnect this account.",
          details: refreshError ? { refreshError } : undefined,
        });
      } else if (developerToken && normalizedCustomerId) {
        const loginCustomerId = normalizeGoogleCustomerId(
          Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID") ?? "",
        );
        let accessResult = await checkGoogleAccessibleCustomers({
          accessToken: connectionAccessToken,
          developerToken,
          loginCustomerId,
        });

        if (
          !accessResult.ok && (accessResult.status === 401 || accessResult.status === 403)
        ) {
          const refreshed = await tryRefreshGoogleConnectionAccessToken(
            platform,
            selectedConnection,
          );
          if (refreshed.accessToken) {
            connectionAccessToken = refreshed.accessToken;
            accessResult = await checkGoogleAccessibleCustomers({
              accessToken: connectionAccessToken,
              developerToken,
              loginCustomerId,
            });
          } else if (refreshed.refreshError) {
            refreshError = refreshed.refreshError;
          }
        }

        if (!accessResult.ok) {
          pushIssue(check, {
            platform,
            errorClass: accessResult.status === 401 ||
                accessResult.status === 403
              ? "token_invalid_or_expired"
              : "provider_permanent",
            errorCode: "GOOGLE_ACCESSIBLE_CUSTOMERS_FAILED",
            message:
              `Google accessible customer check failed (${accessResult.status}): ${accessResult.errorText}`,
            details: {
              requestId: accessResult.requestId,
              ...(refreshError ? { refreshError } : {}),
            },
          });
        } else {
          if (!accessResult.accessibleIds.includes(normalizedCustomerId)) {
            pushIssue(check, {
              platform,
              errorClass: "permission_denied",
              errorCode: "GOOGLE_CUSTOMER_NOT_ACCESSIBLE",
              message:
                "OAuth user cannot access selected Google customer ID. Reconnect with the correct account.",
              details: {
                requestId: accessResult.requestId,
                selectedCustomerId: normalizedCustomerId,
                accessibleCount: accessResult.accessibleIds.length,
              },
            });
          }
        }
      }
    }

    checks.push(check);
  }

  const estimatedTotalCharge = roundCurrency(
    Object.values(estimatedChargeByPlatform)
      .filter((value): value is number => typeof value === "number")
      .reduce((sum, value) => sum + value, 0),
  );

  const billingSummary: PreflightBillingSummary = {
    mode: billingMode,
    currency: "USD",
    estimatedTotalCharge,
    estimatedChargeByPlatform,
    campaignDaysByPlatform,
  };

  if (billingMode === "platform_wallet") {
    const walletSufficient = walletBalance >= estimatedTotalCharge;
    billingSummary.availableWalletBalance = walletBalance;
    billingSummary.walletSufficient = walletSufficient;
    if (!walletSufficient) {
      for (const check of checks) {
        pushIssue(check, {
          platform: check.platform,
          errorClass: "billing_not_ready",
          errorCode: "WALLET_INSUFFICIENT",
          message:
            "Wallet balance is insufficient for the estimated publish charge.",
          details: {
            requiredAmount: estimatedTotalCharge,
            availableAmount: walletBalance,
            currency: "USD",
          },
        });
      }
    }
  }

  for (const check of checks) {
    check.passed = check.issues.length === 0;
  }

  let persistedIssuesCount = 0;
  if (persistBlockingIssues) {
    const { data: existingRowsRaw, error: existingRowsError } = await supabaseAdmin
      .from("ad_platform_publications")
      .select("id, platform, status, metadata, error_message")
      .eq("ad_id", payload.adId)
      .in("platform", normalizedPlatforms);

    if (existingRowsError) {
      return new Response(
        JSON.stringify({ error: "Unable to persist preflight issues" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    persistedIssuesCount = await persistPreflightChecks(supabaseAdmin, {
      adId: payload.adId,
      checks,
      existingRows: (existingRowsRaw ?? []) as PublicationRow[],
      platformConfigs,
      requestContext,
      billingSummary,
    });
  }

  const response: PreflightResponse = {
    success: blockingIssues.length === 0,
    checks,
    blockingIssues,
    billing: billingSummary,
    ...(persistBlockingIssues ? { persistedIssuesCount } : {}),
  };

  return new Response(JSON.stringify(response), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
