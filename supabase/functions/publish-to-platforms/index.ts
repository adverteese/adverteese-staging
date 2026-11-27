import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { ensureInternalCallHeaders } from "../_shared/internal-call.ts";
import { PLATFORM_LINK_MEDIUM, tagWebsiteLink } from "../_shared/link-tagging.ts";
import { checkAgeSafety } from "../_shared/age-safety.ts";
import { ISO_COUNTRY_CODE_MAP } from "../_shared/countryCodes.ts";
import {
  TIKTOK_COUNTRY_LOCATION_ID_BY_ISO2,
} from "../_shared/tiktok-country-location-ids.ts";
import { isConnectedAccountBillingEnabled } from "../_shared/feature-flags.ts";
import {
  resolvePublishingBillingMode,
  type AdsPublishingBillingMode,
} from "../_shared/publishing-billing-mode.ts";
import {
  asPublicationErrorMetadata,
} from "../_shared/publish-error-taxonomy.ts";
// Avoid importing frontend types in Edge Functions (unavailable in deploy)

interface AdImage {
  id: string;
  image_url: string;
  is_primary: boolean;
  display_order: number;
  media_type?: "image" | "video";
  bucket?: "ad-images" | "ad-videos";
  mime_type?: string | null;
  metadata?: Record<string, unknown> | null;
}

interface AdRecord {
  id: string;
  user_id: string;
  title: string;
  description: string;
  status: string;
  image_url?: string | null;
  objective?: CampaignObjective | null;
  cta_text?: string | null;
  cta_url?: string | null;
  services?: string[] | null;
  ad_images?: AdImage[];
  budget?: number | null;
  duration_days?: number | null;
  currency_used?: string | null;
  compliance_flags?: Record<string, unknown> | null;
}

interface PlatformSettings {
  budget?: number | string;
  audience?: string;
  placement?: string;
  minAge?: number | string;
  maxAge?: number | string;
  locations?: string;
  interests?: string;
  frequencyCap?: number | string;
  frequencySchedule?: number | string;
  keywords?: string;
  ctaUrl?: string;
  gender?: "all" | "male" | "female";
  startDate?: string;
  endDate?: string;
}

interface TargetingRequestDetails {
  audience?: string | null;
  derivedAudience?: string | null;
  locations: string[];
  placement: string[];
  rawPlacement: string[];
  interests: string[];
  minAge?: number | null;
  maxAge?: number | null;
  gender?: "all" | "male" | "female" | undefined;
  startDate?: string | null;
  endDate?: string | null;
}

interface AdvertiserIdentity {
  beneficiaryName: string;
  payorName: string;
}

type TikTokTargetingDraft = {
  locations?: string[];
  location_ids?: string[];
  zipcode_ids?: string[];
  age_groups?: string[];
  genders?: string[];
  interest_categories?: string[];
};

type TikTokScheduleDraft = {
  startTime?: string;
  endTime?: string;
};

type TikTokOptimizationDraft = {
  objectiveType: string;
  optimizationGoal: string;
  billingEvent: string;
  promotionType: string;
  pacing?: string;
  placementType: "PLACEMENT_TYPE_AUTOMATIC" | "PLACEMENT_TYPE_NORMAL";
  placements?: string[];
  frequency?: number;
  frequencySchedule?: number;
};

type CampaignObjective = "awareness" | "traffic" | "conversions" | "leads";

const DEFAULT_OBJECTIVE: CampaignObjective = "traffic";
type ObjectiveCompatibilityMode = "strict" | "fallback";
type PublishingPlatform =
  | "google_ads"
  | "facebook_ads"
  | "instagram_ads"
  | "tiktok_ads"
  | "youtube_ads";

const SUPPORTED_PUBLISHING_PLATFORMS: PublishingPlatform[] = [
  "google_ads",
  "facebook_ads",
  "instagram_ads",
  "tiktok_ads",
  "youtube_ads",
];
const OBJECTIVE_MODE_ENV_KEY = "PUBLISH_OBJECTIVE_COMPAT_MODE";
const DEFAULT_OBJECTIVE_COMPATIBILITY_MODE: ObjectiveCompatibilityMode =
  "fallback";
const GOOGLE_OBJECTIVES_WITH_DIRECT_SUPPORT = new Set<CampaignObjective>([
  "awareness",
  "traffic",
]);
const COUNTRY_CODE_LOOKUP = ISO_COUNTRY_CODE_MAP as Record<string, string>;

type PlatformConnectionRow = {
  id: string;
  platform: PublishingPlatform;
  status: string;
  is_default: boolean;
  billing_status: "verified" | "unverified" | "unknown" | "error" | null;
  account_id?: string | null;
  provider_account_id?: string | null;
  account_name?: string | null;
  access_token?: string | null;
  refresh_token?: string | null;
};

type ConnectionMetadata = {
  selected_connection_id: string | null;
  selected_connection_account_id: string | null;
  selected_connection_provider_account_id: string | null;
  selected_connection_account_name: string | null;
};

type WalletAdjustmentResult = {
  wallet_id: string;
  user_id: string;
  balance: number;
  transaction_id: string | null;
  applied: boolean;
};

type WalletBillingRuntime = {
  mode: AdsPublishingBillingMode;
  currency: "USD";
  reserveReferenceKey: string;
  reservedAmount: number;
  chargedAmount: number;
  refundedAmount: number;
  remainingReservedAmount: number;
  refundedByPlatform: Partial<Record<PublishingPlatform, number>>;
  refundReferenceByPlatform: Partial<Record<PublishingPlatform, string>>;
};

const normalizeObjective = (value?: string | null): CampaignObjective => {
  if (
    value === "awareness" || value === "traffic" || value === "conversions" ||
    value === "leads"
  ) {
    return value;
  }
  return DEFAULT_OBJECTIVE;
};

const META_OBJECTIVE_MAP: Record<CampaignObjective, string> = {
  awareness: "AWARENESS",
  traffic: "TRAFFIC",
  conversions: "CONVERSIONS",
  leads: "LEADS",
};

const resolveMetaObjective = (value?: string | null) => {
  const normalized = normalizeObjective(value);
  return META_OBJECTIVE_MAP[normalized] ??
    META_OBJECTIVE_MAP[DEFAULT_OBJECTIVE];
};

type ObjectiveResolution = {
  requestedObjective: CampaignObjective;
  effectiveObjective: CampaignObjective;
  fallbackApplied: boolean;
  blocked: boolean;
  reason?: string;
};

const parseObjectiveCompatibilityMode = (
  value: string | undefined,
): ObjectiveCompatibilityMode => {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "strict" || normalized === "fallback") {
    return normalized;
  }
  return DEFAULT_OBJECTIVE_COMPATIBILITY_MODE;
};

const resolveObjectiveForPlatform = (
  platform: PublishingPlatform,
  requestedObjective: CampaignObjective,
  mode: ObjectiveCompatibilityMode,
): ObjectiveResolution => {
  if (
    (platform === "google_ads" || platform === "youtube_ads") &&
    !GOOGLE_OBJECTIVES_WITH_DIRECT_SUPPORT.has(requestedObjective)
  ) {
    const reason =
      `Objective "${requestedObjective}" cannot be directly enforced for ${platform}.`;
    if (mode === "strict") {
      return {
        requestedObjective,
        effectiveObjective: requestedObjective,
        fallbackApplied: false,
        blocked: true,
        reason,
      };
    }
    return {
      requestedObjective,
      effectiveObjective: DEFAULT_OBJECTIVE,
      fallbackApplied: true,
      blocked: false,
      reason: `${reason} Falling back to "${DEFAULT_OBJECTIVE}".`,
    };
  }

  return {
    requestedObjective,
    effectiveObjective: requestedObjective,
    fallbackApplied: false,
    blocked: false,
  };
};

const PLATFORMS_REQUIRING_LOCATIONS = new Set<PublishingPlatform>([
  "google_ads",
  "youtube_ads",
]);

const PLATFORMS_REQUIRING_KEYWORDS = new Set<PublishingPlatform>([
  "google_ads",
  "youtube_ads",
]);

const isPublishingPlatform = (
  value: string | null | undefined,
): value is PublishingPlatform => {
  if (typeof value !== "string") return false;
  return SUPPORTED_PUBLISHING_PLATFORMS.includes(value as PublishingPlatform);
};

const requireLocationsForPlatform = (platform: PublishingPlatform): boolean => {
  return PLATFORMS_REQUIRING_LOCATIONS.has(platform);
};

const requireKeywordsForPlatform = (platform: PublishingPlatform): boolean => {
  return PLATFORMS_REQUIRING_KEYWORDS.has(platform);
};

const TIKTOK_OBJECTIVE_PRESETS: Record<
  CampaignObjective,
  Pick<
    TikTokOptimizationDraft,
    "objectiveType" | "optimizationGoal" | "billingEvent" | "promotionType"
  >
> = {
  awareness: {
    objectiveType: "REACH",
    optimizationGoal: "REACH",
    billingEvent: "CPM",
    promotionType: "WEBSITE",
  },
  traffic: {
    objectiveType: "TRAFFIC",
    optimizationGoal: "TRAFFIC_LANDING_PAGE_VIEW",
    billingEvent: "CPC",
    promotionType: "WEBSITE",
  },
  conversions: {
    objectiveType: "CONVERSIONS",
    optimizationGoal: "CONVERT",
    billingEvent: "OCPM",
    promotionType: "WEBSITE",
  },
  leads: {
    objectiveType: "LEAD_GENERATION",
    optimizationGoal: "LEAD_GENERATION",
    billingEvent: "OCPM",
    promotionType: "WEBSITE",
  },
};

function parseOptionalNumber(
  value: number | string | undefined,
): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) return undefined;
    const parsed = Number(trimmed);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function splitList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function sanitizeGoogleTextValues(
  values: string[],
  allowedPattern: RegExp,
  { minLength = 2, maxLength = 100 }: {
    minLength?: number;
    maxLength?: number;
  } = {},
): string[] {
  const normalized = values
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.replace(/\s+/g, " ").trim())
    .filter((value) => value.length >= minLength && value.length <= maxLength)
    .filter((value) => allowedPattern.test(value));

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const value of normalized) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(value);
  }
  return deduped;
}

function sanitizeGoogleKeywordThemes(keywords?: string[] | null): string[] {
  if (!Array.isArray(keywords)) return [];
  const allowed = /^[-\p{L}\p{N}\s&'/+.,!()]+$/u;
  return sanitizeGoogleTextValues(keywords, allowed, { maxLength: 80 });
}

function sanitizeGoogleLocations(locations: string | undefined): string[] {
  const allowed = /^[-\p{L}\p{N}\s,'&/().]+$/u;
  return sanitizeGoogleTextValues(splitList(locations), allowed, {
    maxLength: 100,
  });
}

function sanitizeGooglePlacements(placements: string | undefined): string[] {
  const allowed = /^[-\p{L}\p{N}\s./_]+$/u;
  return sanitizeGoogleTextValues(splitList(placements), allowed, {
    maxLength: 150,
  });
}

function sanitizeYouTubePlacements(placements: string | undefined): string[] {
  const allowed = new Set(["skippable", "non_skippable", "bumper"]);
  return splitList(placements)
    .map((value) => value.trim().toLowerCase())
    .filter((value) => allowed.has(value));
}

function parseDateInput(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

const TIKTOK_MIN_START_LEAD_TIME_MS = 2 * 60 * 1000;

function buildTikTokTargeting(
  config?: PlatformSettings,
): TikTokTargetingDraft | undefined {
  const rawLocations = splitList(config?.locations);
  const normalizedLocations = rawLocations
    .map((loc) => loc.trim())
    .filter((loc) => loc.length > 0);
  const locationIdsSet = new Set<string>();
  const displayLocationsSet = new Set<string>();

  for (const location of normalizedLocations) {
    const upper = location.toUpperCase();
    displayLocationsSet.add(upper);

    const resolved = resolveTikTokLocationId(upper);
    if (resolved) {
      locationIdsSet.add(resolved);
    }
  }

  const interests = splitList(config?.interests);
  const minAge = parseOptionalNumber(config?.minAge);
  const maxAge = parseOptionalNumber(config?.maxAge);

  const ageGroups = mapAgeRangeToTikTokGroups(minAge, maxAge);

  let genders: string[] | undefined;
  if (config?.gender === "male") {
    genders = ["GENDER_MALE"];
  } else if (config?.gender === "female") {
    genders = ["GENDER_FEMALE"];
  }

  const locations = Array.from(displayLocationsSet);
  const location_ids = Array.from(locationIdsSet);

  if (
    !location_ids.length && !interests.length && !ageGroups.length && !genders
  ) {
    return undefined;
  }

  const targeting: TikTokTargetingDraft = {};
  if (locations.length) targeting.locations = locations;
  if (location_ids.length) targeting.location_ids = location_ids;
  if (ageGroups.length) targeting.age_groups = ageGroups;
  if (genders) targeting.genders = genders;
  if (interests.length) targeting.interest_categories = interests;

  return targeting;
}

function resolveTikTokLocationId(location: string): string | undefined {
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
}

function mapAgeRangeToTikTokGroups(minAge?: number, maxAge?: number): string[] {
  if (minAge == null && maxAge == null) return [];

  const AGE_GROUPS: { range: [number, number | null]; value: string }[] = [
    { range: [13, 17], value: "AGE_13_17" },
    { range: [18, 24], value: "AGE_18_24" },
    { range: [25, 34], value: "AGE_25_34" },
    { range: [35, 44], value: "AGE_35_44" },
    { range: [45, 54], value: "AGE_45_54" },
    { range: [55, null], value: "AGE_55_PLUS" },
  ];

  const groups: string[] = [];
  for (const { range, value } of AGE_GROUPS) {
    const [groupMin, groupMax] = range;
    const overlapWithMin = minAge == null || groupMax == null
      ? true
      : minAge <= groupMax;
    const overlapWithMax = maxAge == null ? true : maxAge >= groupMin;
    if (overlapWithMin && overlapWithMax) {
      groups.push(value);
    }
  }

  return groups;
}

function buildTikTokSchedule(
  config?: PlatformSettings,
): TikTokScheduleDraft | undefined {
  if (!config) return undefined;

  const startTimeRaw = parseDateInput(config.startDate);
  const endTimeRaw = parseDateInput(config.endDate);

  if (!startTimeRaw && !endTimeRaw) {
    return undefined;
  }

  const minStartMs = Date.now() + TIKTOK_MIN_START_LEAD_TIME_MS;
  const parsedStart = startTimeRaw ? new Date(startTimeRaw) : null;
  const resolvedStartMs = parsedStart && !Number.isNaN(parsedStart.getTime()) &&
      parsedStart.getTime() >= minStartMs
    ? parsedStart.getTime()
    : minStartMs;

  const parsedEnd = endTimeRaw ? new Date(endTimeRaw) : null;
  const resolvedEndIso = parsedEnd && !Number.isNaN(parsedEnd.getTime()) &&
      parsedEnd.getTime() > resolvedStartMs
    ? parsedEnd.toISOString()
    : undefined;

  return {
    startTime: new Date(resolvedStartMs).toISOString(),
    endTime: resolvedEndIso,
  };
}

function buildTikTokOptimization(
  objective: CampaignObjective,
  config?: PlatformSettings,
): TikTokOptimizationDraft {
  const placementType = config?.placement && config.placement.trim().length > 0
    ? "PLACEMENT_TYPE_NORMAL"
    : "PLACEMENT_TYPE_AUTOMATIC";
  const placements = mapTikTokPlacements(config?.placement);
  const frequency = parseOptionalNumber(config?.frequencyCap);
  const frequencySchedule = parseOptionalNumber(config?.frequencySchedule);

  const preset = TIKTOK_OBJECTIVE_PRESETS[objective];

  return {
    ...preset,
    pacing: "PACING_MODE_SMOOTH",
    placementType,
    placements,
    ...(frequency && frequency > 0 ? { frequency } : {}),
    ...(frequencySchedule && frequencySchedule > 0 ? { frequencySchedule } : {}),
  };
}

function mapTikTokPlacements(placementValue: string | undefined): string[] {
  const selected = splitList(placementValue)
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.length > 0);

  if (selected.length === 0) {
    return ["PLACEMENT_TIKTOK"];
  }

  const mapped = new Set<string>();
  for (const value of selected) {
    switch (value) {
      case "in_feed":
      case "topview":
      case "stories":
        mapped.add("PLACEMENT_TIKTOK");
        break;
      default:
        mapped.add(
          value.startsWith("placement_")
            ? value.toUpperCase()
            : `PLACEMENT_${value.toUpperCase()}`,
        );
    }
  }

  if (mapped.size === 0) {
    mapped.add("PLACEMENT_TIKTOK");
  }
  return Array.from(mapped);
}

async function convertBudgetToGBP(
  supabaseClient: SupabaseClient,
  amount: number,
  sourceCurrency: string | null | undefined,
  logStep: (step: string, details?: Record<string, unknown>) => void,
): Promise<number> {
  const normalizedCurrency = typeof sourceCurrency === "string"
    ? sourceCurrency.trim().toUpperCase()
    : "";
  if (!normalizedCurrency || normalizedCurrency === "GBP") {
    return Math.round(amount * 100) / 100;
  }

  const { data, error } = await supabaseClient
    .from("currency_rates")
    .select("rate")
    .eq("from_currency", normalizedCurrency)
    .eq("to_currency", "GBP")
    .maybeSingle<{ rate: number }>();

  if (error) {
    logStep("Currency rate lookup failed", {
      platform: "tiktok_ads",
      from_currency: normalizedCurrency,
      error: error.message,
    });
    return Math.round(amount * 100) / 100;
  }

  const rate = data?.rate;
  if (!rate || rate <= 0) {
    logStep("Currency rate unavailable", {
      platform: "tiktok_ads",
      from_currency: normalizedCurrency,
    });
    return Math.round(amount * 100) / 100;
  }

  const converted = amount * rate;
  const rounded = Math.round(converted * 100) / 100;
  logStep("TikTok budget converted to GBP", {
    platform: "tiktok_ads",
    original_amount: amount,
    from_currency: normalizedCurrency,
    converted_amount: rounded,
  });
  return rounded;
}

function parseBudgetValue(
  value: number | string | null | undefined,
): number | null {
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
}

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

function sanitizePlatformConfigSnapshot(
  value: PlatformSettings | null | undefined,
): Record<string, unknown> {
  if (!value || typeof value !== "object") return {};
  const entries = Object.entries(value).filter(([, entry]) =>
    entry !== undefined && entry !== null && !(typeof entry === "string" && entry.trim().length === 0)
  );
  return Object.fromEntries(entries);
}

function normalizeGoogleCustomerId(value: string | null | undefined): string {
  if (!value) return "";
  const digitsOnly = value.replace(/[^\d]/g, "");
  return digitsOnly.length === 10 ? digitsOnly : "";
}

function normalizeGoogleCustomerIdAny(value: unknown): string {
  return normalizeGoogleCustomerId(typeof value === "string" ? value : "");
}

function mapGoogleAccessibleCustomerIds(payload: unknown): string[] {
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
}

async function verifyGoogleAccessibleCustomer(
  selectedConnection: PlatformConnectionRow,
): Promise<{ ok: boolean; requestId: string | null; message?: string }> {
  const developerToken = (Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN") ?? "").trim();
  if (!developerToken) {
    return {
      ok: false,
      requestId: null,
      message: "GOOGLE_ADS_DEVELOPER_TOKEN is not configured.",
    };
  }

  const accountId = normalizeGoogleCustomerId(selectedConnection.account_id ?? "");
  if (!accountId) {
    return {
      ok: false,
      requestId: null,
      message: "Google Ads account_id is missing or invalid.",
    };
  }

  const connectionAccessToken = (selectedConnection.access_token ?? "").trim();
  if (!connectionAccessToken) {
    return {
      ok: false,
      requestId: null,
      message: "Google OAuth access token is missing for selected connection.",
    };
  }

  const loginCustomerId = normalizeGoogleCustomerId(
    Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID") ?? "",
  );

  const headers: Record<string, string> = {
    Authorization: `Bearer ${connectionAccessToken}`,
    "developer-token": developerToken,
  };
  if (loginCustomerId) {
    headers["login-customer-id"] = loginCustomerId;
  }

  const response = await fetch(
    "https://googleads.googleapis.com/v23/customers:listAccessibleCustomers",
    { method: "GET", headers },
  );
  const requestId = response.headers.get("request-id");

  if (!response.ok) {
    const errorText = await response.text();
    return {
      ok: false,
      requestId,
      message: `Google accessible customers check failed (${response.status}): ${errorText}`,
    };
  }

  const payload = await response.json().catch(() => ({}));
  const accessibleIds = mapGoogleAccessibleCustomerIds(payload);
  if (!accessibleIds.includes(accountId)) {
    return {
      ok: false,
      requestId,
      message:
        "Selected Google Ads customer ID is not present in listAccessibleCustomers for this OAuth user.",
    };
  }

  return { ok: true, requestId };
}

const ALLOWED_TIKTOK_PLACEMENTS = new Set(["in_feed", "topview", "stories"]);

function validateTikTokPlacementConfig(
  placementValue: string | undefined,
): string[] {
  const values = splitList(placementValue).map((value) =>
    value.trim().toLowerCase()
  ).filter((value) => value.length > 0);
  const invalid: string[] = [];
  for (const value of values) {
    if (!ALLOWED_TIKTOK_PLACEMENTS.has(value)) {
      invalid.push(value);
    }
  }
  return invalid;
}

const FACEBOOK_FALLBACK_POSITIONS = ["facebook_feed", "facebook_marketplace"];

const FACEBOOK_PLACEMENT_MAP: Record<string, string[]> = {
  feed: ["facebook_feed"],
  feeds: ["facebook_feed"],
  facebook_feed: ["facebook_feed"],
  story: ["facebook_story"],
  stories: ["facebook_story"],
  facebook_story: ["facebook_story"],
  reel: ["facebook_reels"],
  reels: ["facebook_reels"],
  facebook_reels: ["facebook_reels"],
  marketplace: ["facebook_marketplace"],
  facebook_marketplace: ["facebook_marketplace"],
  right_column: ["facebook_right_column"],
  rightcolumn: ["facebook_right_column"],
  facebook_right_column: ["facebook_right_column"],
  instream: ["facebook_instream_video"],
  "in-stream": ["facebook_instream_video"],
  instream_video: ["facebook_instream_video"],
  facebook_instream_video: ["facebook_instream_video"],
  search: ["facebook_search"],
  facebook_search: ["facebook_search"],
  // Legacy aliases from deprecated Meta placement values.
  video_feeds: ["facebook_reels"],
  facebook_video_feeds: ["facebook_reels"],
  instant_article: ["facebook_instant_article"],
  instant_articles: ["facebook_instant_article"],
  facebook_instant_article: ["facebook_instant_article"],
  meta_reels_stories_feed_combo: [
    "facebook_feed",
    "facebook_reels",
    "facebook_story",
    "facebook_instream_video",
    "facebook_marketplace",
  ],
};

const INSTAGRAM_PLACEMENT_MAP: Record<string, string[]> = {
  feed: ["instagram_feed"],
  feeds: ["instagram_feed"],
  instagram_feed: ["instagram_feed"],
  story: ["instagram_story"],
  stories: ["instagram_story"],
  instagram_story: ["instagram_story"],
  reel: ["instagram_reels"],
  reels: ["instagram_reels"],
  instagram_reels: ["instagram_reels"],
  explore: ["instagram_explore"],
  instagram_explore: ["instagram_explore"],
  meta_reels_stories_feed_combo: [
    "instagram_reels",
    "instagram_story",
    "instagram_feed",
    "instagram_explore",
  ],
};

const INSTAGRAM_FALLBACK_POSITIONS: string[] = [
  "instagram_feed",
  "instagram_story",
  "instagram_reels",
  "instagram_explore",
];

function mapPlacementToPositions(
  platform: "facebook_ads" | "instagram_ads",
  placementValue?: string | null,
): string[] {
  const normalizedInput = splitList(placementValue?.toLowerCase());
  const resolved = new Set<string>();
  const mapping = platform === "facebook_ads"
    ? FACEBOOK_PLACEMENT_MAP
    : INSTAGRAM_PLACEMENT_MAP;
  const fallback = platform === "facebook_ads"
    ? FACEBOOK_FALLBACK_POSITIONS
    : INSTAGRAM_FALLBACK_POSITIONS;

  for (const value of normalizedInput) {
    if (platform === "instagram_ads" && value.includes("search")) {
      return [...INSTAGRAM_FALLBACK_POSITIONS];
    }
    const mapped = mapping[value];
    if (mapped?.length) {
      mapped.forEach((entry) => resolved.add(entry));
    }
  }

  if (!resolved.size) {
    return [...fallback];
  }
  return Array.from(resolved);
}

function extractStoragePathFromUrl(
  url: string | null | undefined,
  bucket: string,
): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const marker = `/${bucket}/`;
    const markerIndex = parsed.pathname.indexOf(marker);
    if (markerIndex === -1) return null;
    const relativePath = parsed.pathname.slice(markerIndex + marker.length);
    return relativePath ? decodeURIComponent(relativePath) : null;
  } catch {
    return null;
  }
}

function parseAspectRatioValue(value: unknown): number | undefined {
  if (typeof value === "number") {
    if (Number.isFinite(value) && value > 0) {
      return value;
    }
    return undefined;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) return undefined;

  const ratioMatch = /^([0-9]+(?:\.[0-9]+)?)\s*[:/]\s*([0-9]+(?:\.[0-9]+)?)$/u
    .exec(trimmed);
  if (ratioMatch) {
    const numerator = Number(ratioMatch[1]);
    const denominator = Number(ratioMatch[2]);
    if (
      Number.isFinite(numerator) &&
      Number.isFinite(denominator) &&
      numerator > 0 &&
      denominator > 0
    ) {
      return numerator / denominator;
    }
    return undefined;
  }

  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric;
  }

  return undefined;
}

function parsePositiveNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    if (Number.isFinite(value) && value > 0) {
      return value;
    }
    return undefined;
  }
  if (typeof value === "string") {
    const numeric = Number(value.trim());
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric;
    }
  }
  return undefined;
}

function simplifyAspectRatioLabel(width: number, height: number): string {
  const gcd = (a: number, b: number): number => {
    let x = Math.abs(Math.round(a));
    let y = Math.abs(Math.round(b));
    while (y !== 0) {
      const remainder = x % y;
      x = y;
      y = remainder;
    }
    return x || 1;
  };
  const divisor = gcd(width, height);
  return `${Math.max(1, Math.round(width / divisor))}:${
    Math.max(1, Math.round(height / divisor))
  }`;
}

function resolveAssetAspectRatio(
  asset: AdImage | undefined,
): { value?: number; label?: string } {
  if (!asset) return {};
  const metadata = asset.metadata && typeof asset.metadata === "object" &&
      !Array.isArray(asset.metadata)
    ? asset.metadata
    : null;

  const rawRatio = metadata?.aspectRatio;
  const parsedRatio = parseAspectRatioValue(rawRatio);
  const width = parsePositiveNumber(metadata?.width);
  const height = parsePositiveNumber(metadata?.height);
  const ratioFromDimensions = width && height ? width / height : undefined;
  const ratio = parsedRatio ?? ratioFromDimensions;

  let label: string | undefined;
  if (typeof rawRatio === "string" && rawRatio.trim().length > 0) {
    label = rawRatio.trim();
  } else if (width && height) {
    label = simplifyAspectRatioLabel(width, height);
  } else if (typeof rawRatio === "number" && Number.isFinite(rawRatio) && rawRatio > 0) {
    label = String(rawRatio);
  } else if (ratio) {
    label = String(Math.round(ratio * 100000) / 100000);
  }

  return { value: ratio, label };
}

function pickTikTokThumbnailByAspectRatio(
  imageAssets: AdImage[],
  fallbackUrl: string | undefined,
  videoAspectRatioValue: number | undefined,
): string | undefined {
  if (!videoAspectRatioValue || imageAssets.length === 0) {
    return fallbackUrl;
  }

  let closest: { url: string; delta: number; order: number } | null = null;
  for (const asset of imageAssets) {
    const candidateUrl = asset.image_url?.trim();
    if (!candidateUrl) continue;
    const ratio = resolveAssetAspectRatio(asset).value;
    if (!ratio) continue;

    const delta = Math.abs(ratio - videoAspectRatioValue);
    if (
      !closest ||
      delta < closest.delta ||
      (delta === closest.delta &&
        (asset.display_order ?? Number.MAX_SAFE_INTEGER) < closest.order)
    ) {
      closest = {
        url: candidateUrl,
        delta,
        order: asset.display_order ?? Number.MAX_SAFE_INTEGER,
      };
    }
  }

  return closest?.url ?? fallbackUrl;
}

function resolveAdMediaAssets(adData: AdRecord): {
  primaryMediaUrl?: string;
  galleryImageUrl?: string;
  primaryVideoUrl?: string;
  thumbnailUrl?: string;
  tiktokThumbnailUrl?: string;
  videoAspectRatio?: string;
  imageUrls: string[];
  videoUrls: string[];
} {
  const isLikelyVideoAsset = (asset: AdImage): boolean => {
    if (asset.media_type === "video") return true;
    if (asset.bucket === "ad-videos") return true;
    const lowerUrl = (asset.image_url ?? "").toLowerCase();
    if (
      lowerUrl.endsWith(".mp4") || lowerUrl.endsWith(".mov") ||
      lowerUrl.endsWith(".webm") || lowerUrl.includes("ad-videos")
    ) {
      return true;
    }
    const mime = (asset.mime_type ?? "").toLowerCase();
    return mime.startsWith("video/");
  };
  const assets = Array.isArray(adData.ad_images) ? [...adData.ad_images] : [];
  const imageAssets = assets
    .filter((asset) => !isLikelyVideoAsset(asset))
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
  const videoAssets = assets
    .filter((asset) => isLikelyVideoAsset(asset))
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));

  const primaryImage = imageAssets.find((asset) => asset.is_primary) ??
    imageAssets[0];
  const secondaryImage = imageAssets.find((asset) =>
    !primaryImage || asset.id !== primaryImage.id
  );
  const primaryVideo = videoAssets.find((asset) => asset.is_primary) ??
    videoAssets[0];
  const primaryVideoAspect = resolveAssetAspectRatio(primaryVideo);

  const fallbackImage = adData.image_url ?? primaryImage?.image_url ??
    secondaryImage?.image_url;
  const fallbackThumbnail = primaryImage?.image_url ?? fallbackImage ?? undefined;
  const tiktokThumbnailUrl = pickTikTokThumbnailByAspectRatio(
    imageAssets,
    fallbackThumbnail,
    primaryVideoAspect.value,
  );
  const imageUrls = imageAssets
    .map((asset) => asset.image_url?.trim() ?? "")
    .filter((url) => url.length > 0);
  const videoUrls = videoAssets
    .map((asset) => asset.image_url?.trim() ?? "")
    .filter((url) => url.length > 0);

  return {
    primaryMediaUrl: primaryImage?.image_url ?? fallbackImage ?? undefined,
    galleryImageUrl: secondaryImage?.image_url ?? primaryImage?.image_url ??
      fallbackImage ?? undefined,
    primaryVideoUrl: primaryVideo?.image_url ?? undefined,
    thumbnailUrl: fallbackThumbnail,
    tiktokThumbnailUrl,
    videoAspectRatio: primaryVideoAspect.label,
    imageUrls,
    videoUrls,
  };
}

async function resolveAdvertiserIdentity(
  supabaseClient: SupabaseClient,
  userId: string,
  fallbackTitle: string | undefined,
  logStep: (step: string, details?: Record<string, unknown>) => void,
): Promise<AdvertiserIdentity> {
  const defaultIdentity: AdvertiserIdentity = {
    beneficiaryName: "Adverteese Advertiser",
    payorName: "Adverteese Advertiser",
  };
  if (!userId) {
    return defaultIdentity;
  }

  const buildName = (
    ...parts: Array<string | null | undefined>
  ): string | null => {
    const filtered = parts
      .map((part) => (typeof part === "string" ? part.trim() : ""))
      .filter((part) => part.length > 0);
    if (!filtered.length) return null;
    return filtered.join(" ").slice(0, 120);
  };

  try {
    const { data: advertiserProfile } = await supabaseClient
      .from("advertiser_profiles")
      .select("first_name, last_name")
      .eq("user_id", userId)
      .maybeSingle<{ first_name: string | null; last_name: string | null }>();

    const advertiserName = buildName(
      advertiserProfile?.first_name ?? null,
      advertiserProfile?.last_name ?? null,
    );
    if (advertiserName) {
      return { beneficiaryName: advertiserName, payorName: advertiserName };
    }
  } catch (error) {
    logger.warn("Failed to load advertiser profile", { userId, error });
  }

  try {
    const { data: profile } = await supabaseClient
      .from("profiles")
      .select("first_name, last_name, email")
      .eq("id", userId)
      .maybeSingle<
        {
          first_name: string | null;
          last_name: string | null;
          email: string | null;
        }
      >();

    const fullName = buildName(profile?.first_name, profile?.last_name);
    if (fullName) {
      return { beneficiaryName: fullName, payorName: fullName };
    }
    if (profile?.email) {
      return { beneficiaryName: profile.email, payorName: profile.email };
    }
  } catch (error) {
    logger.warn("Failed to load profile fallback", { userId, error });
  }

  if (fallbackTitle && fallbackTitle.trim().length > 0) {
    logStep("Using ad title as advertiser identity fallback", { userId });
    return { beneficiaryName: fallbackTitle, payorName: fallbackTitle };
  }

  logStep("Using default advertiser identity", { userId });
  return defaultIdentity;
}

async function markPublicationState(
  supabaseClient: SupabaseClient,
  adId: string,
  platform: PublishingPlatform,
  status:
    | "pending"
    | "publishing"
    | "published"
    | "failed"
    | "paused"
    | "expired",
  extras?: {
    metadata?: Record<string, unknown> | null;
    error?: string | null;
    objective?: CampaignObjective | null;
  },
) {
  const payload: Record<string, unknown> = {
    ad_id: adId,
    platform,
    status,
    updated_at: new Date().toISOString(),
  };
  if (extras?.metadata !== undefined) {
    payload.metadata = extras.metadata ?? null;
  }
  if (extras?.error !== undefined) {
    payload.error_message = extras.error;
  }
  if (extras?.objective) {
    payload.objective = extras.objective;
  }
  if (status === "published") {
    payload.published_at = new Date().toISOString();
  } else {
    payload.published_at = null;
  }

  await supabaseClient
    .from("ad_platform_publications")
    .upsert(payload, { onConflict: "ad_id,platform" });
}

function appendFailureMetadata(
  platform: PublishingPlatform,
  base: Record<string, unknown> | undefined,
  message: string,
  details?: unknown,
): Record<string, unknown> {
  return {
    ...(base ?? {}),
    ...asPublicationErrorMetadata(platform, message, details),
  };
}

const parseWalletAdjustmentResult = (
  data: unknown,
): WalletAdjustmentResult | null => {
  const coerce = (value: unknown): WalletAdjustmentResult | null => {
    if (!value || typeof value !== "object") return null;
    const row = value as Record<string, unknown>;
    return {
      wallet_id: String(row.wallet_id ?? ""),
      user_id: String(row.user_id ?? ""),
      balance: typeof row.balance === "number"
        ? row.balance
        : Number(row.balance ?? 0),
      transaction_id: typeof row.transaction_id === "string"
        ? row.transaction_id
        : null,
      applied: row.applied === true,
    };
  };

  if (Array.isArray(data)) {
    return coerce(data[0] ?? null);
  }
  return coerce(data);
};

const adjustWalletBalance = async (
  supabaseClient: SupabaseClient,
  params: {
    userId: string;
    direction: "debit" | "credit";
    amount: number;
    referenceKey: string;
    description: string;
    metadata?: Record<string, unknown>;
  },
): Promise<WalletAdjustmentResult> => {
  const { data, error } = await supabaseClient.rpc("wallet_adjust_balance", {
    p_user_id: params.userId,
    p_direction: params.direction,
    p_amount: roundCurrency(params.amount),
    p_reference_key: params.referenceKey,
    p_description: params.description,
    p_metadata: params.metadata ?? {},
  });
  if (error) throw error;

  const parsed = parseWalletAdjustmentResult(data);
  if (!parsed) {
    throw new Error("wallet_adjust_balance returned no data");
  }
  if (!Number.isFinite(parsed.balance)) {
    throw new Error("wallet_adjust_balance returned invalid balance");
  }
  return {
    ...parsed,
    balance: roundCurrency(parsed.balance),
  };
};

async function publishToGoogleAds(
  supabaseClient: SupabaseClient,
  adData: AdRecord,
  primaryMediaUrl: string | undefined,
  platformConfig: PlatformSettings | undefined,
  token: string,
  logStep: (step: string, details?: Record<string, unknown>) => void,
  credentialMode: AdsPublishingBillingMode,
  platformConnectionId?: string,
) {
  if (!primaryMediaUrl) {
    throw new Error("Google Ads requires at least one primary image.");
  }

  const keywordCandidates: string[] = [];
  if (typeof platformConfig?.keywords === "string") {
    keywordCandidates.push(...splitList(platformConfig.keywords));
  }
  if (Array.isArray(adData.services)) {
    keywordCandidates.push(
      ...adData.services.filter((value): value is string =>
        typeof value === "string"
      ),
    );
  }
  const keywords = sanitizeGoogleKeywordThemes(keywordCandidates);
  const locations = sanitizeGoogleLocations(platformConfig?.locations);

  if (!locations.length && requireLocationsForPlatform("google_ads")) {
    throw new Error("Google Ads requires at least one target location.");
  }

  const placements = sanitizeGooglePlacements(platformConfig?.placement);
  const budget = parseBudgetValue(platformConfig?.budget ?? null) ??
    parseBudgetValue(adData.budget ?? null) ??
    null;
  const startDateIso = parseDateInput(platformConfig?.startDate);
  const endDateIso = parseDateInput(platformConfig?.endDate);
  const normalizedObjective = normalizeObjective(adData.objective);

  if (!budget) {
    throw new Error("Google Ads requires a valid budget.");
  }

  const ctaUrlCandidate = (typeof platformConfig?.ctaUrl === "string" &&
      platformConfig.ctaUrl.trim().length > 0
    ? platformConfig.ctaUrl.trim()
    : undefined) ?? adData.cta_url ?? "https://example.com";

  const headers = ensureInternalCallHeaders({
    Authorization: `Bearer ${token}`,
  });

  const { data, error } = await supabaseClient.functions.invoke(
    "google-ads-integration",
    {
      headers,
      body: {
        action: "create_campaign",
        adId: adData.id,
        credentialMode,
        platformConnectionId,
        campaignData: {
          name: adData.title,
          description: adData.description,
          imageUrl: primaryMediaUrl,
          ctaText: adData.cta_text ?? "Learn More",
          ctaUrl: ctaUrlCandidate,
          budget,
          targetAudience: adData.services?.[0],
          keywords,
          locations,
          placements: placements.length ? placements : undefined,
          startDate: startDateIso,
          endDate: endDateIso,
          objective: normalizedObjective,
        },
      },
    },
  );

  if (error) throw error;
  logStep("Google Ads integration invoked", {
    adId: adData.id,
    keywordCount: keywords.length,
    locationCount: locations.length,
    placementCount: placements.length,
  });

  const integrationResult = data as {
    success?: boolean;
    error?: string | null;
  };
  if (integrationResult?.success === false && integrationResult.error) {
    throw new Error(integrationResult.error);
  }
}

async function publishToFacebookAds(
  adData: AdRecord,
  primaryMediaUrl: string | undefined,
  galleryImageUrl: string | undefined,
  primaryVideoUrl: string | undefined,
  thumbnailUrl: string | undefined,
  imageUrls: string[],
  videoUrls: string[],
  supabaseClient: SupabaseClient,
  logStep: (step: string, details?: Record<string, unknown>) => void,
  token: string,
  budget: number,
  advertiserIdentity: AdvertiserIdentity,
  platformConfig: PlatformSettings | undefined,
  credentialMode: AdsPublishingBillingMode,
  platformConnectionId?: string,
  connectionMetadata?: ConnectionMetadata,
) {
  const objective = resolveMetaObjective(adData.objective);
  const platformConfigSnapshot = sanitizePlatformConfigSnapshot(platformConfig);
  try {
    // Call Facebook Ads integration
    const headers = ensureInternalCallHeaders({
      Authorization: `Bearer ${token}`,
    });
    const minAge = parseOptionalNumber(platformConfig?.minAge);
    const maxAge = parseOptionalNumber(platformConfig?.maxAge);
    const locations = splitList(platformConfig?.locations);
    const rawInterests = splitList(platformConfig?.interests);
    const cleanedAudience = platformConfig?.audience?.trim();
    const audienceFromServices =
      Array.isArray(adData.services) && adData.services.length > 0
        ? adData.services[0]
        : undefined;
    const audienceCandidate = (cleanedAudience && cleanedAudience.length > 0
      ? cleanedAudience
      : undefined) ||
      (rawInterests[0] ?? undefined) ||
      (typeof audienceFromServices === "string" &&
          audienceFromServices.trim().length > 0
        ? audienceFromServices.trim()
        : undefined);

    const interestList = Array.from(new Set(rawInterests));
    if (audienceCandidate && interestList.length === 0) {
      interestList.push(audienceCandidate);
    }

    const placementValues = splitList(platformConfig?.placement);
    let placement = [...FACEBOOK_FALLBACK_POSITIONS];
    if (placementValues.length > 0) {
      const mappedPlacement = mapPlacementToPositions(
        "facebook_ads",
        platformConfig?.placement,
      );
      if (mappedPlacement.length > 0) {
        placement = mappedPlacement;
      }
    }

    const gender =
      platformConfig?.gender === "male" || platformConfig?.gender === "female"
        ? platformConfig.gender
        : platformConfig?.gender === "all"
        ? "all"
        : undefined;

    const startDateIso = parseDateInput(platformConfig?.startDate);
    const endDateIso = parseDateInput(platformConfig?.endDate);

    const targetingRequest: TargetingRequestDetails = {
      audience: cleanedAudience && cleanedAudience.length > 0
        ? cleanedAudience
        : null,
      derivedAudience: audienceCandidate ?? null,
      locations,
      placement,
      rawPlacement: placementValues,
      interests: interestList,
      minAge: typeof minAge === "number" ? minAge : null,
      maxAge: typeof maxAge === "number" ? maxAge : null,
      gender,
      startDate: startDateIso ?? null,
      endDate: endDateIso ?? null,
    };

    const facebookCampaignPayload = {
      name: adData.title,
      description: adData.description,
      imageUrl: primaryMediaUrl,
      galleryImageUrl: galleryImageUrl ?? primaryMediaUrl,
      videoUrl: primaryVideoUrl ?? undefined,
      imageUrls,
      videoUrls,
      thumbnailUrl: thumbnailUrl ?? galleryImageUrl ?? undefined,
      mediaType: primaryVideoUrl ? "video" : "image",
      ctaText: adData.cta_text,
      ctaUrl: adData.cta_url,
      budget: budget,
      targetAudience: audienceCandidate,
      interests: interestList,
      placement,
      locations: locations.length > 0 ? locations : undefined,
      minAge,
      maxAge,
      gender,
      startDate: startDateIso,
      endDate: endDateIso,
      audienceDescription: cleanedAudience && cleanedAudience.length > 0
        ? cleanedAudience
        : undefined,
      targetingRequest,
      beneficiaryName: advertiserIdentity.beneficiaryName,
      payorName: advertiserIdentity.payorName,
      objective,
    };
    const { data, error } = await supabaseClient.functions.invoke(
      "facebook-ads-integration",
      {
        headers,
        body: {
          action: "create_campaign",
          adId: adData.id,
          platform: "facebook_ads",
          credentialMode,
          platformConnectionId,
          campaignData: facebookCampaignPayload,
        },
      },
    );

    if (error) {
      throw new Error(
        await extractInvokeErrorMessage(
          error,
          "Facebook Ads integration request failed",
        ),
      );
    }

    // Update publication with result
    const integrationTargeting =
      (data.data as Record<string, unknown> | undefined)?.targeting;
    const metadataTargeting = {
      requested: targetingRequest,
      applied: (integrationTargeting as Record<string, unknown> | undefined)
        ?.applied ?? {
        minAge,
        maxAge,
        locations,
        placement,
        interests: interestList,
        gender,
        startDate: startDateIso,
        endDate: endDateIso,
      },
    };

    const baseMetadata: Record<string, unknown> = {
      ...data.data,
      ...connectionMetadata,
      image_url: primaryMediaUrl,
      objective,
      platform_config_snapshot: platformConfigSnapshot,
      gallery_image_url: galleryImageUrl ?? null,
      video_url: primaryVideoUrl ?? null,
      thumbnail_url: thumbnailUrl ?? null,
      media_type: primaryVideoUrl ? "video" : "image",
      targeting: metadataTargeting,
    };

    const updateData: Record<string, unknown> = {
      status: data.success ? "published" : "failed",
      platform_ad_id: data.data?.adId,
      platform_campaign_id: data.data?.campaignId,
      error_message: data.error || null,
      metadata: data.success
        ? baseMetadata
        : appendFailureMetadata(
          "facebook_ads",
          baseMetadata,
          data.error || "",
          data.data,
        ),
    };

    if (data.success) {
      updateData.published_at = new Date().toISOString();
    }

    await supabaseClient
      .from("ad_platform_publications")
      .update(updateData)
      .eq("ad_id", adData.id)
      .eq("platform", "facebook_ads");

    if (!data.success) {
      throw new Error(data.error || "Facebook Ads integration returned failure");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logStep("Facebook Ads publish failed", { adId: adData.id, error: message });
    await supabaseClient
      .from("ad_platform_publications")
      .update({
        status: "failed",
        error_message: message,
        metadata: appendFailureMetadata(
          "facebook_ads",
          {
            ...connectionMetadata,
            image_url: primaryMediaUrl,
            objective,
            platform_config_snapshot: platformConfigSnapshot,
            gallery_image_url: galleryImageUrl ?? null,
            video_url: primaryVideoUrl ?? null,
            thumbnail_url: thumbnailUrl ?? null,
            media_type: primaryVideoUrl ? "video" : "image",
          },
          message,
        ),
      })
      .eq("ad_id", adData.id)
      .eq("platform", "facebook_ads");
    throw new Error(message);
  }
}

async function publishToInstagramAds(
  adData: AdRecord,
  primaryMediaUrl: string | undefined,
  galleryImageUrl: string | undefined,
  primaryVideoUrl: string | undefined,
  thumbnailUrl: string | undefined,
  imageUrls: string[],
  videoUrls: string[],
  supabaseClient: SupabaseClient,
  logStep: (step: string, details?: Record<string, unknown>) => void,
  token: string,
  budget: number,
  advertiserIdentity: AdvertiserIdentity,
  platformConfig: PlatformSettings | undefined,
  credentialMode: AdsPublishingBillingMode,
  platformConnectionId?: string,
  connectionMetadata?: ConnectionMetadata,
) {
  const objective = resolveMetaObjective(adData.objective);
  const platformConfigSnapshot = sanitizePlatformConfigSnapshot(platformConfig);
  try {
    // Call Facebook Ads integration for Instagram (same API)
    const headers = ensureInternalCallHeaders({
      Authorization: `Bearer ${token}`,
    });
    const minAge = parseOptionalNumber(platformConfig?.minAge);
    const maxAge = parseOptionalNumber(platformConfig?.maxAge);
    const locations = splitList(platformConfig?.locations);
    const rawInterests = splitList(platformConfig?.interests);
    const cleanedAudience = platformConfig?.audience?.trim();
    const audienceFromServices =
      Array.isArray(adData.services) && adData.services.length > 0
        ? adData.services[0]
        : undefined;
    const audienceCandidate = (cleanedAudience && cleanedAudience.length > 0
      ? cleanedAudience
      : undefined) ||
      (rawInterests[0] ?? undefined) ||
      (typeof audienceFromServices === "string" &&
          audienceFromServices.trim().length > 0
        ? audienceFromServices.trim()
        : undefined);

    const interestList = Array.from(new Set(rawInterests));
    if (audienceCandidate && interestList.length === 0) {
      interestList.push(audienceCandidate);
    }

    const placementValues = splitList(platformConfig?.placement);
    let placement = ["instagram_feed", "instagram_story"];
    if (placementValues.length > 0) {
      const mappedPlacement = mapPlacementToPositions(
        "instagram_ads",
        platformConfig?.placement,
      );
      if (mappedPlacement.length > 0) {
        placement = mappedPlacement;
      }
    }

    const gender =
      platformConfig?.gender === "male" || platformConfig?.gender === "female"
        ? platformConfig.gender
        : platformConfig?.gender === "all"
        ? "all"
        : undefined;

    const startDateIso = parseDateInput(platformConfig?.startDate);
    const endDateIso = parseDateInput(platformConfig?.endDate);

    const targetingRequest: TargetingRequestDetails = {
      audience: cleanedAudience && cleanedAudience.length > 0
        ? cleanedAudience
        : null,
      derivedAudience: audienceCandidate ?? null,
      locations,
      placement,
      rawPlacement: placementValues,
      interests: interestList,
      minAge: typeof minAge === "number" ? minAge : null,
      maxAge: typeof maxAge === "number" ? maxAge : null,
      gender,
      startDate: startDateIso ?? null,
      endDate: endDateIso ?? null,
    };

    const instagramCampaignPayload = {
      name: adData.title,
      description: adData.description,
      imageUrl: primaryMediaUrl,
      galleryImageUrl: galleryImageUrl ?? primaryMediaUrl,
      videoUrl: primaryVideoUrl ?? undefined,
      imageUrls,
      videoUrls,
      thumbnailUrl: thumbnailUrl ?? galleryImageUrl ?? undefined,
      mediaType: primaryVideoUrl ? "video" : "image",
      ctaText: adData.cta_text,
      ctaUrl: adData.cta_url,
      budget: budget,
      targetAudience: audienceCandidate,
      interests: interestList,
      placement,
      locations: locations.length > 0 ? locations : undefined,
      minAge,
      maxAge,
      gender,
      startDate: startDateIso,
      endDate: endDateIso,
      audienceDescription: cleanedAudience && cleanedAudience.length > 0
        ? cleanedAudience
        : undefined,
      targetingRequest,
      beneficiaryName: advertiserIdentity.beneficiaryName,
      payorName: advertiserIdentity.payorName,
      objective,
    };
    const { data, error } = await supabaseClient.functions.invoke(
      "facebook-ads-integration",
      {
        headers,
        body: {
          action: "create_campaign",
          adId: adData.id,
          platform: "instagram_ads",
          credentialMode,
          platformConnectionId,
          campaignData: instagramCampaignPayload,
        },
      },
    );

    if (error) {
      throw new Error(
        await extractInvokeErrorMessage(
          error,
          "Instagram Ads integration request failed",
        ),
      );
    }

    // Update publication with result
    const integrationTargeting =
      (data.data as Record<string, unknown> | undefined)?.targeting;
    const metadataTargeting = {
      requested: targetingRequest,
      applied: (integrationTargeting as Record<string, unknown> | undefined)
        ?.applied ?? {
        minAge,
        maxAge,
        locations,
        placement,
        interests: interestList,
        gender,
        startDate: startDateIso,
        endDate: endDateIso,
      },
    };

    const baseMetadata: Record<string, unknown> = {
      ...data.data,
      ...connectionMetadata,
      image_url: primaryMediaUrl,
      objective,
      platform_config_snapshot: platformConfigSnapshot,
      gallery_image_url: galleryImageUrl ?? null,
      video_url: primaryVideoUrl ?? null,
      thumbnail_url: thumbnailUrl ?? null,
      media_type: primaryVideoUrl ? "video" : "image",
      targeting: metadataTargeting,
    };

    const updateData: Record<string, unknown> = {
      status: data.success ? "published" : "failed",
      platform_ad_id: data.data?.adId,
      platform_campaign_id: data.data?.campaignId,
      error_message: data.error || null,
      metadata: data.success
        ? baseMetadata
        : appendFailureMetadata(
          "instagram_ads",
          baseMetadata,
          data.error || "",
          data.data,
        ),
    };

    if (data.success) {
      updateData.published_at = new Date().toISOString();
    }

    await supabaseClient
      .from("ad_platform_publications")
      .update(updateData)
      .eq("ad_id", adData.id)
      .eq("platform", "instagram_ads");

    if (!data.success) {
      throw new Error(data.error || "Instagram Ads integration returned failure");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logStep("Instagram Ads publish failed", {
      adId: adData.id,
      error: message,
    });
    await supabaseClient
      .from("ad_platform_publications")
      .update({
        status: "failed",
        error_message: message,
        metadata: appendFailureMetadata(
          "instagram_ads",
          {
            ...connectionMetadata,
            image_url: primaryMediaUrl,
            objective,
            platform_config_snapshot: platformConfigSnapshot,
            gallery_image_url: galleryImageUrl ?? null,
            video_url: primaryVideoUrl ?? null,
            thumbnail_url: thumbnailUrl ?? null,
            media_type: primaryVideoUrl ? "video" : "image",
          },
          message,
        ),
      })
      .eq("ad_id", adData.id)
      .eq("platform", "instagram_ads");
    throw new Error(message);
  }
}

async function publishToTikTokAds(
  adData: AdRecord,
  primaryMediaUrl: string | undefined,
  galleryImageUrl: string | undefined,
  primaryVideoUrl: string | undefined,
  thumbnailUrl: string | undefined,
  tiktokThumbnailUrl: string | undefined,
  videoAspectRatio: string | undefined,
  supabaseClient: SupabaseClient,
  logStep: (step: string, details?: Record<string, unknown>) => void,
  token: string,
  budget: number,
  platformConfig?: PlatformSettings,
  credentialMode?: AdsPublishingBillingMode,
  platformConnectionId?: string,
  connectionMetadata?: ConnectionMetadata,
) {
  let budgetInGBP = budget;
  const creativeIsVideo = Boolean(primaryVideoUrl);
  const derivedThumbnail = tiktokThumbnailUrl ?? thumbnailUrl ??
    galleryImageUrl ??
    primaryMediaUrl ?? undefined;
  let targeting:
    | TikTokTargetingDraft
    | undefined;
  let targetingMetadata:
    | {
      requested: TikTokTargetingDraft | undefined;
      applied: TikTokTargetingDraft | undefined;
    }
    | undefined;
  const normalizedObjective = normalizeObjective(adData.objective);
  const platformConfigSnapshot = sanitizePlatformConfigSnapshot(platformConfig);
  try {
    targeting = buildTikTokTargeting(platformConfig);
    const schedule = buildTikTokSchedule(platformConfig);
    const optimization = buildTikTokOptimization(
      normalizedObjective,
      platformConfig,
    );
    budgetInGBP = await convertBudgetToGBP(
      supabaseClient,
      budget,
      adData.currency_used,
      logStep,
    );
    targetingMetadata = {
      requested: targeting,
      applied: targeting,
    };
    const tiktokCtaUrlCandidate =
      (typeof platformConfig?.ctaUrl === "string" &&
          platformConfig.ctaUrl.trim().length > 0
        ? platformConfig.ctaUrl.trim()
        : undefined) ?? adData.cta_url ?? "https://www.example.com";
    const tiktokDescription = adData.description.trim().length > 0
      ? adData.description
      : adData.title;

    // Call TikTok Ads integration
    const headers = ensureInternalCallHeaders({
      Authorization: `Bearer ${token}`,
    });
    const { data, error } = await supabaseClient.functions.invoke(
      "tiktok-ads-integration",
      {
        headers,
        body: {
          action: "create_campaign",
          adId: adData.id,
          credentialMode,
          platformConnectionId,
          campaignData: {
            name: adData.title,
            description: tiktokDescription,
            ctaText: adData.cta_text ?? undefined,
            ctaUrl: tiktokCtaUrlCandidate,
            budget: budgetInGBP,
            budgetMode: "BUDGET_MODE_DAY",
            targetAudience: adData.services?.[0],
            externalReference: adData.id,
            creative: {
              type: creativeIsVideo ? "VIDEO" : "IMAGE",
              imageUrl: primaryMediaUrl ?? undefined,
              videoUrl: primaryVideoUrl ?? undefined,
              thumbnailUrl: derivedThumbnail,
              videoAspectRatio: creativeIsVideo
                ? (videoAspectRatio ?? undefined)
                : undefined,
            },
            targeting,
            schedule,
            optimization,
            objective: normalizedObjective,
          },
        },
      },
    );

    if (error) throw error;

    // Update publication with result
    const baseMetadata: Record<string, unknown> = {
      ...data.data,
      ...connectionMetadata,
      image_url: primaryMediaUrl,
      objective: normalizedObjective,
      platform_config_snapshot: platformConfigSnapshot,
      budget_original: budget,
      budget_gbp: budgetInGBP,
      budget_currency: "GBP",
      gallery_image_url: galleryImageUrl ?? null,
      video_url: primaryVideoUrl ?? null,
      thumbnail_url: derivedThumbnail ?? null,
      media_type: primaryVideoUrl ? "video" : "image",
      video_aspect_ratio: videoAspectRatio ?? null,
      ...(targetingMetadata ? { targeting: targetingMetadata } : {}),
    };

    const updateData: Record<string, unknown> = {
      status: data.success ? "published" : "failed",
      platform_ad_id: data.data?.adId,
      platform_campaign_id: data.data?.campaignId,
      error_message: data.error || null,
      metadata: data.success
        ? baseMetadata
        : appendFailureMetadata(
          "tiktok_ads",
          baseMetadata,
          data.error || "",
          data.data,
        ),
    };

    if (data.success) {
      updateData.published_at = new Date().toISOString();
    }

    await supabaseClient
      .from("ad_platform_publications")
      .update(updateData)
      .eq("ad_id", adData.id)
      .eq("platform", "tiktok_ads");

    if (!data.success) {
      throw new Error(data.error || "TikTok Ads integration returned failure");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logStep("TikTok Ads publish failed", { adId: adData.id, error: message });
    await supabaseClient
      .from("ad_platform_publications")
      .update({
        status: "failed",
        error_message: message,
        metadata: appendFailureMetadata(
          "tiktok_ads",
          {
            ...connectionMetadata,
            image_url: primaryMediaUrl,
            objective: normalizedObjective,
            platform_config_snapshot: platformConfigSnapshot,
            budget_original: budget,
            budget_gbp: budgetInGBP,
            budget_currency: "GBP",
            gallery_image_url: galleryImageUrl ?? null,
            video_url: primaryVideoUrl ?? null,
            thumbnail_url: derivedThumbnail ?? null,
            media_type: primaryVideoUrl ? "video" : "image",
            video_aspect_ratio: videoAspectRatio ?? null,
            ...(targetingMetadata ? { targeting: targetingMetadata } : {}),
          },
          message,
        ),
      })
      .eq("ad_id", adData.id)
      .eq("platform", "tiktok_ads");
    throw new Error(message);
  }
}

async function publishToYouTubeAds(
  adData: AdRecord,
  primaryMediaUrl: string | undefined,
  _galleryImageUrl: string | undefined,
  primaryVideoUrl: string | undefined,
  supabaseClient: SupabaseClient,
  logStep: (step: string, details?: Record<string, unknown>) => void,
  token: string,
  budget: number,
  platformConfig?: PlatformSettings,
  credentialMode?: AdsPublishingBillingMode,
  platformConnectionId?: string,
  connectionMetadata?: ConnectionMetadata,
) {
  const normalizedObjective = normalizeObjective(adData.objective);
  const platformConfigSnapshot = sanitizePlatformConfigSnapshot(platformConfig);
  const keywordCandidates: string[] = [];
  if (typeof platformConfig?.keywords === "string") {
    keywordCandidates.push(...splitList(platformConfig.keywords));
  }
  if (Array.isArray(adData.services)) {
    keywordCandidates.push(
      ...adData.services.filter((value): value is string =>
        typeof value === "string"
      ),
    );
  }
  const keywords = sanitizeGoogleKeywordThemes(keywordCandidates);
  const locations = sanitizeGoogleLocations(platformConfig?.locations);
  const placements = sanitizeYouTubePlacements(platformConfig?.placement);
  const startDateIso = parseDateInput(platformConfig?.startDate);
  const endDateIso = parseDateInput(platformConfig?.endDate);
  const ctaUrlCandidate = (typeof platformConfig?.ctaUrl === "string" &&
      platformConfig.ctaUrl.trim().length > 0
    ? platformConfig.ctaUrl.trim()
    : undefined) ?? adData.cta_url ?? "https://example.com";

  try {
    // Call YouTube Ads integration
    const headers = ensureInternalCallHeaders({
      Authorization: `Bearer ${token}`,
    });
    const { data, error } = await supabaseClient.functions.invoke(
      "youtube-ads-integration",
      {
        headers,
        body: {
          action: "create_campaign",
          adId: adData.id,
          credentialMode,
          platformConnectionId,
          campaignData: {
            name: adData.title,
            description: adData.description,
            imageUrl: primaryMediaUrl,
            videoUrl: primaryVideoUrl ?? undefined,
            ctaText: adData.cta_text,
            ctaUrl: ctaUrlCandidate,
            budget: budget,
            targetAudience: adData.services?.[0],
            keywords,
            locations,
            placements: placements.length ? placements : undefined,
            startDate: startDateIso,
            endDate: endDateIso,
            objective: normalizedObjective,
          },
        },
      },
    );

    if (error) {
      throw new Error(
        await extractInvokeErrorMessage(
          error,
          "YouTube Ads integration request failed",
        ),
      );
    }
    logStep("YouTube Ads integration invoked", {
      adId: adData.id,
      keywordCount: keywords.length,
      locationCount: locations.length,
      placementCount: placements.length,
    });

    // Update publication with result
    const baseMetadata: Record<string, unknown> = {
      ...data.data,
      ...connectionMetadata,
      image_url: primaryMediaUrl,
      video_url: primaryVideoUrl ?? null,
      objective: normalizedObjective,
      platform_config_snapshot: platformConfigSnapshot,
    };

    const updateData: Record<string, unknown> = {
      status: data.success ? "published" : "failed",
      platform_ad_id: data.data?.adId,
      platform_campaign_id: data.data?.campaignId,
      error_message: data.error || null,
      metadata: data.success
        ? baseMetadata
        : appendFailureMetadata(
          "youtube_ads",
          baseMetadata,
          data.error || "",
          data.data,
        ),
    };

    if (data.success) {
      updateData.published_at = new Date().toISOString();
    }

    await supabaseClient
      .from("ad_platform_publications")
      .update(updateData)
      .eq("ad_id", adData.id)
      .eq("platform", "youtube_ads");

    if (!data.success) {
      throw new Error(data.error || "YouTube Ads integration returned failure");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logStep("YouTube Ads publish failed", { adId: adData.id, error: message });
    await supabaseClient
      .from("ad_platform_publications")
      .update({
        status: "failed",
        error_message: message,
        metadata: appendFailureMetadata(
          "youtube_ads",
          {
            ...connectionMetadata,
            image_url: primaryMediaUrl,
            video_url: primaryVideoUrl ?? null,
            objective: normalizedObjective,
            platform_config_snapshot: platformConfigSnapshot,
          },
          message,
        ),
      })
      .eq("ad_id", adData.id)
      .eq("platform", "youtube_ads");
  }
}

const publishToPlatformsScaffolding = {
  logger,
  getCorsHeaders,
  serve,
  createClient,
  isPublishingPlatform,
  requireLocationsForPlatform,
  requireKeywordsForPlatform,
  mapPlacementToPositions,
  resolveAdvertiserIdentity,
  sanitizeGoogleKeywordThemes,
  sanitizeGoogleLocations,
  sanitizeGooglePlacements,
  sanitizeYouTubePlacements,
  parseBudgetValue,
  FACEBOOK_PLACEMENT_MAP,
  INSTAGRAM_PLACEMENT_MAP,
  INSTAGRAM_FALLBACK_POSITIONS,
  extractStoragePathFromUrl,
  resolveAdMediaAssets,
  markPublicationState,
  publishToGoogleAds,
  publishToFacebookAds,
  publishToInstagramAds,
  publishToTikTokAds,
  publishToYouTubeAds,
};
void publishToPlatformsScaffolding;

const jsonResponse = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

const sanitizeErrorMessage = (value: unknown) => {
  if (typeof value !== "string") {
    return value;
  }
  return value.replace(/sk_(?:live|test)_[A-Za-z0-9]+/gi, "[redacted]");
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const extractErrorMessage = (
  error: unknown,
  fallback = "Unexpected error",
): string => {
  if (typeof error === "string" && error.trim().length > 0) {
    return String(sanitizeErrorMessage(error.trim()));
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return String(sanitizeErrorMessage(error.message.trim()));
  }
  if (isRecord(error)) {
    const messageCandidate = [error.message, error.error, error.details].find(
      (value) => typeof value === "string" && value.trim().length > 0,
    );
    if (typeof messageCandidate === "string") {
      return String(sanitizeErrorMessage(messageCandidate.trim()));
    }
  }
  return fallback;
};

const parseInvokeBodyMessage = (bodyText: string | null): string | null => {
  if (!bodyText) return null;
  const trimmed = bodyText.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === "string") {
      return parsed;
    }
    if (isRecord(parsed)) {
      const messageCandidates = [
        parsed.error,
        parsed.message,
        parsed.details,
      ];
      for (const candidate of messageCandidates) {
        if (typeof candidate === "string" && candidate.trim().length > 0) {
          return candidate.trim();
        }
      }
    }
  } catch {
    if (!/^<!doctype|^<html/i.test(trimmed)) {
      return trimmed.slice(0, 800);
    }
  }
  return null;
};

const extractInvokeErrorMessage = async (
  error: unknown,
  fallback: string,
): Promise<string> => {
  if (!error) return fallback;
  if (typeof error === "string" && error.trim().length > 0) return error.trim();

  let genericMessage: string | null = null;
  if (error instanceof Error && error.message) {
    genericMessage = error.message.trim();
  }

  if (isRecord(error)) {
    if (typeof error.message === "string" && error.message.trim().length > 0) {
      genericMessage = error.message.trim();
    }
    if (typeof error.error === "string" && error.error.trim().length > 0) {
      return error.error.trim();
    }

    const context = error.context;
    if (isRecord(context)) {
      const status = typeof context.status === "number" ? context.status : null;
      let bodyMessage: string | null = null;

      if (typeof context.text === "function") {
        try {
          const raw = await (context.text as () => Promise<string>)();
          bodyMessage = parseInvokeBodyMessage(raw);
        } catch {
          bodyMessage = null;
        }
      }

      if (!bodyMessage && typeof context.json === "function") {
        try {
          const jsonValue = await (context.json as () => Promise<unknown>)();
          bodyMessage = parseInvokeBodyMessage(JSON.stringify(jsonValue));
        } catch {
          bodyMessage = null;
        }
      }

      if (bodyMessage) {
        return status ? `${bodyMessage} (status ${status})` : bodyMessage;
      }
      if (status && genericMessage) {
        return `${genericMessage} (status ${status})`;
      }
    }
  }

  if (
    genericMessage &&
    genericMessage !== "Edge Function returned a non-2xx status code"
  ) {
    return genericMessage;
  }
  return genericMessage ?? fallback;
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

  let walletBillingRuntime: WalletBillingRuntime | null = null;
  let refundSupabaseClient: SupabaseClient | null = null;
  let refundUserId: string | null = null;
  let refundAdId: string | null = null;
  let refundPublishAttemptId: string | null = null;
  let refundBillingMode: AdsPublishingBillingMode = "connected_account";

  try {
    let payload: {
      adId?: string;
      userId?: string;
      platforms?: string[];
      platformConfigs?: Record<string, PlatformSettings>;
      platformConnectionIds?: Record<string, string>;
      duration?: number;
    };

    try {
      payload = await req.json();
    } catch {
      return jsonResponse(400, { error: "Invalid JSON payload" }, corsHeaders);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      logger.error("publish-to-platforms missing Supabase configuration");
      return jsonResponse(500, { error: "Service misconfigured" }, corsHeaders);
    }

    if (typeof payload.adId !== "string" || !payload.adId.trim()) {
      return jsonResponse(400, { error: "adId is required" }, corsHeaders);
    }

    if (!Array.isArray(payload.platforms) || payload.platforms.length === 0) {
      return jsonResponse(400, {
        error: "Select at least one platform to publish",
      }, corsHeaders);
    }

    const normalizedPlatforms = Array.from(
      new Set(
        payload.platforms.filter((platform): platform is PublishingPlatform =>
          isPublishingPlatform(platform)
        ),
      ),
    );

    if (!normalizedPlatforms.length) {
      return jsonResponse(400, {
        error: "No supported platforms were provided",
      }, corsHeaders);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });
    refundSupabaseClient = supabaseAdmin;

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    const isServiceRoleRequest = Boolean(serviceRoleKey) &&
      token === serviceRoleKey;
    let requesterUserId =
      typeof payload.userId === "string" && payload.userId.trim().length > 0
        ? payload.userId
        : undefined;

    if (!isServiceRoleRequest) {
      if (!authHeader) {
        return jsonResponse(
          401,
          { error: "Authorization header missing" },
          corsHeaders,
        );
      }
      if (!anonKey) {
        return jsonResponse(500, {
          error: "Missing anon key for user validation",
        }, corsHeaders);
      }

      const supabaseUser = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });

      const {
        data: userData,
        error: userError,
      } = await supabaseUser.auth.getUser();

      if (userError || !userData?.user) {
        return jsonResponse(401, { error: "Unauthorized" }, corsHeaders);
      }

      requesterUserId = userData.user.id;
    }

    const forwardToken = token || serviceRoleKey;
    const logStep = (step: string, details?: Record<string, unknown>) => {
      logger.info("[publish-to-platforms]", {
        adId: payload.adId,
        step,
        ...(details ?? {}),
      });
    };

    const { data: adRecord, error: adError } = await supabaseAdmin
      .from("ads")
      .select(
        `
          id,
          user_id,
          title,
          description,
          status,
          image_url,
          objective,
          cta_text,
          cta_url,
          services,
          budget,
          duration_days,
          currency_used,
          compliance_flags,
          ad_images (
            id,
            image_url,
            is_primary,
            display_order,
            media_type,
            bucket,
            mime_type,
            metadata
          )
        `,
      )
      .eq("id", payload.adId)
      .single<AdRecord>();

    if (adError || !adRecord) {
      logger.error("publish-to-platforms failed to load ad", {
        adId: payload.adId,
        adError,
      });
      return jsonResponse(404, { error: "Ad not found" }, corsHeaders);
    }

    if (
      !isServiceRoleRequest && requesterUserId &&
      adRecord.user_id !== requesterUserId
    ) {
      return jsonResponse(403, { error: "Forbidden" }, corsHeaders);
    }

    // Approval rule: only an approved ad may be published by a client.
    // Administrators and Adverteese's own system calls are exempt.
    if (!isServiceRoleRequest) {
      const { data: requesterProfile } = await supabaseAdmin
        .from("profiles")
        .select("role")
        .eq("user_id", requesterUserId)
        .maybeSingle();
      const requesterIsAdmin = requesterProfile?.role === "admin";
      if (!requesterIsAdmin && adRecord.status !== "approved") {
        return jsonResponse(
          403,
          { error: "This ad must be approved before it can be published." },
          corsHeaders,
        );
      }
    }
    refundUserId = adRecord.user_id;
    refundAdId = adRecord.id;

    // Every published website link is labelled so Adverteese's own results
    // are never guesswork. Only normal web links are changed.
    const shouldTagLinks = true;

    const billingResolution = await resolvePublishingBillingMode(
      supabaseAdmin,
      adRecord.user_id,
    );
    const billingMode = billingResolution.mode;

    const connectionOwnerId = requesterUserId ?? adRecord.user_id;
    const billingSelect =
      "id, platform, status, is_default, billing_status, account_id, provider_account_id, account_name, access_token, refresh_token";
    const legacySelect =
      "id, platform, status, is_default, account_id, provider_account_id, account_name, access_token, refresh_token";
    const loadUserConnections = async (selectColumns: string) =>
      await supabaseAdmin
        .from("user_platform_connections")
        .select(selectColumns)
        .eq("user_id", connectionOwnerId);
    const isMissingBillingColumnError = (error: unknown): boolean => {
      if (!error || typeof error !== "object") return false;
      const maybeCode = "code" in error ? String(error.code ?? "") : "";
      const maybeMessage = "message" in error ? String(error.message ?? "") : "";
      if (maybeCode === "42703") return true;
      return /billing_status/i.test(maybeMessage);
    };

    let connectedRows: PlatformConnectionRow[] = [];
    if (billingMode === "connected_account") {
      let { data: userConnectionsRaw, error: userConnectionsError } =
        await loadUserConnections(billingSelect);
      if (
        userConnectionsError &&
        isMissingBillingColumnError(userConnectionsError)
      ) {
        logger.warn(
          "publish-to-platforms missing billing_status column; falling back to legacy connection query",
          {
            userId: connectionOwnerId,
            code: (userConnectionsError as { code?: string }).code,
          },
        );
        const fallback = await loadUserConnections(legacySelect);
        userConnectionsRaw = fallback.data;
        userConnectionsError = fallback.error;
      }

      if (userConnectionsError) {
        logger.error(
          "publish-to-platforms failed to load user platform connections",
          {
            userId: connectionOwnerId,
            error: userConnectionsError,
          },
        );
        return jsonResponse(500, {
          error: "Unable to verify social platform connections",
        }, corsHeaders);
      }

      const userConnections: PlatformConnectionRow[] = (
        (userConnectionsRaw ?? []) as unknown as Array<Record<string, unknown>>
      ).map((row) => ({
        id: String(row.id ?? ""),
        platform: String(row.platform ?? "") as PublishingPlatform,
        status: String(row.status ?? ""),
        is_default: Boolean(row.is_default),
        billing_status: (row.billing_status ??
          null) as PlatformConnectionRow["billing_status"],
        account_id: typeof row.account_id === "string" ? row.account_id : null,
        provider_account_id: typeof row.provider_account_id === "string"
          ? row.provider_account_id
          : null,
        account_name: typeof row.account_name === "string"
          ? row.account_name
          : null,
        access_token: typeof row.access_token === "string"
          ? row.access_token
          : null,
        refresh_token: typeof row.refresh_token === "string"
          ? row.refresh_token
          : null,
      }));

      connectedRows = (userConnections ?? [])
        .filter((row): row is PlatformConnectionRow =>
          isPublishingPlatform(row.platform) && row.status === "connected"
        );
    }

    const requestedConnectionIds: Partial<Record<PublishingPlatform, string>> =
      {};
    if (
      billingMode === "connected_account" &&
      payload.platformConnectionIds &&
      typeof payload.platformConnectionIds === "object"
    ) {
      for (const [key, value] of Object.entries(payload.platformConnectionIds)) {
        if (isPublishingPlatform(key) && typeof value === "string" && value.trim()) {
          requestedConnectionIds[key] = value.trim();
        }
      }
    }

    const selectedConnectionByPlatform = new Map<
      PublishingPlatform,
      PlatformConnectionRow
    >();
    const missingPlatforms: PublishingPlatform[] = [];
    const missingPlatformDetails: Array<{
      platform: PublishingPlatform;
      reason: "no_connected_account" | "default_required";
      connectedCount: number;
    }> = [];
    const mismatchPlatforms: PublishingPlatform[] = [];
    const notBillablePlatforms: Array<{
      platform: PublishingPlatform;
      billingStatus: string | null;
    }> = [];
    const enforceConnectedBilling = isConnectedAccountBillingEnabled();

    if (billingMode === "connected_account") {
      for (const platform of normalizedPlatforms) {
        const platformRows = connectedRows.filter((row) => row.platform === platform);
        const explicitConnectionId = requestedConnectionIds[platform];
        const selected = explicitConnectionId
          ? platformRows.find((row) => row.id === explicitConnectionId)
          : platformRows.find((row) => row.is_default) ??
            (platformRows.length === 1 ? platformRows[0] : undefined);

        if (explicitConnectionId && !selected) {
          mismatchPlatforms.push(platform);
          continue;
        }
        if (!selected) {
          missingPlatforms.push(platform);
          missingPlatformDetails.push({
            platform,
            reason: !explicitConnectionId && platformRows.length > 1
              ? "default_required"
              : "no_connected_account",
            connectedCount: platformRows.length,
          });
          continue;
        }
        if (enforceConnectedBilling && selected.billing_status !== "verified") {
          notBillablePlatforms.push({
            platform,
            billingStatus: selected.billing_status,
          });
          continue;
        }
        selectedConnectionByPlatform.set(platform, selected);
      }

      if (mismatchPlatforms.length > 0) {
        return jsonResponse(
          403,
          { error: "platform_connection_mismatch", mismatchPlatforms },
          corsHeaders,
        );
      }
      if (missingPlatforms.length > 0) {
        logger.info("publish-to-platforms blocked: connection required", {
          userId: connectionOwnerId,
          adId: adRecord.id,
          missingPlatforms,
          missingPlatformDetails,
          requestedPlatforms: normalizedPlatforms,
        });
        return jsonResponse(
          403,
          {
            error: "platform_connection_required",
            missingPlatforms,
            missingPlatformDetails,
          },
          corsHeaders,
        );
      }
      if (notBillablePlatforms.length > 0) {
        return jsonResponse(
          403,
          {
            error: "platform_connection_not_billable",
            notBillablePlatforms,
          },
          corsHeaders,
        );
      }
    }

    const platformConfigs: Record<string, PlatformSettings> =
      typeof payload.platformConfigs === "object" && payload.platformConfigs
        ? payload.platformConfigs
        : {};

    // Protect Adverteese's ad accounts: nobody under 18 is targeted, and ads
    // for age-restricted products wait for a person to review them.
    const ageReviewed = adRecord.compliance_flags?.age_restricted_reviewed === true;
    const widestMaxAge = Object.values(platformConfigs).reduce<number | null>(
      (widest, config) => {
        const n = Number(config?.maxAge);
        if (!Number.isFinite(n) || config?.maxAge === "" || config?.maxAge == null) return widest;
        return widest === null ? n : Math.max(widest, n);
      },
      null,
    );
    const ageCheck = checkAgeSafety({
      title: adRecord.title,
      description: adRecord.description,
      services: adRecord.services,
      maxAge: widestMaxAge,
      reviewed: ageReviewed,
    });
    if (ageCheck.blocked) {
      logger.warn("publish-to-platforms blocked by age safety check", {
        adId: adRecord.id,
        matchedTerms: ageCheck.matchedTerms,
      });
      return jsonResponse(
        422,
        {
          error: ageCheck.reason ?? "This ad needs a review before it can be published.",
          code: "age_review_required",
        },
        corsHeaders,
      );
    }

    const { data: platformConfigurationRows } = await supabaseAdmin
      .from("platform_configurations")
      .select("platform, enabled");

    const platformEnablement = new Map<string, boolean>();
    for (const row of platformConfigurationRows ?? []) {
      platformEnablement.set(row.platform, Boolean(row.enabled));
    }

    const estimatedChargeByPlatform:
      Partial<Record<PublishingPlatform, number>> = {};
    const campaignDaysByPlatform:
      Partial<Record<PublishingPlatform, number>> = {};
    for (const platform of normalizedPlatforms) {
      const configCandidate = platformConfigs[platform];
      const platformConfig: PlatformSettings =
        configCandidate && typeof configCandidate === "object"
          ? { ...configCandidate }
          : {};
      const dailyBudget = parseBudgetValue(platformConfig.budget ?? null) ??
        parseBudgetValue(adRecord.budget ?? null);
      const campaignDays = resolveCampaignDays(
        platformConfig,
        adRecord.duration_days ?? null,
      );
      const estimatedCharge = dailyBudget
        ? estimatePlatformCharge(dailyBudget, campaignDays)
        : 0;
      estimatedChargeByPlatform[platform] = estimatedCharge;
      campaignDaysByPlatform[platform] = campaignDays;
    }

    const estimatedTotalCharge = roundCurrency(
      Object.values(estimatedChargeByPlatform)
        .filter((value): value is number => typeof value === "number")
        .reduce((sum, value) => sum + value, 0),
    );

    walletBillingRuntime = null;

    try {
      const planChecks: Array<{
        functionName: string;
        params: Record<string, unknown>;
      }> = [
        {
          functionName: "enforce_plan_limits_publish",
          params: {
            p_user_id: adRecord.user_id,
            p_platform_count: normalizedPlatforms.length,
          },
        },
        {
          functionName: "enforce_plan_limits",
          params: {
            p_platform_count: normalizedPlatforms.length,
            p_user_id: adRecord.user_id,
          },
        },
      ];

      let planAllowed: boolean | null = null;
      let lastPlanError: string | null = null;
      for (const check of planChecks) {
        const { data, error } = await supabaseAdmin.rpc(
          check.functionName,
          check.params,
        );
        if (!error) {
          planAllowed = data as boolean | null;
          break;
        }
        lastPlanError = error.message;
      }

      if (planAllowed === false) {
        return jsonResponse(403, {
          error: "Plan limits prevent publishing to this many platforms",
        }, corsHeaders);
      }
      if (planAllowed === null && lastPlanError) {
        logStep("Plan limit check failed", { error: lastPlanError });
      }
    } catch (error) {
      logStep("Plan limit RPC threw", { error });
    }

    const publishAttemptId = crypto.randomUUID();
    const reserveReferenceKey =
      `publish:${adRecord.id}:${publishAttemptId}:reserve`;
    refundPublishAttemptId = publishAttemptId;
    refundBillingMode = billingMode;
    if (billingMode === "platform_wallet") {
      walletBillingRuntime = {
        mode: billingMode,
        currency: "USD",
        reserveReferenceKey,
        reservedAmount: 0,
        chargedAmount: 0,
        refundedAmount: 0,
        remainingReservedAmount: 0,
        refundedByPlatform: {},
        refundReferenceByPlatform: {},
      };

      if (estimatedTotalCharge > 0) {
        try {
          await adjustWalletBalance(supabaseAdmin, {
            userId: adRecord.user_id,
            direction: "debit",
            amount: estimatedTotalCharge,
            referenceKey: reserveReferenceKey,
            description: `Reserve publish spend for ad ${adRecord.id}`,
            metadata: {
              ad_id: adRecord.id,
              publish_attempt_id: publishAttemptId,
              billing_mode: billingMode,
              platforms: normalizedPlatforms,
              type: "publish_reserve",
            },
          });
        } catch (error) {
          const message = extractErrorMessage(error);
          const normalized = message.toUpperCase();
          if (normalized.includes("INSUFFICIENT_FUNDS")) {
            const { data: walletRow } = await supabaseAdmin
              .from("ad_wallets")
              .select("balance")
              .eq("user_id", adRecord.user_id)
              .maybeSingle<{ balance?: number | null }>();
            const availableAmount = typeof walletRow?.balance === "number" &&
                Number.isFinite(walletRow.balance)
              ? roundCurrency(walletRow.balance)
              : 0;
            return jsonResponse(403, {
              error: "wallet_insufficient_funds",
              code: "WALLET_INSUFFICIENT",
              requiredAmount: estimatedTotalCharge,
              availableAmount,
              currency: "USD",
              billingMode,
            }, corsHeaders);
          }
          throw error;
        }

        walletBillingRuntime.reservedAmount = estimatedTotalCharge;
        walletBillingRuntime.remainingReservedAmount = estimatedTotalCharge;
      }
    }

    const advertiserIdentity = await resolveAdvertiserIdentity(
      supabaseAdmin,
      adRecord.user_id,
      adRecord.title,
      logStep,
    );
    const {
      primaryMediaUrl,
      galleryImageUrl,
      primaryVideoUrl,
      thumbnailUrl,
      tiktokThumbnailUrl,
      videoAspectRatio,
      imageUrls,
      videoUrls,
    } = resolveAdMediaAssets(adRecord);
    const normalizedObjective = normalizeObjective(adRecord.objective);
    const objectiveCompatibilityMode = parseObjectiveCompatibilityMode(
      Deno.env.get(OBJECTIVE_MODE_ENV_KEY),
    );

    const results: Array<Record<string, unknown>> = [];

    const refundPlatformCharge = async (
      platform: PublishingPlatform,
      amount: number,
      reason: string,
    ) => {
      if (!walletBillingRuntime || amount <= 0) return;
      const alreadyRefunded = walletBillingRuntime.refundedByPlatform[platform] ?? 0;
      if (alreadyRefunded >= amount) return;

      const refundAmount = roundCurrency(amount - alreadyRefunded);
      if (refundAmount <= 0) return;

      const refundReferenceKey =
        `publish:${adRecord.id}:${publishAttemptId}:refund:${platform}`;
      await adjustWalletBalance(supabaseAdmin, {
        userId: adRecord.user_id,
        direction: "credit",
        amount: refundAmount,
        referenceKey: refundReferenceKey,
        description:
          `Refund reserved publish spend for ${platform} (${reason})`,
        metadata: {
          ad_id: adRecord.id,
          publish_attempt_id: publishAttemptId,
          billing_mode: billingMode,
          platform,
          reason,
          type: "publish_refund",
        },
      });

      walletBillingRuntime.refundedByPlatform[platform] = roundCurrency(
        alreadyRefunded + refundAmount,
      );
      walletBillingRuntime.refundReferenceByPlatform[platform] = refundReferenceKey;
      walletBillingRuntime.refundedAmount = roundCurrency(
        walletBillingRuntime.refundedAmount + refundAmount,
      );
      walletBillingRuntime.remainingReservedAmount = roundCurrency(
        Math.max(0, walletBillingRuntime.remainingReservedAmount - refundAmount),
      );
    };

    for (const platform of normalizedPlatforms) {
      const selectedConnection = selectedConnectionByPlatform.get(platform);
      const connectionMetadata: ConnectionMetadata = {
        selected_connection_id: selectedConnection?.id ?? null,
        selected_connection_account_id: selectedConnection?.account_id ?? null,
        selected_connection_provider_account_id:
          selectedConnection?.provider_account_id ?? null,
        selected_connection_account_name: selectedConnection?.account_name ??
          null,
      };
      const configCandidate = platformConfigs[platform];
      const platformConfig: PlatformSettings =
        configCandidate && typeof configCandidate === "object"
          ? { ...configCandidate }
          : {};
      // Never send an age below 18 to a platform.
      {
        const safe = checkAgeSafety({ minAge: platformConfig.minAge });
        if (safe.minAgeRaised) platformConfig.minAge = safe.minAge;
      }
      const platformConfigSnapshot = sanitizePlatformConfigSnapshot(platformConfig);
      const objectiveResolution = resolveObjectiveForPlatform(
        platform,
        normalizedObjective,
        objectiveCompatibilityMode,
      );
      const requestedObjective = objectiveResolution.requestedObjective;
      const effectiveObjective = objectiveResolution.effectiveObjective;
      const estimatedPlatformCharge = estimatedChargeByPlatform[platform] ?? 0;
      const platformCampaignDays = campaignDaysByPlatform[platform] ?? 1;
      const billingMetadata = {
        billing_mode: billingMode,
        billing_estimated_charge: estimatedPlatformCharge,
        billing_campaign_days: platformCampaignDays,
        billing_total_estimated_charge: estimatedTotalCharge,
        billing_currency: "USD",
        billing_reserve_reference_key: walletBillingRuntime?.reserveReferenceKey ?? null,
        billing_refund_reference_key: walletBillingRuntime
          ? `publish:${adRecord.id}:${publishAttemptId}:refund:${platform}`
          : null,
      };
      const objectiveMetadata = {
        objective_requested: requestedObjective,
        objective_effective: effectiveObjective,
        objective_mode: objectiveCompatibilityMode,
        objective_fallback_applied: objectiveResolution.fallbackApplied,
        objective_resolution_reason: objectiveResolution.reason ?? null,
      };
      const preflightSnapshot = {
        platform,
        selected_connection_id: selectedConnection?.id ?? null,
        billing_status: selectedConnection?.billing_status ?? null,
        checked_at: new Date().toISOString(),
        ...billingMetadata,
        ...objectiveMetadata,
      };
      const basePublicationMetadata = {
        ...connectionMetadata,
        ...billingMetadata,
        ...objectiveMetadata,
        image_url: primaryMediaUrl ?? null,
        video_url: primaryVideoUrl ?? null,
        gallery_image_url: galleryImageUrl ?? null,
        thumbnail_url: thumbnailUrl ?? null,
        tiktok_thumbnail_url: tiktokThumbnailUrl ?? null,
        video_aspect_ratio: videoAspectRatio ?? null,
        platform_config_snapshot: platformConfigSnapshot,
        preflight_snapshot: preflightSnapshot,
      };

      const platformEnabled = platformEnablement.get(platform);
      if (platformEnabled === false) {
        results.push({
          platform,
          status: "skipped",
          reason: "platform_disabled",
        });
        await refundPlatformCharge(
          platform,
          estimatedPlatformCharge,
          "platform_disabled",
        );
        continue;
      }

      if (objectiveResolution.blocked) {
        const message = objectiveResolution.reason ??
          `Objective "${requestedObjective}" is not supported for ${platform}.`;
        results.push({
          platform,
          status: "skipped",
          reason: "objective_incompatible",
          objectiveRequested: requestedObjective,
          objectiveEffective: effectiveObjective,
          objectiveMode: objectiveCompatibilityMode,
        });
        await markPublicationState(
          supabaseAdmin,
          adRecord.id,
          platform,
          "failed",
          {
            metadata: appendFailureMetadata(
              platform,
              {
                ...basePublicationMetadata,
              },
              message,
            ),
            error: message,
            objective: effectiveObjective,
          },
        );
        await refundPlatformCharge(
          platform,
          estimatedPlatformCharge,
          "objective_incompatible",
        );
        continue;
      }

      if (objectiveResolution.fallbackApplied) {
        logStep("Objective fallback applied", {
          platform,
          requestedObjective,
          effectiveObjective,
          mode: objectiveCompatibilityMode,
          reason: objectiveResolution.reason,
        });
      }

      if (
        requireLocationsForPlatform(platform) &&
        (!platformConfig.locations ||
          splitList(platformConfig.locations).length === 0)
      ) {
        const message = "Target locations are required for this platform";
        results.push({
          platform,
          status: "skipped",
          reason: "locations_required",
        });
        await markPublicationState(
          supabaseAdmin,
          adRecord.id,
          platform,
          "failed",
          {
            metadata: appendFailureMetadata(
              platform,
              {
                ...basePublicationMetadata,
              },
              message,
            ),
            error: message,
            objective: effectiveObjective,
          },
        );
        await refundPlatformCharge(
          platform,
          estimatedPlatformCharge,
          "locations_required",
        );
        continue;
      }

      if (
        requireKeywordsForPlatform(platform) &&
        splitList(platformConfig.keywords).length === 0 &&
        (!Array.isArray(adRecord.services) ||
          adRecord.services.filter((value) =>
            typeof value === "string" && value.trim().length > 0
          ).length === 0)
      ) {
        const message = "Keyword themes are required for this platform";
        results.push({
          platform,
          status: "skipped",
          reason: "keywords_required",
        });
        await markPublicationState(
          supabaseAdmin,
          adRecord.id,
          platform,
          "failed",
          {
            metadata: appendFailureMetadata(
              platform,
              {
                ...basePublicationMetadata,
              },
              message,
            ),
            error: message,
            objective: effectiveObjective,
          },
        );
        await refundPlatformCharge(
          platform,
          estimatedPlatformCharge,
          "keywords_required",
        );
        continue;
      }

      const resolvedBudget = parseBudgetValue(platformConfig.budget ?? null) ??
        parseBudgetValue(adRecord.budget ?? null);
      if (!resolvedBudget) {
        const message = "A valid budget is required to publish";
        results.push({
          platform,
          status: "skipped",
          reason: "budget_required",
        });
        await markPublicationState(
          supabaseAdmin,
          adRecord.id,
          platform,
          "failed",
          {
            metadata: appendFailureMetadata(
              platform,
              {
                ...basePublicationMetadata,
              },
              message,
            ),
            error: message,
            objective: effectiveObjective,
          },
        );
        await refundPlatformCharge(
          platform,
          estimatedPlatformCharge,
          "budget_required",
        );
        continue;
      }

      if (platform === "tiktok_ads") {
        const invalidPlacements = validateTikTokPlacementConfig(
          platformConfig.placement,
        );
        if (invalidPlacements.length > 0) {
          const message =
            `TikTok placement values are invalid: ${invalidPlacements.join(", ")}`;
          results.push({
            platform,
            status: "skipped",
            reason: "invalid_tiktok_placements",
            invalidPlacements,
          });
          await markPublicationState(
            supabaseAdmin,
            adRecord.id,
            platform,
            "failed",
            {
              metadata: appendFailureMetadata(
                platform,
                {
                  ...basePublicationMetadata,
                  invalid_placements: invalidPlacements,
                },
                message,
              ),
              error: message,
              objective: effectiveObjective,
            },
          );
          await refundPlatformCharge(
            platform,
            estimatedPlatformCharge,
            "invalid_tiktok_placements",
          );
          continue;
        }

        const targetingDraft = buildTikTokTargeting(platformConfig);
        const locationIds = targetingDraft?.location_ids ?? [];
        if (locationIds.some((value) => !/^\d+$/.test(value))) {
          const message = "TikTok location_ids must be integer strings.";
          results.push({
            platform,
            status: "skipped",
            reason: "tiktok_location_ids_invalid",
          });
          await markPublicationState(
            supabaseAdmin,
            adRecord.id,
            platform,
            "failed",
            {
              metadata: appendFailureMetadata(
                platform,
                {
                  ...basePublicationMetadata,
                  location_ids: locationIds,
                },
                message,
              ),
              error: message,
              objective: effectiveObjective,
            },
          );
          await refundPlatformCharge(
            platform,
            estimatedPlatformCharge,
            "tiktok_location_ids_invalid",
          );
          continue;
        }
      }

      if (
        billingMode === "connected_account" &&
        (platform === "google_ads" || platform === "youtube_ads")
      ) {
        if (!(Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN") ?? "").trim()) {
          const message = "GOOGLE_ADS_DEVELOPER_TOKEN is not configured.";
          results.push({
            platform,
            status: "skipped",
            reason: "google_developer_token_missing",
          });
          await markPublicationState(
            supabaseAdmin,
            adRecord.id,
            platform,
            "failed",
            {
              metadata: appendFailureMetadata(
                platform,
                {
                  ...basePublicationMetadata,
                },
                message,
              ),
              error: message,
              objective: effectiveObjective,
            },
          );
          await refundPlatformCharge(
            platform,
            estimatedPlatformCharge,
            "google_developer_token_missing",
          );
          continue;
        }
        const normalizedSelectedCustomerId = normalizeGoogleCustomerIdAny(
          selectedConnection?.account_id ?? null,
        );
        if (!normalizedSelectedCustomerId) {
          const message =
            "Selected Google connection account_id is missing or not a 10-digit customer ID.";
          results.push({
            platform,
            status: "skipped",
            reason: "google_customer_id_invalid",
          });
          await markPublicationState(
            supabaseAdmin,
            adRecord.id,
            platform,
            "failed",
            {
              metadata: appendFailureMetadata(
                platform,
                {
                  ...basePublicationMetadata,
                },
                message,
              ),
              error: message,
              objective: effectiveObjective,
            },
          );
          await refundPlatformCharge(
            platform,
            estimatedPlatformCharge,
            "google_customer_id_invalid",
          );
          continue;
        }

        if (selectedConnection) {
          const googleAccessCheck = await verifyGoogleAccessibleCustomer(
            selectedConnection,
          );
          if (!googleAccessCheck.ok) {
            const message = googleAccessCheck.message ??
              "Google Ads accessible customer check failed.";
            results.push({
              platform,
              status: "skipped",
              reason: "google_access_check_failed",
            });
            await markPublicationState(
              supabaseAdmin,
              adRecord.id,
              platform,
              "failed",
              {
                metadata: appendFailureMetadata(
                  platform,
                  {
                    ...basePublicationMetadata,
                  },
                  message,
                  { requestId: googleAccessCheck.requestId },
                ),
                error: message,
                objective: effectiveObjective,
              },
            );
            await refundPlatformCharge(
              platform,
              estimatedPlatformCharge,
              "google_access_check_failed",
            );
            continue;
          }
        }
      }

      await markPublicationState(
        supabaseAdmin,
        adRecord.id,
        platform,
        "publishing",
        {
          metadata: {
            objective: effectiveObjective,
            image_url: primaryMediaUrl ?? null,
            budget: resolvedBudget,
            preflight_snapshot: preflightSnapshot,
            platform_config_snapshot: platformConfigSnapshot,
            ...billingMetadata,
            ...connectionMetadata,
            video_url: primaryVideoUrl ?? null,
            gallery_image_url: galleryImageUrl ?? null,
            thumbnail_url: thumbnailUrl ?? null,
          },
          objective: effectiveObjective,
        },
      );

      const linkMedium = PLATFORM_LINK_MEDIUM[platform];
      const tagForPlatform = (link: string | null | undefined) =>
        shouldTagLinks && linkMedium
          ? tagWebsiteLink(link, { medium: linkMedium, campaign: adRecord.title })
          : link;
      if (typeof platformConfig.ctaUrl === "string") {
        platformConfig.ctaUrl = tagForPlatform(platformConfig.ctaUrl) ?? platformConfig.ctaUrl;
      }
      const adRecordForPlatform: AdRecord = {
        ...adRecord,
        cta_url: tagForPlatform(adRecord.cta_url),
        objective: effectiveObjective,
      };
      const queuedResult = {
        platform,
        status: "queued",
        objectiveRequested: requestedObjective,
        objectiveEffective: effectiveObjective,
        objectiveMode: objectiveCompatibilityMode,
        billingMode,
        estimatedCharge: estimatedPlatformCharge,
      };

      try {
        let platformPublished = false;
        switch (platform) {
          case "google_ads": {
            await publishToGoogleAds(
              supabaseAdmin,
              adRecordForPlatform,
              primaryMediaUrl,
              platformConfig,
              forwardToken,
              logStep,
              billingMode,
              selectedConnection?.id,
            );
            results.push({ ...queuedResult });
            platformPublished = true;
            break;
          }
          case "facebook_ads":
            await publishToFacebookAds(
              adRecordForPlatform,
              primaryMediaUrl,
              galleryImageUrl,
              primaryVideoUrl,
              thumbnailUrl,
              imageUrls,
              videoUrls,
              supabaseAdmin,
              logStep,
              forwardToken,
              resolvedBudget,
              advertiserIdentity,
              platformConfig,
              billingMode,
              selectedConnection?.id,
              connectionMetadata,
            );
            results.push({ ...queuedResult });
            platformPublished = true;
            break;
          case "instagram_ads":
            await publishToInstagramAds(
              adRecordForPlatform,
              primaryMediaUrl,
              galleryImageUrl,
              primaryVideoUrl,
              thumbnailUrl,
              imageUrls,
              videoUrls,
              supabaseAdmin,
              logStep,
              forwardToken,
              resolvedBudget,
              advertiserIdentity,
              platformConfig,
              billingMode,
              selectedConnection?.id,
              connectionMetadata,
            );
            results.push({ ...queuedResult });
            platformPublished = true;
            break;
          case "tiktok_ads":
            await publishToTikTokAds(
              adRecordForPlatform,
              primaryMediaUrl,
              galleryImageUrl,
              primaryVideoUrl,
              thumbnailUrl,
              tiktokThumbnailUrl,
              videoAspectRatio,
              supabaseAdmin,
              logStep,
              forwardToken,
              resolvedBudget,
              platformConfig,
              billingMode,
              selectedConnection?.id,
              connectionMetadata,
            );
            results.push({ ...queuedResult });
            platformPublished = true;
            break;
          case "youtube_ads":
            await publishToYouTubeAds(
              adRecordForPlatform,
              primaryMediaUrl,
              galleryImageUrl,
              primaryVideoUrl,
              supabaseAdmin,
              logStep,
              forwardToken,
              resolvedBudget,
              platformConfig,
              billingMode,
              selectedConnection?.id,
              connectionMetadata,
            );
            results.push({ ...queuedResult });
            platformPublished = true;
            break;
          default:
            results.push({
              platform,
              status: "skipped",
              reason: "unsupported_platform",
            });
            await refundPlatformCharge(
              platform,
              estimatedPlatformCharge,
              "unsupported_platform",
            );
            break;
        }
        if (platformPublished && walletBillingRuntime && estimatedPlatformCharge > 0) {
          walletBillingRuntime.chargedAmount = roundCurrency(
            walletBillingRuntime.chargedAmount + estimatedPlatformCharge,
          );
          walletBillingRuntime.remainingReservedAmount = roundCurrency(
            Math.max(
              0,
              walletBillingRuntime.remainingReservedAmount - estimatedPlatformCharge,
            ),
          );
        }
      } catch (error) {
        const message = extractErrorMessage(error);
        logStep("Platform publish failed", { platform, error: message });
        await markPublicationState(
          supabaseAdmin,
          adRecord.id,
          platform,
          "failed",
          {
            metadata: appendFailureMetadata(
              platform,
              {
                ...basePublicationMetadata,
              },
              message,
            ),
            error: message,
            objective: effectiveObjective,
          },
        );
        results.push({ platform, status: "failed", error: message });
        await refundPlatformCharge(platform, estimatedPlatformCharge, "publish_failed");
      }
    }

    const billingSummary = {
      mode: billingMode,
      currency: "USD" as const,
      estimatedTotalCharge,
      estimatedChargeByPlatform,
      campaignDaysByPlatform,
      ...(walletBillingRuntime
        ? {
          reservedAmount: walletBillingRuntime.reservedAmount,
          chargedAmount: walletBillingRuntime.chargedAmount,
          refundedAmount: walletBillingRuntime.refundedAmount,
          remainingReservedAmount: walletBillingRuntime.remainingReservedAmount,
          reserveReferenceKey: walletBillingRuntime.reserveReferenceKey,
          refundReferenceByPlatform: walletBillingRuntime.refundReferenceByPlatform,
        }
        : {}),
    };

    return jsonResponse(
      200,
      { success: true, adId: adRecord.id, results, billing: billingSummary },
      corsHeaders,
    );
  } catch (error) {
    if (
      walletBillingRuntime &&
      walletBillingRuntime.remainingReservedAmount > 0 &&
      refundSupabaseClient &&
      refundUserId &&
      refundAdId &&
      refundPublishAttemptId
    ) {
      const remaining = walletBillingRuntime.remainingReservedAmount;
      try {
        const unhandledRefundReferenceKey =
          `publish:${refundAdId}:${refundPublishAttemptId}:refund:unhandled`;
        await adjustWalletBalance(refundSupabaseClient, {
          userId: refundUserId,
          direction: "credit",
          amount: remaining,
          referenceKey: unhandledRefundReferenceKey,
          description: `Refund reserved publish spend for ad ${refundAdId} (unhandled error)`,
          metadata: {
            ad_id: refundAdId,
            publish_attempt_id: refundPublishAttemptId,
            billing_mode: refundBillingMode,
            reason: "unhandled_error",
            type: "publish_refund",
          },
        });
        walletBillingRuntime.refundedAmount = roundCurrency(
          walletBillingRuntime.refundedAmount + remaining,
        );
        walletBillingRuntime.remainingReservedAmount = 0;
      } catch (refundError) {
        logger.error("publish-to-platforms failed to refund remaining reserve", {
          adId: refundAdId,
          refundError,
        });
      }
    }

    logger.error("publish-to-platforms unhandled error", error);
    const message = extractErrorMessage(error);
    return jsonResponse(500, { error: message }, corsHeaders);
  }
});

export const __testing = {
  mapPlacementToPositions,
  INSTAGRAM_FALLBACK_POSITIONS,
  resolveAdvertiserIdentity,
  resolveAdMediaAssets,
  buildTikTokSchedule,
};
