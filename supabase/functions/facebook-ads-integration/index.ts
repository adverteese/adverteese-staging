// How it works: Edge function orchestrates Facebook campaign lifecycle (create/update/pause/resume)
//   with validation, targeting resolution, and logging for observability.
// How to run: Deployed as Supabase Edge function; locally run via `supabase functions serve facebook-ads-integration`.
// Assumptions / Limits: Requires Facebook tokens in env, limited to supported targeting & placements, enforces youth targeting rules.
import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { analyzeInternalInvocation } from "../_shared/internal-call.ts";
import { checkFacebookPaymentMethod } from "./payment-check.ts";
import { validateCampaignPayload } from "./campaign-validation.ts";
import {
  buildDemographicRow,
  type DemographicRow,
} from "../_shared/audience-demographics.ts";

const logStep = (step: string, details?: Record<string, unknown>) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  logger.info(`[FACEBOOK-ADS] ${step}${detailsStr}`);
};

const resolveFacebookGraphApiVersion = (): string => {
  const rawValue = Deno.env.get("FACEBOOK_GRAPH_API_VERSION")?.trim();
  if (!rawValue) return "v25.0";
  if (/^v\d+\.\d+$/i.test(rawValue)) return rawValue.toLowerCase();
  if (/^\d+\.\d+$/.test(rawValue)) return `v${rawValue}`;
  if (/^\d+$/.test(rawValue)) return `v${rawValue}.0`;
  return "v25.0";
};

const FACEBOOK_GRAPH_API_VERSION = resolveFacebookGraphApiVersion();
const FACEBOOK_GRAPH_BASE_URL =
  `https://graph.facebook.com/${FACEBOOK_GRAPH_API_VERSION}`;

type CampaignObjective = "awareness" | "traffic" | "conversions" | "leads";

const FACEBOOK_OBJECTIVE_MAP: Record<CampaignObjective, string> = {
  awareness: "OUTCOME_AWARENESS",
  traffic: "OUTCOME_TRAFFIC",
  conversions: "OUTCOME_SALES",
  leads: "OUTCOME_LEADS",
};

const isCampaignObjective = (value: string): value is CampaignObjective =>
  value === "awareness" || value === "traffic" || value === "conversions" ||
  value === "leads";

const resolveFacebookObjective = (value?: string): string => {
  if (typeof value !== "string") {
    return FACEBOOK_OBJECTIVE_MAP.traffic;
  }
  const normalized = value.trim().toLowerCase();
  if (isCampaignObjective(normalized)) {
    return FACEBOOK_OBJECTIVE_MAP[normalized];
  }
  return FACEBOOK_OBJECTIVE_MAP.traffic;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const extractIdentifier = (
  result: IntegrationResult,
  key: "campaignId" | "adSetId" | "adId" | "creativeId",
): string | undefined => {
  if (result[key]) return result[key];
  if (isRecord(result.data) && typeof result.data[key] === "string") {
    return result.data[key] as string;
  }
  return undefined;
};

// Cache for validated interests to avoid repeated Graph API lookups
const interestValidationCache = new Map<string, { id: string; name: string }>();
const invalidInterestIds = new Set<string>();
const locationValidationCache = new Map<
  string,
  { type: "country" | "region" | "city"; key: string; countryCode?: string }
>();

const ISO_COUNTRY_OVERRIDES: Record<string, string> = {
  UK: "GB",
};

const extractInvalidInterestIds = (message?: string): string[] => {
  if (!message) return [];
  const matches = message.matchAll(/interests?\s+(?:with\s+)?id\s+(\d+)/gi);
  const ids = new Set<string>();
  for (const match of matches) {
    if (match[1]) {
      ids.add(match[1]);
    }
  }
  return Array.from(ids);
};

type PlacementOption = {
  graphValue: string;
  label: string;
};

type PlacementRule = {
  allowed: Map<string, PlacementOption>;
  default: PlacementOption;
};

const buildPlacementRule = (
  defaultLabel: string,
  mapping: Record<string, string>,
): PlacementRule => {
  const allowed = new Map<string, PlacementOption>();
  let defaultOption: PlacementOption | null = null;

  for (const [label, graphValue] of Object.entries(mapping)) {
    const option: PlacementOption = { graphValue, label };
    const normalizedLabel = label.toLowerCase();
    const normalizedGraphValue = graphValue.toLowerCase();

    allowed.set(normalizedLabel, option);
    allowed.set(normalizedGraphValue, option);

    if (label === defaultLabel) {
      defaultOption = option;
    }
  }

  if (!defaultOption) {
    throw new Error(`Missing default placement option for ${defaultLabel}`);
  }

  return { allowed, default: defaultOption };
};

const PLACEMENT_RULES: Record<"facebook" | "instagram", PlacementRule> = {
  facebook: buildPlacementRule("facebook_feed", {
    facebook_feed: "feed",
    facebook_right_column: "right_hand_column",
    facebook_instream_video: "instream_video",
    facebook_search: "search",
    facebook_reels: "facebook_reels",
    // Legacy alias retained so existing saved configs keep working.
    facebook_video_feeds: "facebook_reels",
    facebook_instant_article: "instant_article",
    facebook_story: "story",
    facebook_marketplace: "marketplace",
  }),
  instagram: buildPlacementRule("instagram_feed", {
    instagram_feed: "stream",
    instagram_story: "story",
    instagram_reels: "reels",
    instagram_explore: "explore",
  }),
};

const META_COMBINED_PLACEMENT = "meta_reels_stories_feed_combo";

const AGE_RESTRICTIONS: Record<string, { minAge: number; label: string }> = {
  TH: { minAge: 20, label: "Thailand" },
  ID: { minAge: 21, label: "Indonesia" },
};

const sanitizeIdentityField = (
  value: string | null | undefined,
): string | null => {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.length > 100 ? cleaned.slice(0, 100) : cleaned;
};

const DEFAULT_META_DSA_NAME = "Adverteese Advertiser";

async function handleFacebookResponse(response: Response, context: string) {
  const text = await response.text();
  if (!response.ok) {
    logStep(`${context} failed`, { status: response.status, error: text });
    throw new Error(`${context} failed (${response.status}): ${text}`);
  }
  return JSON.parse(text);
}

interface TargetingRequestDescriptor {
  audience?: string | null;
  derivedAudience?: string | null;
  locations?: string[];
  placement?: string[];
  rawPlacement?: string[];
  interests?: string[];
  minAge?: number | null;
  maxAge?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  gender?: "all" | "male" | "female" | null;
}

interface CampaignData {
  name: string;
  description: string;
  imageUrl: string;
  videoUrl?: string;
  imageUrls?: string[];
  videoUrls?: string[];
  thumbnailUrl?: string;
  mediaType?: "image" | "video";
  ctaText: string;
  ctaUrl: string;
  budget: number;
  galleryImageUrl?: string;
  targetAudience?: string;
  interests?: string[];
  placement?: string[];
  locations?: string[];
  minAge?: number;
  maxAge?: number;
  startDate?: string;
  endDate?: string;
  gender?: "all" | "male" | "female";
  audienceDescription?: string;
  targetingRequest?: TargetingRequestDescriptor;
  beneficiaryName?: string;
  payorName?: string;
  objective?: string;
}

interface FacebookAdsRequest {
  action:
    | "create_campaign"
    | "update_campaign"
    | "pause_campaign"
    | "resume_campaign"
    | "get_performance"
    | "get_demographics";
  adId: string;
  credentialMode?: "connected_account" | "platform_wallet";
  platformConnectionId?: string;
  platform: "facebook_ads" | "instagram_ads";
  campaignData?: CampaignData;
  campaignId?: string;
}

const resolveCredentialMode = (
  value: unknown,
): "connected_account" | "platform_wallet" =>
  value === "platform_wallet" ? "platform_wallet" : "connected_account";

interface GeoLocationSpec {
  countries?: string[];
  regions?: { key: string }[];
  cities?: { key: string }[];
}

interface AdSetTargeting {
  geo_locations: GeoLocationSpec;
  age_min: number;
  age_max: number;
  flexible_spec?: { interests: { id: string; name: string }[] }[];
  publisher_platforms?: string[];
  facebook_positions?: string[];
  instagram_positions?: string[];
  genders?: number[];
}

interface AdSetPayload {
  name: string;
  campaign_id: string;
  daily_budget: number;
  is_adset_budget_sharing_enabled: boolean;
  billing_event: string;
  optimization_goal: string;
  bid_amount: number;
  status: string;
  targeting: AdSetTargeting;
  promoted_object: { page_id: string; application_id: null };
  access_token: string;
  start_time?: string;
  end_time?: string;
  dsa_beneficiary?: string;
  dsa_payor?: string;
  regulated_categories?: string[];
}

interface CreativePayload {
  name: string;
  object_story_spec: {
    page_id: string;
    instagram_actor_id?: string;
    link_data?: {
      name: string;
      message: string;
      link: string;
      picture?: string;
      image_hash?: string;
      child_attachments?: Array<{
        link: string;
        name?: string;
        description?: string;
        picture?: string;
        call_to_action?: { type: string; value: { link: string } };
      }>;
      multi_share_optimized?: boolean;
      multi_share_end_card?: boolean;
      call_to_action: { type: string; value: { link: string } };
    };
    video_data?: {
      video_id: string;
      title: string;
      message: string;
      call_to_action?: { type: string; value: { link: string } };
      image_url?: string;
      link_description?: string;
    };
  };
  access_token: string;
}

interface FacebookErrorResponse {
  error?: {
    code?: number;
    error_subcode?: number;
    message?: string;
    error_user_title?: string;
    error_user_msg?: string;
  };
}

interface IntegrationWarning {
  code: string;
  message: string;
}

interface IntegrationResult<T = Record<string, unknown>> {
  success: boolean;
  data?: T;
  error?: string;
  warning?: IntegrationWarning;
  warnings?: IntegrationWarning[];
  campaignId?: string;
  adSetId?: string;
  adId?: string;
  creativeId?: string;
}

type ConnectionIdentity = {
  pageId: string | null;
  instagramActorId: string | null;
  legacyProviderAccountIdUsed: boolean;
};

const normalizeOptionalId = (
  value: string | null | undefined,
): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const isClientConfigurationError = (message: string): boolean => {
  const normalized = message.toLowerCase();
  return normalized.includes("configured page_id") ||
    normalized.includes("facebook api credentials not configured") ||
    normalized.includes("connected default account is required") ||
    normalized.includes("no facebook pages are available") ||
    normalized.includes("no instagram professional account is linked") ||
    normalized.includes("multiple facebook pages are connected") ||
    normalized.includes("multiple instagram identities are available") ||
    normalized.includes("selected facebook_ads connection") ||
    normalized.includes("selected instagram_ads connection") ||
    normalized.includes("selected instagram_ads connection not found") ||
    normalized.includes("selected facebook_ads connection not found");
};

const isMetaPermissionErrorMessage = (message: string | null | undefined): boolean => {
  if (!message) return false;
  const normalized = message.toLowerCase();
  return normalized.includes("permission error") ||
    normalized.includes("object you are trying to access is not visible") ||
    normalized.includes("action you are trying to take is restricted");
};

function extractConnectionIdentity(
  platform: FacebookAdsRequest["platform"],
  row: {
    page_id?: string | null;
    instagram_actor_id?: string | null;
    provider_account_id?: string | null;
  } | null,
): ConnectionIdentity {
  const pageId = normalizeOptionalId(row?.page_id);
  const instagramActorId = normalizeOptionalId(row?.instagram_actor_id);
  const legacyProviderAccountId = normalizeOptionalId(row?.provider_account_id);

  if (platform === "facebook_ads") {
    const resolvedPageId = pageId ?? legacyProviderAccountId;
    return {
      pageId: resolvedPageId,
      instagramActorId,
      legacyProviderAccountIdUsed: !pageId && Boolean(legacyProviderAccountId),
    };
  }

  const resolvedInstagramActorId = instagramActorId ?? legacyProviderAccountId;
  return {
    pageId,
    instagramActorId: resolvedInstagramActorId,
    legacyProviderAccountIdUsed: !instagramActorId &&
      Boolean(legacyProviderAccountId),
  };
}

async function persistConnectionIdentityFields(
  supabaseClient: ReturnType<typeof createClient>,
  connectionId: string | null,
  updates: { page_id?: string | null; instagram_actor_id?: string | null },
  context: string,
): Promise<void> {
  if (!connectionId || Object.keys(updates).length === 0) return;
  try {
    const { error } = await supabaseClient
      .from("user_platform_connections")
      .update(updates)
      .eq("id", connectionId);
    if (error) {
      logStep(`Failed to persist ${context}`, {
        connectionId,
        error: error.message,
        updates,
      });
    }
  } catch (error) {
    logStep(`Failed to persist ${context}`, {
      connectionId,
      error: error instanceof Error ? error.message : String(error),
      updates,
    });
  }
}

async function resolvePlatformManagedMetaCredentials(
  supabaseClient: ReturnType<typeof createClient>,
  platform: FacebookAdsRequest["platform"] | undefined,
): Promise<{
  accessToken: string | null;
  adAccountId: string | null;
  pageId: string | null;
  sourcePlatform: "facebook_ads" | "instagram_ads";
} | null> {
  const priority: Array<"facebook_ads" | "instagram_ads"> = platform === "instagram_ads"
    ? ["instagram_ads", "facebook_ads"]
    : ["facebook_ads"];

  let data: unknown;
  let error: { message: string } | null = null;
  try {
    const table = supabaseClient.from("platform_configurations");
    if (!table || typeof table.select !== "function") return null;

    const selectQuery = table.select(
      "platform, enabled, access_token, api_key, api_secret",
    );
    if (!selectQuery || typeof selectQuery.in !== "function") return null;

    const response = await selectQuery.in("platform", priority);
    data = response?.data;
    error = response?.error ?? null;
  } catch (queryError) {
    logStep("Failed to load platform-managed Meta configuration", {
      platform,
      error: queryError instanceof Error ? queryError.message : String(queryError),
    });
    return null;
  }

  if (error) {
    logStep("Failed to load platform-managed Meta configuration", {
      platform,
      error: error.message,
    });
    return null;
  }

  const rows = Array.isArray(data) ? data as Array<Record<string, unknown>> : [];
  for (const platformName of priority) {
    const row = rows.find((candidate) =>
      candidate.platform === platformName && candidate.enabled === true
    );
    if (!row) continue;
    return {
      accessToken: normalizeOptionalId(
        typeof row.access_token === "string" ? row.access_token : null,
      ),
      adAccountId: normalizeOptionalId(
        typeof row.api_key === "string" ? row.api_key : null,
      ),
      pageId: normalizeOptionalId(
        typeof row.api_secret === "string" ? row.api_secret : null,
      ),
      sourcePlatform: platformName,
    };
  }

  return null;
}

async function resolveRequiredMetaIdentity(
  accessToken: string,
  platform: FacebookAdsRequest["platform"],
  pageId: string | null,
  instagramActorId: string | null,
  preferDirectPageLookup = false,
): Promise<
  | { pageId: string; instagramActorId: string | null; resolvedFromMeta: boolean }
  | { error: string }
> {
  const normalizedPageId = normalizeOptionalId(pageId);
  const normalizedInstagramActorId = normalizeOptionalId(instagramActorId);

  if (platform === "facebook_ads" && normalizedPageId) {
    return {
      pageId: normalizedPageId,
      instagramActorId: normalizedInstagramActorId,
      resolvedFromMeta: false,
    };
  }

  if (platform === "instagram_ads" && normalizedPageId &&
    preferDirectPageLookup) {
    const directActorId = await fetchInstagramActorForPage(
      accessToken,
      normalizedPageId,
    );
    if (directActorId) {
      return {
        pageId: normalizedPageId,
        instagramActorId: directActorId,
        resolvedFromMeta: directActorId !== normalizedInstagramActorId,
      };
    }
  }

  const pageAccounts = await fetchMetaPageAccounts(accessToken);
  if (pageAccounts.length === 0) {
    if (platform === "instagram_ads" && normalizedPageId) {
      return {
        error:
          `Configured page_id ${normalizedPageId} is not accessible for this Meta token or has no linked Instagram professional account. Ensure the token has Page access and that the Page is linked to Instagram, then try again.`,
      };
    }
    return {
      error:
        "No Facebook Pages are available for this Meta connection. Connect a Page with Ads access and try again.",
    };
  }

  if (platform === "facebook_ads") {
    if (pageAccounts.length === 1) {
      return {
        pageId: pageAccounts[0].pageId,
        instagramActorId: pageAccounts[0].instagramActorId,
        resolvedFromMeta: true,
      };
    }
    return {
      error:
        "Multiple Facebook Pages are connected. Select a specific page in onboarding before publishing.",
    };
  }

  if (normalizedInstagramActorId) {
    const actorMatch = pageAccounts.find((candidate) =>
      candidate.instagramActorId === normalizedInstagramActorId
    );
    if (
      actorMatch &&
      (!normalizedPageId || normalizedPageId === actorMatch.pageId)
    ) {
      return {
        pageId: actorMatch.pageId,
        instagramActorId: actorMatch.instagramActorId,
        resolvedFromMeta: !normalizedPageId,
      };
    }

    // Backward compatibility: legacy values may store page_id in provider_account_id.
    const legacyPageMatch = pageAccounts.find((candidate) =>
      candidate.pageId === normalizedInstagramActorId &&
      Boolean(candidate.instagramActorId)
    );
    if (
      legacyPageMatch &&
      (!normalizedPageId || normalizedPageId === legacyPageMatch.pageId)
    ) {
      return {
        pageId: legacyPageMatch.pageId,
        instagramActorId: legacyPageMatch.instagramActorId,
        resolvedFromMeta: true,
      };
    }
  }

  if (normalizedPageId) {
    const pageMatch = pageAccounts.find((candidate) =>
      candidate.pageId === normalizedPageId && Boolean(candidate.instagramActorId)
    );
    if (pageMatch?.instagramActorId) {
      return {
        pageId: pageMatch.pageId,
        instagramActorId: pageMatch.instagramActorId,
        resolvedFromMeta: true,
      };
    }
  }

  const instagramCapablePages = pageAccounts.filter((candidate) =>
    Boolean(candidate.instagramActorId)
  );
  if (instagramCapablePages.length === 0) {
    return {
      error:
        "No Instagram professional account is linked to the connected Facebook Pages. Link an Instagram business/creator account to a Page and try again.",
    };
  }
  if (instagramCapablePages.length === 1) {
    const onlyCandidate = instagramCapablePages[0];
    return {
      pageId: onlyCandidate.pageId,
      instagramActorId: onlyCandidate.instagramActorId,
      resolvedFromMeta: true,
    };
  }

  return {
    error:
      "Multiple Instagram identities are available. Ask the user to pick a specific Instagram account/Page pair in onboarding before publishing.",
  };
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  try {
    logStep("Facebook/Instagram Ads integration started");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { isMarkedInternal, isServiceRoleToken } = analyzeInternalInvocation({
      headers: req.headers,
      token,
    });

    if (isServiceRoleToken) {
      if (!isMarkedInternal) {
        logStep("Service role request missing internal marker header", {
          header: "absent",
        });
      }
      logStep("Service role invocation authenticated", {
        markedInternal: isMarkedInternal,
      });
    }

    let requesterUserId: string | null = null;
    if (!isServiceRoleToken) {
      const { data: userData, error: userError } = await supabaseClient.auth
        .getUser(token);
      if (userError) {
        throw new Error(`Authentication error: ${userError.message}`);
      }

      const user = userData.user;
      if (!user) throw new Error("User not authenticated");
      requesterUserId = user.id;
      logStep("User authenticated", { userId: user.id });
    }

    const {
      action,
      adId,
      platform,
      campaignData,
      campaignId,
      platformConnectionId,
      credentialMode: requestCredentialMode,
    }:
      FacebookAdsRequest = await req.json();
    const requestedConnectionId = platformConnectionId?.trim() || null;
    const credentialMode = resolveCredentialMode(requestCredentialMode);
    logStep("Request parsed", { action, adId, platform, credentialMode });

    if (isServiceRoleToken && adId) {
      const { data: adOwner } = await supabaseClient
        .from("ads")
        .select("user_id")
        .eq("id", adId)
        .maybeSingle();
      requesterUserId = adOwner?.user_id ?? null;
    }

    // Credential precedence:
    // - connected_account: selected/default connected account only
    // - platform_wallet: platform config, then env fallback for backward compatibility
    const envFacebookAccessToken = Deno.env.get("FACEBOOK_ACCESS_TOKEN");
    const envFacebookPageId = Deno.env.get("FACEBOOK_PAGE_ID");
    const envFacebookAdAccountId = Deno.env.get("FACEBOOK_AD_ACCOUNT_ID");
    let facebookAccessToken: string | null = null;
    let facebookPageId: string | null = null;
    let facebookAdAccountId: string | null = null;
    let instagramActorId: string | null = null;
    let selectedConnectionId: string | null = null;

    if (credentialMode === "connected_account" && !requesterUserId) {
      throw new Error(
        "Unable to resolve ad owner for connected-account credential mode.",
      );
    }

    if (credentialMode === "connected_account" && requesterUserId) {
      let connectionQuery = supabaseClient
        .from("user_platform_connections")
        .select(
          "id, access_token, status, last_error, account_id, provider_account_id, page_id, instagram_actor_id, account_name",
        )
        .eq("user_id", requesterUserId)
        .eq("platform", platform ?? "facebook_ads")
        .eq("status", "connected");
      if (platformConnectionId) {
        connectionQuery = connectionQuery.eq("id", platformConnectionId);
      } else {
        connectionQuery = connectionQuery.eq("is_default", true);
      }
      let { data: userConnection } = await supabaseClient
        .from("user_platform_connections")
        .select(
          "id, access_token, status, last_error, account_id, provider_account_id, page_id, instagram_actor_id, account_name",
        )
        .eq("user_id", requesterUserId)
        .eq("platform", platform ?? "facebook_ads")
        .eq("status", "connected")
        .eq("is_default", true)
        .maybeSingle();
      if (platformConnectionId) {
        const selected = await connectionQuery.maybeSingle();
        if (selected.error) {
          throw new Error(
            `Failed to resolve selected ${platform ?? "facebook_ads"} connection: ${selected.error.message}`,
          );
        }
        if (!selected.data) {
          throw new Error(`Selected ${platform ?? "facebook_ads"} connection not found`);
        }
        userConnection = selected.data ?? null;
      }
      if (
        userConnection?.status === "connected" && userConnection.access_token
      ) {
        facebookAccessToken = userConnection.access_token;
      }
      if (userConnection?.status === "connected" && userConnection.account_id) {
        facebookAdAccountId = userConnection.account_id;
      }
      const connectionIdentity = extractConnectionIdentity(
        platform,
        userConnection,
      );
      facebookPageId = connectionIdentity.pageId ?? facebookPageId;
      instagramActorId = connectionIdentity.instagramActorId ?? instagramActorId;

      // Never fall back to global env credentials when a specific connection was requested.
      if (requestedConnectionId) {
        const missingFields: string[] = [];
        if (!userConnection?.access_token) missingFields.push("access_token");
        if (!userConnection?.account_id) missingFields.push("account_id");
        if (missingFields.length > 0) {
          throw new Error(
            `Selected ${platform ?? "facebook_ads"} connection is missing required fields: ${missingFields.join(", ")}`,
          );
        }
      }
      selectedConnectionId =
        typeof userConnection?.id === "string" && userConnection.id.trim().length > 0
          ? userConnection.id.trim()
          : null;

      if (connectionIdentity.legacyProviderAccountIdUsed) {
        // Backfill new explicit identity columns when legacy provider_account_id was used.
        await persistConnectionIdentityFields(
          supabaseClient,
          selectedConnectionId,
          platform === "instagram_ads"
            ? { instagram_actor_id: connectionIdentity.instagramActorId }
            : { page_id: connectionIdentity.pageId },
          "legacy identity migration",
        );
      }
      if (!selectedConnectionId) {
        throw new Error(
          `A connected default account is required for ${platform} before publishing.`,
        );
      }
    } else {
      const platformConfigCredentials = await resolvePlatformManagedMetaCredentials(
        supabaseClient,
        platform,
      );
      if (platformConfigCredentials) {
        facebookAccessToken = platformConfigCredentials.accessToken ??
          facebookAccessToken;
        facebookAdAccountId = platformConfigCredentials.adAccountId ??
          facebookAdAccountId;
        facebookPageId = platformConfigCredentials.pageId ?? facebookPageId;
        logStep("Using platform-managed Meta credentials fallback", {
          sourcePlatform: platformConfigCredentials.sourcePlatform,
          hasAccessToken: Boolean(platformConfigCredentials.accessToken),
          hasAdAccountId: Boolean(platformConfigCredentials.adAccountId),
          hasPageId: Boolean(platformConfigCredentials.pageId),
        });
      }
    }

    const explicitPageId = normalizeOptionalId(facebookPageId);
    if (credentialMode === "platform_wallet") {
      facebookAccessToken = normalizeOptionalId(facebookAccessToken) ??
        normalizeOptionalId(envFacebookAccessToken);
      facebookAdAccountId = normalizeOptionalId(facebookAdAccountId) ??
        normalizeOptionalId(envFacebookAdAccountId);
      facebookPageId = explicitPageId ?? normalizeOptionalId(envFacebookPageId);
    } else {
      facebookAccessToken = normalizeOptionalId(facebookAccessToken);
      facebookAdAccountId = normalizeOptionalId(facebookAdAccountId);
      facebookPageId = explicitPageId;
    }

    if (facebookAdAccountId) {
      facebookAdAccountId = normalizeAdAccountId(facebookAdAccountId);
    }

    const normalizedPageId = normalizeOptionalId(facebookPageId);
    const normalizedInstagramActorId = normalizeOptionalId(instagramActorId);
    if (
      facebookAccessToken &&
      (platform === "instagram_ads" || !normalizedPageId)
    ) {
      const resolvedIdentity = await resolveRequiredMetaIdentity(
        facebookAccessToken,
        platform,
        normalizedPageId,
        normalizedInstagramActorId,
        Boolean(explicitPageId),
      );

      if ("error" in resolvedIdentity) {
        throw new Error(resolvedIdentity.error);
      }

      facebookPageId = resolvedIdentity.pageId;
      instagramActorId = resolvedIdentity.instagramActorId;

      if (resolvedIdentity.resolvedFromMeta) {
        await persistConnectionIdentityFields(
          supabaseClient,
          selectedConnectionId,
          {
            page_id: facebookPageId,
            ...(platform === "instagram_ads"
              ? { instagram_actor_id: instagramActorId }
              : {}),
          },
          "resolved Meta identity",
        );
      }
    }

    const missingCredentials: string[] = [];
    if (!facebookAccessToken) missingCredentials.push("access_token");
    if (!facebookAdAccountId) missingCredentials.push("account_id");
    if (!normalizeOptionalId(facebookPageId)) missingCredentials.push("page_id");
    if (platform === "instagram_ads" && !normalizeOptionalId(instagramActorId)) {
      missingCredentials.push("instagram_actor_id");
    }
    if (missingCredentials.length > 0) {
      throw new Error(
        `Facebook API credentials not configured: missing ${missingCredentials.join(", ")}. Reconnect ${platform === "instagram_ads" ? "Instagram" : "Facebook"} and select a page/account with Ads access.`,
      );
    }

    let result: IntegrationResult;
    let publicationStatus;

    switch (action) {
      case "create_campaign": {
        if (!campaignData) {
          throw new Error("Campaign data required for creation");
        }

        const validationIssues = validateCampaignPayload(campaignData, platform);
        if (validationIssues.length > 0) {
          logStep("Campaign validation failed", { issues: validationIssues });
          const errorMessage = "Invalid campaign data: " +
            validationIssues.map((issue) => `${issue.field}: ${issue.message}`)
              .join("; ");
          result = {
            success: false,
            error: errorMessage,
            warning: undefined,
            warnings: undefined,
          };
          publicationStatus = "failed";
          await supabaseClient.from("ad_platform_publications").upsert(
            {
              ad_id: adId,
              platform: platform,
              status: publicationStatus,
              platform_campaign_id: null,
              platform_ad_id: null,
              published_at: null,
              error_message: errorMessage,
              metadata: {
                validationIssues,
                budget: campaignData.budget,
                targetAudience: campaignData.targetAudience,
                placement: campaignData.placement ||
                  (platform === "instagram_ads"
                    ? [PLACEMENT_RULES.instagram.default.label]
                    : [PLACEMENT_RULES.facebook.default.label]),
              },
            },
            { onConflict: "ad_id,platform" },
          );
          break;
        }

        const preflightWarnings: IntegrationWarning[] = [];
        const paymentCheck = await checkFacebookPaymentMethod(
          facebookAccessToken,
          facebookAdAccountId,
          {
            baseUrl: FACEBOOK_GRAPH_BASE_URL,
            log: (event, details) =>
              logStep(event, { context: "payment_check", ...details }),
          },
        );

        if (paymentCheck.status === "verified_missing_payment_method") {
          result = {
            success: false,
            error:
              "No payment method found for this Facebook ad account. Add a payment method in Meta Business Manager and try again.",
            warning: {
              code: "PAYMENT_METHOD_MISSING",
              message: paymentCheck.reason,
            },
            warnings: [{
              code: "PAYMENT_METHOD_MISSING",
              message: paymentCheck.reason,
            }],
          };
          publicationStatus = "failed";
          await supabaseClient.from("ad_platform_publications").upsert(
            {
              ad_id: adId,
              platform: platform,
              status: publicationStatus,
              platform_campaign_id: null,
              platform_ad_id: null,
              published_at: null,
              error_message: result.error,
              metadata: {
                budget: campaignData.budget,
                targetAudience: campaignData.targetAudience,
                placement: campaignData.placement ||
                  (platform === "instagram_ads"
                    ? [PLACEMENT_RULES.instagram.default.label]
                    : [PLACEMENT_RULES.facebook.default.label]),
                warnings: result.warnings,
              },
            },
            { onConflict: "ad_id,platform" },
          );
          break;
        }

        if (paymentCheck.status === "skipped") {
          preflightWarnings.push({
            code: "PAYMENT_CHECK_SKIPPED",
            message: paymentCheck.reason,
          });
        } else if (paymentCheck.status === "error") {
          preflightWarnings.push({
            code: "PAYMENT_CHECK_ERROR",
            message: paymentCheck.reason,
          });
        }

        if (platform === "instagram_ads" && instagramActorId) {
          const adAccountIg = await fetchAdAccountInstagramAccounts(
            facebookAccessToken,
            facebookAdAccountId,
          );
          if ("error" in adAccountIg) {
            throw new Error(
              `Unable to verify Instagram asset access on ad account act_${
                normalizeAdAccountId(facebookAdAccountId)
              }: ${adAccountIg.error}`,
            );
          }
          if (adAccountIg.accounts.length === 0) {
            throw new Error(
              `Ad account act_${normalizeAdAccountId(facebookAdAccountId)} has no instagram_accounts for this token. Assign Instagram @adverteese (ID ${instagramActorId}) to the ad account in Meta Business Settings and reconnect.`,
            );
          }
          const actorAvailable = adAccountIg.accounts.some((account) =>
            account.id === instagramActorId
          );
          if (!actorAvailable) {
            const available = adAccountIg.accounts.map((account) =>
              account.username ? `${account.id}(@${account.username})` : account.id
            ).join(", ");
            throw new Error(
              `instagram_actor_id ${instagramActorId} is not available on ad account act_${
                normalizeAdAccountId(facebookAdAccountId)
              }. Available instagram_accounts: ${available}.`,
            );
          }
        }

        logStep("Creating Facebook/Instagram campaign", {
          campaignName: campaignData.name,
          platform,
        });
        result = await createFacebookCampaign(
          facebookAccessToken,
          facebookAdAccountId,
          facebookPageId,
          campaignData,
          platform,
          instagramActorId,
          preflightWarnings,
          async (resolvedIdentity) => {
            await persistConnectionIdentityFields(
              supabaseClient,
              selectedConnectionId,
              {
                page_id: resolvedIdentity.pageId,
                instagram_actor_id: resolvedIdentity.instagramActorId,
              },
              "creative identity refresh",
            );
          },
        );
        if (
          !result.success &&
          credentialMode === "platform_wallet" &&
          isMetaPermissionErrorMessage(result.error)
        ) {
          const accessibleAccounts = await fetchAccessibleMetaAdAccounts(
            facebookAccessToken,
          );
          const fallbackAccount = selectMetaAdAccountForPublishing(
            facebookAdAccountId,
            accessibleAccounts,
          );
          const configuredAdAccountId = facebookAdAccountId
            ? normalizeAdAccountId(facebookAdAccountId)
            : "";
          if (
            fallbackAccount &&
            fallbackAccount.id !== configuredAdAccountId
          ) {
            const previousAdAccountId = configuredAdAccountId || "unknown";
            logStep("Retrying campaign create with accessible managed Meta account", {
              platform,
              previousAdAccountId,
              fallbackAdAccountId: fallbackAccount.id,
              accessibleAccountCount: accessibleAccounts.length,
            });

            facebookAdAccountId = fallbackAccount.id;
            result = await createFacebookCampaign(
              facebookAccessToken,
              facebookAdAccountId,
              facebookPageId,
              campaignData,
              platform,
              instagramActorId,
              [
                ...preflightWarnings,
                {
                  code: "AD_ACCOUNT_FALLBACK",
                  message:
                    `Configured Meta ad account act_${previousAdAccountId} was inaccessible for this token. Retried with accessible ad account act_${fallbackAccount.id}.`,
                },
              ],
              async (resolvedIdentity) => {
                await persistConnectionIdentityFields(
                  supabaseClient,
                  selectedConnectionId,
                  {
                    page_id: resolvedIdentity.pageId,
                    instagram_actor_id: resolvedIdentity.instagramActorId,
                  },
                  "creative identity refresh",
                );
              },
            );

            if (result.success) {
              const { error: configUpdateError } = await supabaseClient
                .from("platform_configurations")
                .update({
                  api_key: fallbackAccount.id,
                  updated_at: new Date().toISOString(),
                })
                .eq("platform", platform);
              if (configUpdateError) {
                logStep("Failed to persist managed Meta ad account fallback", {
                  platform,
                  fallbackAdAccountId: fallbackAccount.id,
                  error: configUpdateError.message,
                });
              }
            }
          }
        }
        publicationStatus = result.success ? "published" : "failed";

        await supabaseClient.from("ad_platform_publications").upsert(
          {
            ad_id: adId,
            platform: platform,
            status: publicationStatus,
            platform_campaign_id: result.campaignId,
            platform_ad_id: result.adId,
            published_at: result.success ? new Date().toISOString() : null,
            error_message: result.error || null,
            metadata: {
              budget: campaignData.budget,
              targetAudience: campaignData.targetAudience,
              selected_connection_id: selectedConnectionId,
              placement: campaignData.placement ||
                (platform === "instagram_ads"
                  ? [PLACEMENT_RULES.instagram.default.label]
                  : [PLACEMENT_RULES.facebook.default.label]),
              warnings: result.warnings,
            },
          },
          { onConflict: "ad_id,platform" },
        );

        break;
      }

      case "update_campaign":
        if (!campaignId || !campaignData) {
          throw new Error("Campaign ID and data required for update");
        }

        logStep("Updating Facebook/Instagram campaign", {
          campaignId,
          platform,
        });
        result = await updateFacebookCampaign(
          facebookAccessToken,
          campaignId,
          campaignData,
        );

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: result.success ? "published" : "failed",
            error_message: result.error || null,
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", platform);

        break;

      case "pause_campaign":
        if (!campaignId) throw new Error("Campaign ID required for pausing");

        logStep("Pausing Facebook/Instagram campaign", {
          campaignId,
          platform,
        });
        result = await pauseFacebookCampaign(facebookAccessToken, campaignId);

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: "paused",
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", platform);

        break;

      case "resume_campaign":
        if (!campaignId) throw new Error("Campaign ID required for resuming");

        logStep("Resuming Facebook/Instagram campaign", {
          campaignId,
          platform,
        });
        result = await resumeFacebookCampaign(facebookAccessToken, campaignId);

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: "published",
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", platform);

        break;

      case "get_performance":
        if (!campaignId) {
          throw new Error("Campaign ID required for performance data");
        }

        logStep("Getting Facebook/Instagram performance", {
          campaignId,
          platform,
        });
        result = await getFacebookPerformance(facebookAccessToken, campaignId);

        if (result.success) {
          const { data: publication } = await supabaseClient
            .from("ad_platform_publications")
            .select("metadata")
            .eq("ad_id", adId)
            .eq("platform", platform)
            .maybeSingle();
          const existingMetadata = (publication?.metadata as
            | Record<string, unknown>
            | null
            | undefined) ?? null;
          const adSetIdFromMetadata =
            (existingMetadata?.adSetId as string | undefined) ??
              (existingMetadata?.targeting as { adSetId?: string } | undefined)
                ?.adSetId ??
              undefined;
          let targetingFromApi: Record<string, unknown> | null = null;
          if (adSetIdFromMetadata) {
            const targetingResult = await getFacebookAdSetTargeting(
              facebookAccessToken,
              adSetIdFromMetadata,
            );
            if (targetingResult.success) {
              targetingFromApi = targetingResult.data?.targeting ?? null;
            } else if (targetingResult.error) {
              logStep("Failed to refresh targeting data", {
                adSetId: adSetIdFromMetadata,
                error: targetingResult.error,
              });
            }
          }
          const mergedMetadata: Record<string, unknown> = {
            ...(existingMetadata ?? {}),
            performance: result.data,
            lastUpdated: new Date().toISOString(),
          };
          if (targetingFromApi) {
            mergedMetadata.targeting = {
              applied: targetingFromApi,
              ...(mergedMetadata.targeting
                ? {
                  requested:
                    (mergedMetadata.targeting as { requested?: unknown })
                      .requested ?? null,
                }
                : {}),
            };
          }
          await supabaseClient
            .from("ad_platform_publications")
            .update({
              metadata: mergedMetadata,
            })
            .eq("ad_id", adId)
            .eq("platform", platform);
        }

        break;

      case "get_demographics":
        if (!campaignId) {
          throw new Error("Campaign ID required for audience data");
        }
        logStep("Getting Facebook/Instagram audience data", {
          campaignId,
          platform,
        });
        result = await getFacebookDemographics(facebookAccessToken, campaignId);
        break;

      default:
        throw new Error(`Unsupported action: ${action}`);
    }

    const campaignIdForResponse = extractIdentifier(result, "campaignId");
    const adSetIdForResponse = extractIdentifier(result, "adSetId");
    const adIdForResponse = extractIdentifier(result, "adId");
    const creativeIdForResponse = extractIdentifier(result, "creativeId");

    logStep("Facebook/Instagram operation completed", {
      action,
      platform,
      success: result.success,
    });

    return new Response(
      JSON.stringify({
        success: result.success,
        data: result.data,
        warning: result.warning,
        warnings: result.warnings,
        error: result.error,
        campaignId: campaignIdForResponse,
        adSetId: adSetIdForResponse,
        adId: adIdForResponse,
        creativeId: creativeIdForResponse,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: result.success ? 200 : 400,
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR in Facebook/Instagram integration", {
      message: errorMessage,
    });
    const statusCode = isClientConfigurationError(errorMessage) ? 400 : 500;

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: statusCode,
      },
    );
  }
});

// Facebook Marketing API helper functions
async function searchFacebookInterest(
  accessToken: string,
  adAccountId: string,
  interestName: string,
): Promise<
  {
    interest: { id: string; name: string } | null;
    warning?: IntegrationWarning;
  }
> {
  let warning: IntegrationWarning | undefined;
  const baseUrl = FACEBOOK_GRAPH_BASE_URL;
  const params = new URLSearchParams({
    type: "adinterest",
    q: interestName,
    limit: "5",
    access_token: accessToken,
  });
  const normalizedAdAccountId = normalizeAdAccountId(adAccountId);
  const response = await fetch(
    `${baseUrl}/act_${normalizedAdAccountId}/targetingsearch?${params.toString()}`,
  );
  const result = await handleFacebookResponse(
    response,
    "Interest targeting search",
  );
  if (!result.data || result.data.length === 0) {
    logStep("No interest results", { interestName });
    return { interest: null, warning };
  }
  for (const interest of result.data) {
    const { id, name } = interest;
    if (typeof id === "string" && /^\d+$/.test(id)) {
      if (invalidInterestIds.has(id)) {
        logStep("Interest search skipped invalidated id", {
          interestName,
          interestId: id,
        });
        continue;
      }
      const cached = interestValidationCache.get(id);
      if (cached) {
        logStep("Interest search resolved from cache", {
          interestName,
          interestId: id,
        });
        return { interest: cached, warning };
      }
      try {
        const verifyResponse = await fetch(
          `${baseUrl}/${id}?access_token=${accessToken}`,
        );
        const verifyResult = await handleFacebookResponse(
          verifyResponse,
          "Interest ID verification",
        );
        if (verifyResult && verifyResult.id === id) {
          const validated = { id, name: verifyResult.name || name };
          interestValidationCache.set(id, validated);
          logStep("Interest search resolved", {
            interestName,
            interestId: id,
            interestNameResult: validated.name,
          });
          return { interest: validated, warning };
        }
        logStep("Interest ID validation returned mismatch", { interestId: id });
      } catch (error) {
        const errorMessage = error instanceof Error
          ? error.message
          : String(error);
        try {
          const jsonMatch = errorMessage.match(/\{.*\}$/s);
          if (jsonMatch) {
            const errorJson = JSON.parse(jsonMatch[0]);
            if (
              errorJson?.error?.code === 100 &&
              errorJson?.error?.error_subcode === 33
            ) {
              const validated = { id, name };
              interestValidationCache.set(id, validated);
              warning ??= {
                code: "INTEREST_VERIFICATION_SKIPPED",
                message:
                  "Facebook/Instagram returned a transient validation error; proceeding with the selected interest.",
              };
              logStep(
                "Interest ID verification skipped due to Graph API error 100/33",
                {
                  interestId: id,
                },
              );
              return { interest: validated, warning };
            }
          }
        } catch {
          // ignore parse errors
        }
        logStep("Interest ID validation failed", {
          interestId: id,
          error: errorMessage,
        });
      }
    } else {
      logStep("Invalid interest ID returned", { id, interestName: name });
    }
  }

  logStep("No valid interest ID found", { interestName });
  return { interest: null, warning };
}

function determineMinimumAgeRequirement(countryCodes: Iterable<string>): {
  minAge: number;
  details: { country: string; minAge: number }[];
} {
  const details: { country: string; minAge: number }[] = [];
  for (const code of countryCodes) {
    const normalized = code?.toUpperCase();
    if (!normalized) continue;
    const restriction = AGE_RESTRICTIONS[normalized];
    if (restriction) {
      details.push({ country: restriction.label, minAge: restriction.minAge });
    }
  }
  const minAge = details.reduce(
    (max, current) => Math.max(max, current.minAge),
    18,
  );
  return { minAge, details };
}

function clampAge(
  value: number | undefined,
  fallback: number,
  minAllowed = 13,
  maxAllowed = 65,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return Math.min(Math.max(fallback, minAllowed), maxAllowed);
  }
  const clamped = Math.min(Math.max(Math.floor(value), minAllowed), maxAllowed);
  return clamped;
}

function mapGenderToFacebookCodes(
  gender: CampaignData["gender"],
): number[] | undefined {
  if (!gender || gender === "all") return undefined;
  if (gender === "male") return [1];
  if (gender === "female") return [2];
  return undefined;
}

function parseDateToISOString(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

type MetaPageAccount = {
  pageId: string;
  instagramActorId: string | null;
};

const normalizeAdAccountId = (value: string): string =>
  value.replace(/^act_/i, "").trim();

type MetaAdAccount = {
  id: string;
  name: string | null;
  accountStatus: number | null;
};

async function fetchAccessibleMetaAdAccounts(
  accessToken: string,
): Promise<MetaAdAccount[]> {
  try {
    const response = await fetch(
      `${FACEBOOK_GRAPH_BASE_URL}/me/adaccounts?fields=id,name,account_status&limit=200&access_token=${
        encodeURIComponent(accessToken)
      }`,
    );
    if (!response.ok) return [];
    const payload = await response.json() as {
      data?: Array<{ id?: string; name?: string; account_status?: number }>;
    };
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    const deduped = new Map<string, MetaAdAccount>();
    for (const row of rows) {
      const rawId = typeof row?.id === "string" ? row.id : "";
      const normalizedId = normalizeAdAccountId(rawId);
      if (!normalizedId) continue;
      if (!deduped.has(normalizedId)) {
        deduped.set(normalizedId, {
          id: normalizedId,
          name: typeof row?.name === "string" && row.name.trim().length > 0
            ? row.name.trim()
            : null,
          accountStatus: typeof row?.account_status === "number"
            ? row.account_status
            : null,
        });
      }
    }
    return Array.from(deduped.values());
  } catch {
    return [];
  }
}

function selectMetaAdAccountForPublishing(
  configuredAdAccountId: string | null,
  accessibleAccounts: MetaAdAccount[],
): MetaAdAccount | null {
  if (accessibleAccounts.length === 0) return null;
  const configuredId = configuredAdAccountId
    ? normalizeAdAccountId(configuredAdAccountId)
    : null;
  if (configuredId) {
    const existing = accessibleAccounts.find((account) =>
      account.id === configuredId
    );
    if (existing) {
      return existing;
    }
  }
  return accessibleAccounts.find((account) => account.accountStatus === 1) ??
    accessibleAccounts[0];
}

async function fetchMetaPageAccounts(
  accessToken: string,
): Promise<MetaPageAccount[]> {
  try {
    const response = await fetch(
      `${FACEBOOK_GRAPH_BASE_URL}/me/accounts?fields=id,instagram_business_account{id},connected_instagram_account{id}&limit=200&access_token=${
        encodeURIComponent(accessToken)
      }`,
    );
    if (!response.ok) return [];
    const payload = await response.json() as {
      data?: Array<{
        id?: string;
        instagram_business_account?: {
          id?: string;
        };
        connected_instagram_account?: {
          id?: string;
        };
      }>;
    };
    const pages = Array.isArray(payload.data) ? payload.data : [];
    return pages
      .map((page) => {
        const pageId = page?.id?.trim() ?? "";
        if (!pageId) return null;
        const instagramActorId = (
          page?.instagram_business_account?.id ??
          page?.connected_instagram_account?.id ??
          ""
        ).trim() || null;
        return { pageId, instagramActorId };
      })
      .filter((page): page is MetaPageAccount => Boolean(page));
  } catch {
    return [];
  }
}

async function fetchAdAccountInstagramAccounts(
  accessToken: string,
  adAccountId: string,
): Promise<
  | { accounts: Array<{ id: string; username?: string | null }> }
  | { error: string }
> {
  const normalizedAccountId = normalizeAdAccountId(adAccountId);
  try {
    const response = await fetch(
      `${FACEBOOK_GRAPH_BASE_URL}/act_${normalizedAccountId}/instagram_accounts?fields=id,username&limit=200&access_token=${
        encodeURIComponent(accessToken)
      }`,
    );
    const payload = await response.json() as {
      data?: Array<{ id?: string; username?: string | null }>;
      error?: { message?: string };
    };
    if (!response.ok) {
      return {
        error: payload?.error?.message ??
          `Unable to read /instagram_accounts for act_${normalizedAccountId}.`,
      };
    }
    const accounts = Array.isArray(payload?.data)
      ? payload.data ?? []
      : [];
    return {
      accounts: accounts
        .map((account) => {
          const id = account?.id?.trim() ?? "";
          if (!id) return null;
          return { id, username: account?.username?.trim() || null };
        })
        .filter((account): account is { id: string; username?: string | null } =>
          Boolean(account)
        ),
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function fetchInstagramActorForPage(
  accessToken: string,
  pageId: string,
): Promise<string | null> {
  const normalizedPageId = pageId.trim();
  if (!normalizedPageId) return null;
  try {
    const response = await fetch(
      `${FACEBOOK_GRAPH_BASE_URL}/${encodeURIComponent(normalizedPageId)}?fields=instagram_business_account{id},connected_instagram_account{id}&access_token=${
        encodeURIComponent(accessToken)
      }`,
    );
    if (!response.ok) return null;
    const payload = await response.json() as {
      instagram_business_account?: { id?: string };
      connected_instagram_account?: { id?: string };
    };
    const actorId = (
      payload.instagram_business_account?.id ??
      payload.connected_instagram_account?.id ??
      ""
    ).trim();
    return actorId || null;
  } catch {
    return null;
  }
}

async function resolveInstagramPlacementIdentity(
  accessToken: string,
  providerAccountId: string,
): Promise<{ pageId: string; instagramActorId: string } | null> {
  const pages = await fetchMetaPageAccounts(accessToken);
  // Preferred: provider id is already an Instagram actor id.
  for (const page of pages) {
    if (
      page.instagramActorId &&
      page.instagramActorId === providerAccountId
    ) {
      return { pageId: page.pageId, instagramActorId: page.instagramActorId };
    }
  }

  // Compatibility: provider id may be a legacy Facebook page id.
  for (const page of pages) {
    if (
      page.instagramActorId &&
      page.pageId === providerAccountId
    ) {
      return { pageId: page.pageId, instagramActorId: page.instagramActorId };
    }
  }
  return null;
}

async function resolveInstagramActorForPage(
  accessToken: string,
  pageId: string,
  preferredActorId?: string | null,
): Promise<string | null> {
  const normalizedPageId = pageId.trim();
  const normalizedPreferred = preferredActorId?.trim() ?? "";

  const directActorId = await fetchInstagramActorForPage(accessToken, normalizedPageId);
  if (directActorId) {
    if (!normalizedPreferred || normalizedPreferred === directActorId) {
      return directActorId;
    }
    return directActorId;
  }

  const pages = await fetchMetaPageAccounts(accessToken);
  if (!pages.length) return null;

  if (normalizedPreferred) {
    const preferredMatch = pages.find((page) =>
      page.pageId === normalizedPageId &&
      page.instagramActorId === normalizedPreferred
    );
    if (preferredMatch?.instagramActorId) {
      return preferredMatch.instagramActorId;
    }
  }

  const pageMatch = pages.find((page) =>
    page.pageId === normalizedPageId && Boolean(page.instagramActorId)
  );
  if (pageMatch?.instagramActorId) {
    return pageMatch.instagramActorId;
  }

  return null;
}

function isInvalidInstagramActorError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return false;
  return normalized.includes("instagram_actor_id") &&
    normalized.includes("valid instagram account id");
}

function parseFacebookErrorFromText(
  text: string | undefined,
): FacebookErrorResponse["error"] | undefined {
  if (!text || typeof text !== "string") return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as FacebookErrorResponse;
    return parsed?.error;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}$/);
    if (!match) return undefined;
    try {
      const parsed = JSON.parse(match[0]) as FacebookErrorResponse;
      return parsed?.error;
    } catch {
      return undefined;
    }
  }
}

function isInvalidImageFormatMetaError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (
    normalized.includes("invalid image format") ||
    normalized.includes("could not process the image")
  ) {
    return true;
  }

  const parsedError = parseFacebookErrorFromText(message);
  if (!parsedError) return false;
  const title = (parsedError.error_user_title ?? "").toLowerCase();
  const userMsg = (parsedError.error_user_msg ?? "").toLowerCase();
  const errorMessage = (parsedError.message ?? "").toLowerCase();
  return title.includes("invalid image format") ||
    userMsg.includes("could not process the image") ||
    errorMessage.includes("invalid image format");
}

function parseBudgetFloorFromMetaError(
  message: string | undefined,
): number | null {
  if (!message) return null;
  // Examples:
  // "Your ad set budget must be more than NGN1,300.00 ..."
  // "Budget must be greater than 5.00"
  const match = message.match(/(?:more than|greater than)\s+[A-Z]{0,4}\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (!match) return null;
  const normalized = match[1].replace(/,/g, "");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  // Facebook budgets are submitted in minor units.
  return Math.round(parsed * 100);
}

function isBudgetTooLowMetaError(
  error: FacebookErrorResponse["error"] | undefined,
): boolean {
  return Boolean(
    error &&
      (error.error_subcode === 1885272 ||
        /budget is too low/i.test(error.error_user_title ?? "") ||
        /must be more than|greater than/i.test(error.error_user_msg ?? "")),
  );
}

async function resolveFacebookLocations(
  accessToken: string,
  locations: string[],
): Promise<{
  geoLocations: GeoLocationSpec | null;
  warnings: IntegrationWarning[];
  countryCodes: string[];
}> {
  const warnings: IntegrationWarning[] = [];
  const countries = new Set<string>();
  const explicitCountryCodes = new Set<string>();
  const implicitCountryCodes = new Set<string>();
  const regions = new Set<string>();
  const cities = new Set<string>();
  const detectedCountryCodes = new Set<string>();
  const baseUrl = FACEBOOK_GRAPH_BASE_URL;

  for (const location of locations) {
    const trimmed = location?.trim();
    if (!trimmed) continue;
    const isoMatch = trimmed.match(/^[a-zA-Z]{2}$/);
    if (isoMatch) {
      const rawCode = trimmed.toUpperCase();
      const countryCode = ISO_COUNTRY_OVERRIDES[rawCode] ?? rawCode;
      countries.add(countryCode);
      explicitCountryCodes.add(countryCode);
      detectedCountryCodes.add(countryCode);
      logStep("Location resolved via ISO code", {
        location: trimmed,
        countryCode,
      });
      continue;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = locationValidationCache.get(cacheKey);
    if (cached) {
      if (cached.type === "country") {
        const code = (cached.countryCode || cached.key).toUpperCase();
        countries.add(code);
        explicitCountryCodes.add(code);
        if (cached.countryCode) {
          detectedCountryCodes.add(cached.countryCode.toUpperCase());
        } else {
          detectedCountryCodes.add(cached.key.toUpperCase());
        }
      } else if (cached.type === "region") {
        regions.add(cached.key);
        if (cached.countryCode) {
          detectedCountryCodes.add(cached.countryCode.toUpperCase());
        }
      } else if (cached.type === "city") {
        cities.add(cached.key);
        if (cached.countryCode) {
          detectedCountryCodes.add(cached.countryCode.toUpperCase());
        }
      }
      logStep("Location search resolved from cache", {
        location: trimmed,
        cached,
      });
      continue;
    }

    const params = new URLSearchParams({
      type: "adgeolocation",
      q: trimmed,
      location_types: '["country","region","city"]',
      limit: "5",
      access_token: accessToken,
    });

    try {
      const response = await fetch(`${baseUrl}/search?${params.toString()}`);
      const result = await handleFacebookResponse(
        response,
        "Location targeting search",
      );
      const data = Array.isArray(result.data) ? result.data : [];
      if (data.length === 0) {
        warnings.push({
          code: "LOCATION_NOT_FOUND",
          message: `No Facebook location match found for "${trimmed}".`,
        });
        logStep("No location results", { location: trimmed });
        continue;
      }

      const normalized = trimmed.toLowerCase();
      const match = data.find((item: { name?: string }) =>
        typeof item?.name === "string" && item.name.toLowerCase() === normalized
      ) || data[0];

      if (!match || typeof match.type !== "string") {
        warnings.push({
          code: "LOCATION_NOT_USABLE",
          message: `Facebook returned an unusable location for "${trimmed}".`,
        });
        logStep("Location result unusable", {
          location: trimmed,
          result: match,
        });
        continue;
      }

      const type = match.type as "country" | "region" | "city";
      const key = typeof match.key === "string" ? match.key : undefined;
      const countryCode = typeof match.country_code === "string"
        ? match.country_code.toUpperCase()
        : undefined;

      if (!key && !countryCode) {
        warnings.push({
          code: "LOCATION_KEY_MISSING",
          message:
            `Facebook location result for "${trimmed}" is missing a key.`,
        });
        logStep("Location result missing key", {
          location: trimmed,
          result: match,
        });
        continue;
      }

      locationValidationCache.set(cacheKey, {
        type,
        key: key || (countryCode as string),
        countryCode,
      });

      if (type === "country" && (countryCode || key)) {
        const code = (countryCode || key).toUpperCase();
        countries.add(code);
        explicitCountryCodes.add(code);
        detectedCountryCodes.add(code);
      } else if (type === "region" && key) {
        regions.add(key);
        if (countryCode) {
          detectedCountryCodes.add(countryCode.toUpperCase());
        }
      } else if (type === "city" && key) {
        cities.add(key);
        if (countryCode) {
          detectedCountryCodes.add(countryCode.toUpperCase());
          implicitCountryCodes.add(countryCode.toUpperCase());
        }
      }

      logStep("Location search resolved", {
        location: trimmed,
        type,
        key: key || countryCode,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push({
        code: "LOCATION_LOOKUP_FAILED",
        message: `Failed to resolve location "${trimmed}": ${message}`,
      });
      logStep("Location search failed", { location: trimmed, error: message });
    }
  }

  const geoLocations: GeoLocationSpec = {};
  if (countries.size > 0) {
    const filteredCountries = Array.from(countries).filter(
      (code) =>
        !implicitCountryCodes.has(code) || explicitCountryCodes.has(code),
    );
    if (filteredCountries.length > 0) {
      geoLocations.countries = filteredCountries;
    }
  }
  if (regions.size > 0) {
    geoLocations.regions = Array.from(regions).map((key) => ({ key }));
  }
  if (cities.size > 0) {
    geoLocations.cities = Array.from(cities).map((key) => ({ key }));
  }

  return {
    geoLocations: Object.keys(geoLocations).length > 0 ? geoLocations : null,
    warnings,
    countryCodes: Array.from(detectedCountryCodes),
  };
}

async function createFacebookCampaign(
  accessToken: string,
  adAccountId: string,
  pageId: string,
  campaignData: CampaignData,
  platform: "facebook_ads" | "instagram_ads",
  instagramActorId: string | null,
  initialWarnings: IntegrationWarning[] = [],
  onMetaIdentityResolved?: (identity: {
    pageId: string;
    instagramActorId: string | null;
  }) => Promise<void> | void,
): Promise<
  IntegrationResult<{
    campaignId: string;
    adSetId: string;
    adId: string;
    creativeId: string;
    platform: string;
    warnings?: IntegrationWarning[];
  }>
> {
  const resolveInstagramIdentityAfterCreativeFailure = async (
    accessToken: string,
    currentPageId: string,
    currentInstagramActorId: string | null,
  ): Promise<
    | { pageId: string; instagramActorId: string | null }
    | { error: string }
  > => {
    const scoped = await resolveRequiredMetaIdentity(
      accessToken,
      "instagram_ads",
      currentPageId,
      currentInstagramActorId,
    );
    if (!("error" in scoped)) {
      return {
        pageId: scoped.pageId,
        instagramActorId: scoped.instagramActorId,
      };
    }

    // Escalation path: stale page selection can block recovery. Retry without pinning.
    const global = await resolveRequiredMetaIdentity(
      accessToken,
      "instagram_ads",
      null,
      null,
    );
    if (!("error" in global)) {
      return {
        pageId: global.pageId,
        instagramActorId: global.instagramActorId,
      };
    }

    return {
      error: `Current page_id=${currentPageId}, instagram_actor_id=${
        currentInstagramActorId ?? "null"
      }. ${global.error}`,
    };
  };

  let createdCampaignId: string | null = null;
  try {
    const baseUrl = FACEBOOK_GRAPH_BASE_URL;
    const normalizedAdAccountId = normalizeAdAccountId(adAccountId);
    const warnings: IntegrationWarning[] = [...initialWarnings];
    let resolvedPageId = pageId;
    let resolvedInstagramActorId = typeof instagramActorId === "string" &&
        instagramActorId.trim().length > 0
      ? instagramActorId.trim()
      : null;

    const requestedTargeting:
      & Required<
        Pick<
          TargetingRequestDescriptor,
          "locations" | "placement" | "interests"
        >
      >
      & TargetingRequestDescriptor = {
        audience: typeof campaignData.targetingRequest?.audience === "string"
          ? campaignData.targetingRequest.audience
          : campaignData.audienceDescription ?? null,
        derivedAudience:
          typeof campaignData.targetingRequest?.derivedAudience === "string"
            ? campaignData.targetingRequest.derivedAudience
            : campaignData.targetAudience ?? null,
        locations: Array.isArray(campaignData.targetingRequest?.locations)
          ? campaignData.targetingRequest?.locations ?? []
          : Array.isArray(campaignData.locations)
          ? campaignData.locations
          : [],
        placement: Array.isArray(campaignData.targetingRequest?.placement) &&
            campaignData.targetingRequest?.placement.length
          ? (campaignData.targetingRequest?.placement as string[])
          : Array.isArray(campaignData.placement)
          ? campaignData.placement
          : [],
        rawPlacement: Array.isArray(campaignData.targetingRequest?.rawPlacement)
          ? campaignData.targetingRequest?.rawPlacement
          : [],
        interests: Array.isArray(campaignData.targetingRequest?.interests) &&
            campaignData.targetingRequest?.interests.length
          ? (campaignData.targetingRequest?.interests as string[])
          : Array.isArray(campaignData.interests)
          ? campaignData.interests
          : [],
        minAge: campaignData.targetingRequest?.minAge ??
          (typeof campaignData.minAge === "number"
            ? campaignData.minAge
            : null),
        maxAge: campaignData.targetingRequest?.maxAge ??
          (typeof campaignData.maxAge === "number"
            ? campaignData.maxAge
            : null),
        gender: campaignData.targetingRequest?.gender ?? campaignData.gender ??
          null,
        startDate: campaignData.targetingRequest?.startDate ??
          campaignData.startDate ?? null,
        endDate: campaignData.targetingRequest?.endDate ??
          campaignData.endDate ?? null,
      };

    // Step 1: Create Campaign
    const campaignResponse = await fetch(
      `${baseUrl}/act_${normalizedAdAccountId}/campaigns`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: campaignData.name,
          objective: resolveFacebookObjective(campaignData.objective),
          status: "ACTIVE",
          special_ad_categories: ["NONE"],
          // Meta now requires explicit ad-set budget sharing behavior when not using CBO.
          is_adset_budget_sharing_enabled: false,
          access_token: accessToken,
        }),
      },
    );

    const campaignResult = await handleFacebookResponse(
      campaignResponse,
      "Campaign creation",
    );
    const campaignId = campaignResult.id;
    createdCampaignId = campaignId;

    // Step 2: Resolve Interest Targeting (if provided)
    const interestTerms = Array.from(
      new Set(
        [
          ...(Array.isArray(requestedTargeting.interests)
            ? requestedTargeting.interests
            : []),
          requestedTargeting.derivedAudience,
          requestedTargeting.audience,
        ]
          .map((term) => (typeof term === "string" ? term.trim() : ""))
          .filter((term): term is string => term.length > 0),
      ),
    ).slice(0, 5);

    const resolvedInterests: { id: string; name: string }[] = [];
    for (const term of interestTerms) {
      const { interest, warning: interestWarning } =
        await searchFacebookInterest(
          accessToken,
          adAccountId,
          term,
        );
      if (interestWarning) {
        warnings.push(interestWarning);
      }
      if (interest) {
        resolvedInterests.push(interest);
        logStep("Resolved interest targeting", interest);
      }
    }

    if (interestTerms.length > 0 && resolvedInterests.length === 0) {
      logStep("No valid interest found", { interestTerms });
    }

    // Step 3: Resolve geo targeting and age/placement
    const locationRequests = Array.isArray(requestedTargeting.locations)
      ? requestedTargeting.locations
      : [];
    let geoLocations: GeoLocationSpec | null = null;
    const targetedCountryCodes = new Set<string>();
    if (locationRequests.length > 0) {
      const {
        geoLocations: resolvedGeo,
        warnings: locationWarnings,
        countryCodes,
      } = await resolveFacebookLocations(accessToken, locationRequests);
      geoLocations = resolvedGeo;
      for (const code of countryCodes) {
        if (typeof code === "string" && code.trim().length === 2) {
          targetedCountryCodes.add(code.toUpperCase());
        }
      }
      if (locationWarnings.length > 0) {
        warnings.push(...locationWarnings);
      }
    }

    if (locationRequests.length > 0 && !geoLocations) {
      throw new Error(
        "None of the provided locations could be matched on Facebook. Please adjust the targeting locations and try again.",
      );
    }

    if (!geoLocations) {
      throw new Error(
        "Facebook and Instagram ads require at least one target location. Add a city, region, or country before publishing.",
      );
    }

    if (geoLocations?.countries) {
      for (const country of geoLocations.countries) {
        if (typeof country === "string" && country.trim().length === 2) {
          targetedCountryCodes.add(country.toUpperCase());
        }
      }
    }

    const defaultAgeMin = 18;
    const defaultAgeMax = 65;
    const { minAge: policyMinAge, details: restrictedCountries } =
      determineMinimumAgeRequirement(targetedCountryCodes);
    const enforcedMinAge = Math.max(defaultAgeMin, policyMinAge);
    const requestedMinAge = typeof requestedTargeting.minAge === "number"
      ? requestedTargeting.minAge
      : null;
    const requestedMaxAge = typeof requestedTargeting.maxAge === "number"
      ? requestedTargeting.maxAge
      : null;
    let ageMin = clampAge(
      requestedMinAge ?? undefined,
      enforcedMinAge,
      enforcedMinAge,
    );
    let ageMax = clampAge(
      requestedMaxAge ?? undefined,
      defaultAgeMax,
      enforcedMinAge,
    );
    if (ageMin > ageMax) {
      warnings.push({
        code: "AGE_RANGE_INVALID",
        message: "Minimum age was higher than maximum age. Defaulted to 18-65.",
      });
      ageMin = enforcedMinAge;
      ageMax = defaultAgeMax;
    }

    if (
      restrictedCountries.length > 0 &&
      (requestedMinAge === null || requestedMinAge < enforcedMinAge)
    ) {
      const formattedCountries = restrictedCountries
        .map((detail) => `${detail.country} (${detail.minAge}+)`)
        .join(", ");
      warnings.push({
        code: "AGE_RESTRICTION_ENFORCED",
        message:
          `Minimum age increased to ${enforcedMinAge} to comply with Facebook youth targeting policies for: ${formattedCountries}.`,
      });
      logStep("Applied age restriction requirements", {
        requestedMinAge,
        enforcedMinAge,
        restrictedCountries,
      });
    }

    const genderCodes = mapGenderToFacebookCodes(
      requestedTargeting.gender ?? campaignData.gender,
    );

    const placements = Array.isArray(requestedTargeting.placement) &&
        requestedTargeting.placement.length > 0
      ? requestedTargeting.placement
      : platform === "instagram_ads"
      ? [PLACEMENT_RULES.instagram.default.label]
      : [PLACEMENT_RULES.facebook.default.label];

    const publisherPlatforms = new Set<string>();
    const facebookPositions: string[] = [];
    const instagramPositions: string[] = [];
    const sanitizedPlacements: string[] = [];
    let requestedFacebookCount = 0;
    let requestedInstagramCount = 0;

    for (const placement of placements) {
      if (typeof placement !== "string") {
        sanitizedPlacements.push(String(placement));
        continue;
      }

      const normalizedPlacement = placement.toLowerCase();
      if (normalizedPlacement === META_COMBINED_PLACEMENT) {
        publisherPlatforms.add("facebook");
        publisherPlatforms.add("instagram");

        requestedFacebookCount += 1;
        requestedInstagramCount += 1;

        facebookPositions.push(
          "feed",
          "facebook_reels",
          "story",
          "instream_video",
          "marketplace",
        );
        instagramPositions.push("reels", "story", "stream", "explore");
        continue;
      }
      const facebookOption = PLACEMENT_RULES.facebook.allowed.get(
        normalizedPlacement,
      );
      const instagramOption = PLACEMENT_RULES.instagram.allowed.get(
        normalizedPlacement,
      );

      if (facebookOption) {
        requestedFacebookCount += 1;
        facebookPositions.push(facebookOption.graphValue);
        continue;
      }

      if (instagramOption) {
        requestedInstagramCount += 1;
        instagramPositions.push(instagramOption.graphValue);
        continue;
      }

      if (
        normalizedPlacement.startsWith("facebook_") ||
        normalizedPlacement.includes("marketplace")
      ) {
        requestedFacebookCount += 1;
      } else if (normalizedPlacement.startsWith("instagram_")) {
        requestedInstagramCount += 1;
      }

      sanitizedPlacements.push(placement);
    }

    if (sanitizedPlacements.length > 0) {
      warnings.push({
        code: "PLACEMENT_SANITIZED",
        message: `Unsupported placements removed: ${
          sanitizedPlacements.join(", ")
        }.`,
      });
      logStep("Unsupported placements removed", { sanitizedPlacements });
    }

    const ensurePlacement = (
      network: "facebook" | "instagram",
      positions: string[],
      requestedCount: number,
      shouldDefault: boolean,
    ) => {
      if (positions.length === 0 && shouldDefault) {
        const { default: defaultPlacement } = PLACEMENT_RULES[network];
        positions.push(defaultPlacement.graphValue);
        warnings.push({
          code: "PLACEMENT_FALLBACK",
          message:
            `No supported ${network} placements remained. Defaulted to ${defaultPlacement.label}.`,
        });
        logStep("Applied placement fallback", {
          network,
          defaultPlacement: defaultPlacement.graphValue,
          requestedCount,
        });
      }
      if (positions.length > 0) {
        publisherPlatforms.add(network);
      }
    };

    ensurePlacement(
      "facebook",
      facebookPositions,
      requestedFacebookCount,
      platform === "facebook_ads" || requestedFacebookCount > 0,
    );

    ensurePlacement(
      "instagram",
      instagramPositions,
      requestedInstagramCount,
      platform === "instagram_ads" || requestedInstagramCount > 0,
    );

    if (publisherPlatforms.size === 0) {
      const defaultNetwork = platform === "instagram_ads"
        ? "instagram"
        : "facebook";
      const { default: defaultPlacement } = PLACEMENT_RULES[defaultNetwork];
      warnings.push({
        code: "PLACEMENT_FALLBACK",
        message:
          `Placements missing. Defaulted to ${defaultNetwork} ${defaultPlacement.label}.`,
      });
      logStep("Applied default placement due to missing publishers", {
        platform,
        defaultNetwork,
        defaultPlacement: defaultPlacement.graphValue,
      });
      publisherPlatforms.add(defaultNetwork);
      if (defaultNetwork === "facebook") {
        facebookPositions.push(defaultPlacement.graphValue);
      } else {
        instagramPositions.push(defaultPlacement.graphValue);
      }
    }

    const adSetTargeting: AdSetTargeting = {
      ...(geoLocations ? { geo_locations: geoLocations } : {}),
      age_min: ageMin,
      age_max: ageMax,
    };

    if (resolvedInterests.length > 0) {
      adSetTargeting.flexible_spec = [{ interests: resolvedInterests }];
    }

    if (publisherPlatforms.size > 0) {
      adSetTargeting.publisher_platforms = Array.from(publisherPlatforms);
    }

    if (facebookPositions.length > 0) {
      adSetTargeting.facebook_positions = Array.from(
        new Set(facebookPositions),
      );
    }

    if (instagramPositions.length > 0) {
      adSetTargeting.instagram_positions = Array.from(
        new Set(instagramPositions),
      );
    }

    if (adSetTargeting.instagram_positions?.length) {
      const actorFromPage = await resolveInstagramActorForPage(
        accessToken,
        resolvedPageId,
        resolvedInstagramActorId,
      );
      if (actorFromPage) {
        resolvedInstagramActorId = actorFromPage;
      }
    }

    if (platform === "instagram_ads" && !resolvedInstagramActorId) {
      throw new Error(
        "Instagram actor ID is invalid or not linked to the selected Facebook Page. Reconnect Instagram and select a valid linked business account.",
      );
    }

    if (
      platform === "facebook_ads" &&
      adSetTargeting.instagram_positions?.length &&
      !resolvedInstagramActorId
    ) {
      delete adSetTargeting.instagram_positions;
      adSetTargeting.publisher_platforms = (
        adSetTargeting.publisher_platforms ?? []
      ).filter((publisher) => publisher !== "instagram");
      warnings.push({
        code: "INSTAGRAM_PLACEMENT_REMOVED",
        message:
          "Instagram placements were removed because no valid instagram_actor_id is linked to the selected Facebook Page.",
      });
      logStep("Removed Instagram placements due to invalid actor", {
        pageId: resolvedPageId,
        platform,
      });

      if (
        (!adSetTargeting.publisher_platforms ||
          adSetTargeting.publisher_platforms.length === 0) &&
        !adSetTargeting.facebook_positions?.length
      ) {
        adSetTargeting.publisher_platforms = ["facebook"];
        adSetTargeting.facebook_positions = [
          PLACEMENT_RULES.facebook.default.graphValue,
        ];
        warnings.push({
          code: "PLACEMENT_FALLBACK",
          message:
            `Publish defaulted to Facebook ${PLACEMENT_RULES.facebook.default.label} placement.`,
        });
      }
    }

    if (genderCodes) {
      adSetTargeting.genders = genderCodes;
    }

    const adSetPayload: AdSetPayload = {
      name: `${campaignData.name} - Ad Set`,
      campaign_id: campaignId,
      daily_budget: Math.round(campaignData.budget * 100), // Convert to cents
      // Explicitly disable budget sharing when using ad-set budget (non-CBO).
      is_adset_budget_sharing_enabled: false,
      billing_event: "IMPRESSIONS",
      optimization_goal: "REACH",
      bid_amount: 100, // $1.00 in cents
      status: "ACTIVE",
      targeting: adSetTargeting,
      promoted_object: {
        page_id: resolvedPageId,
        application_id: null,
      },
      access_token: accessToken,
    };

    const regulatedCategories: string[] = [];
    if (targetedCountryCodes.has("SG")) {
      regulatedCategories.push("SINGAPORE_UNIVERSAL");
    }
    if (regulatedCategories.length > 0) {
      adSetPayload.regulated_categories = regulatedCategories;
      logStep("Applied regional regulated categories", {
        regulatedCategories,
      });
    }

    const providedBeneficiary = sanitizeIdentityField(
      campaignData.beneficiaryName,
    );
    const fallbackBeneficiaryFromAudience = sanitizeIdentityField(
      campaignData.targetAudience,
    );
    const fallbackBeneficiaryFromName = sanitizeIdentityField(
      campaignData.name,
    );
    const beneficiaryValue = providedBeneficiary ??
      fallbackBeneficiaryFromAudience ??
      fallbackBeneficiaryFromName ??
      DEFAULT_META_DSA_NAME;

    const providedPayor = sanitizeIdentityField(campaignData.payorName);
    const payorValue = providedPayor ??
      providedBeneficiary ??
      fallbackBeneficiaryFromAudience ??
      fallbackBeneficiaryFromName ??
      DEFAULT_META_DSA_NAME;

    adSetPayload.dsa_beneficiary = beneficiaryValue;
    adSetPayload.dsa_payor = payorValue;

    if (!providedBeneficiary) {
      const fallbackSource = fallbackBeneficiaryFromAudience
        ? "target_audience"
        : fallbackBeneficiaryFromName
        ? "campaign_name"
        : "default";
      logStep("DSA beneficiary fallback applied", { platform, fallbackSource });
    }

    if (!providedPayor) {
      const fallbackSource = providedBeneficiary
        ? "beneficiary"
        : fallbackBeneficiaryFromAudience
        ? "target_audience"
        : fallbackBeneficiaryFromName
        ? "campaign_name"
        : "default";
      logStep("DSA payor fallback applied", { platform, fallbackSource });
    }

    let startTimeIso = parseDateToISOString(
      requestedTargeting.startDate ?? campaignData.startDate,
    );
    if (requestedTargeting.startDate && !startTimeIso) {
      warnings.push({
        code: "START_DATE_INVALID",
        message: "Provided start date was invalid and ignored.",
      });
      startTimeIso = undefined;
    }

    let endTimeIso = parseDateToISOString(
      requestedTargeting.endDate ?? campaignData.endDate,
    );
    if (requestedTargeting.endDate && !endTimeIso) {
      warnings.push({
        code: "END_DATE_INVALID",
        message: "Provided end date was invalid and ignored.",
      });
      endTimeIso = undefined;
    }

    if (startTimeIso && endTimeIso) {
      if (new Date(endTimeIso).getTime() <= new Date(startTimeIso).getTime()) {
        warnings.push({
          code: "SCHEDULE_INVALID",
          message: "End date must be after start date. End date was ignored.",
        });
        endTimeIso = undefined;
      }
    }

    if (startTimeIso) {
      adSetPayload.start_time = startTimeIso;
    }
    if (endTimeIso) {
      adSetPayload.end_time = endTimeIso;
    }

    if (startTimeIso || endTimeIso) {
      logStep("Ad set scheduling configured", {
        start_time: startTimeIso,
        end_time: endTimeIso,
      });
    }

    const submitAdSetRequest = () =>
      fetch(`${baseUrl}/act_${normalizedAdAccountId}/adsets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(adSetPayload),
      });

    let adSetResponse = await submitAdSetRequest();

    let adSetResult;
    if (!adSetResponse.ok) {
      const errorText = await adSetResponse.text();
      let errorJson: FacebookErrorResponse | undefined;
      try {
        errorJson = JSON.parse(errorText);
      } catch (parseError) {
        logStep("Failed to parse ad set error response", {
          error: parseError instanceof Error ? parseError.message : parseError,
        });
      }
      const errorDetails = errorJson?.error;
      const isInterestError = Boolean(adSetPayload.targeting.flexible_spec) &&
        (errorDetails?.error_subcode === 1487079 ||
          errorDetails?.code === 1487079);

      if (isInterestError) {
        const invalidIdsFromError = extractInvalidInterestIds(
          errorDetails?.error_user_msg ?? errorDetails?.message ?? errorText,
        );

        const markIdsInvalid = (ids: string[]) => {
          ids.forEach((id) => {
            invalidInterestIds.add(id);
            interestValidationCache.delete(id);
          });
        };

        if (invalidIdsFromError.length > 0) {
          const invalidSet = new Set(invalidIdsFromError);
          const removedInterests: { id: string; name: string }[] = [];
          for (let i = resolvedInterests.length - 1; i >= 0; i -= 1) {
            const interest = resolvedInterests[i];
            if (invalidSet.has(interest.id)) {
              removedInterests.push(interest);
              resolvedInterests.splice(i, 1);
            }
          }
          markIdsInvalid(invalidIdsFromError);

          if (removedInterests.length > 0) {
            removedInterests.reverse();
            const removedNames = removedInterests.map(
              (interest) => interest.name ?? interest.id,
            );

            if (resolvedInterests.length > 0) {
              adSetPayload.targeting.flexible_spec = [{
                interests: resolvedInterests,
              }];
              warnings.push({
                code: "INTEREST_TARGETING_PRUNED",
                message: `Removed invalid Facebook/Instagram interest(s): ${
                  removedNames.join(", ")
                }. Remaining interests were kept.`,
              });
            } else {
              delete adSetPayload.targeting.flexible_spec;
              warnings.push({
                code: "INTEREST_TARGETING_SKIPPED",
                message: `Removed invalid Facebook/Instagram interest(s): ${
                  removedNames.join(", ")
                }. Interest targeting was skipped.`,
              });
            }

            logStep("Interest targeting pruned due to invalid ids", {
              invalidInterestIds: invalidIdsFromError,
              remainingInterestCount: resolvedInterests.length,
            });

            adSetResponse = await submitAdSetRequest();

            if (!adSetResponse.ok) {
              const retryText = await adSetResponse.text();
              let retryJson: FacebookErrorResponse | undefined;
              try {
                retryJson = JSON.parse(retryText);
              } catch (parseError) {
                logStep("Failed to parse ad set retry error response", {
                  error: parseError instanceof Error
                    ? parseError.message
                    : parseError,
                });
              }

              const retryInterestError =
                Boolean(adSetPayload.targeting.flexible_spec) &&
                (retryJson?.error?.error_subcode === 1487079 ||
                  retryJson?.error?.code === 1487079);

              if (retryInterestError) {
                logStep(
                  "Interest targeting still rejected after pruning; removing flexible_spec",
                  {
                    error: retryJson?.error,
                  },
                );
                delete adSetPayload.targeting.flexible_spec;

                adSetResult = await handleFacebookResponse(
                  await submitAdSetRequest(),
                  "Ad Set creation without interest targeting",
                );

                if (
                  !warnings.some((warning) =>
                    warning.code === "INTEREST_TARGETING_SKIPPED"
                  )
                ) {
                  warnings.push({
                    code: "INTEREST_TARGETING_SKIPPED",
                    message:
                      "Facebook rejected the provided interest targeting. Interest targeting was skipped; please choose a different interest.",
                  });
                }
              } else if (isBudgetTooLowMetaError(retryJson?.error)) {
                let lastBudgetError = retryJson?.error;
                let lastBudgetErrorText = retryText;
                let recovered = false;
                const maxBudgetRetries = 3;

                for (let attempt = 1; attempt <= maxBudgetRetries; attempt += 1) {
                  const floorMinorUnits = parseBudgetFloorFromMetaError(
                    lastBudgetError?.error_user_msg,
                  );
                  const previousBudget = adSetPayload.daily_budget;
                  const conservativeBuffer = 10_000;
                  const minExclusiveBudget = floorMinorUnits != null
                    ? floorMinorUnits + conservativeBuffer
                    : previousBudget + conservativeBuffer;
                  adSetPayload.daily_budget = Math.max(
                    previousBudget + conservativeBuffer,
                    minExclusiveBudget,
                  );

                  if (
                    !warnings.some((warning) =>
                      warning.code === "BUDGET_ADJUSTED_TO_PLATFORM_MINIMUM"
                    )
                  ) {
                    warnings.push({
                      code: "BUDGET_ADJUSTED_TO_PLATFORM_MINIMUM",
                      message:
                        lastBudgetError?.error_user_msg ??
                        "Facebook required a higher minimum budget; automatically increased to pass validation.",
                    });
                  }

                  logStep("Retrying Ad Set creation with increased daily budget", {
                    attempt,
                    previousBudget,
                    adjustedBudget: adSetPayload.daily_budget,
                    error: lastBudgetError,
                    context: "post_interest_prune",
                  });

                  const budgetRetryResponse = await submitAdSetRequest();
                  if (budgetRetryResponse.ok) {
                    adSetResult = await budgetRetryResponse.json();
                    recovered = true;
                    break;
                  }

                  const budgetRetryText = await budgetRetryResponse.text();
                  lastBudgetErrorText = budgetRetryText;
                  let budgetRetryJson: FacebookErrorResponse | undefined;
                  try {
                    budgetRetryJson = JSON.parse(budgetRetryText);
                  } catch {
                    budgetRetryJson = undefined;
                  }
                  const budgetRetryError = budgetRetryJson?.error;
                  if (!isBudgetTooLowMetaError(budgetRetryError)) {
                    logStep(
                      "Ad Set creation failed after interest prune + budget retry",
                      {
                        status: budgetRetryResponse.status,
                        error: budgetRetryText,
                      },
                    );
                    throw new Error(
                      `Ad Set creation failed (${budgetRetryResponse.status}): ${budgetRetryText}`,
                    );
                  }
                  lastBudgetError = budgetRetryError;
                }

                if (!recovered) {
                  throw new Error(
                    `Ad Set creation failed (400): ${lastBudgetErrorText}`,
                  );
                }
              } else {
                logStep(
                  "Ad Set creation failed after pruning invalid interests",
                  {
                    status: adSetResponse.status,
                    error: retryText,
                  },
                );
                throw new Error(
                  `Ad Set creation failed (${adSetResponse.status}): ${retryText}`,
                );
              }
            } else {
              adSetResult = await adSetResponse.json();
            }
          } else {
            logStep(
              "Interest targeting rejected; invalid IDs not found in payload",
              {
                invalidInterestIds: invalidIdsFromError,
              },
            );

            delete adSetPayload.targeting.flexible_spec;
            adSetResult = await handleFacebookResponse(
              await submitAdSetRequest(),
              "Ad Set creation without interest targeting",
            );

            warnings.push({
              code: "INTEREST_TARGETING_SKIPPED",
              message:
                "Facebook rejected the provided interest targeting. Interest targeting was skipped; please choose a different interest.",
            });
          }
        } else {
          logStep("Interest targeting rejected without explicit invalid IDs", {
            error: errorDetails,
          });

          delete adSetPayload.targeting.flexible_spec;
          adSetResult = await handleFacebookResponse(
            await submitAdSetRequest(),
            "Ad Set creation without interest targeting",
          );

          warnings.push({
            code: "INTEREST_TARGETING_SKIPPED",
            message:
              "Facebook rejected the provided interest targeting. Interest targeting was skipped; please choose a different interest.",
          });
        }
      } else {
        if (isBudgetTooLowMetaError(errorDetails)) {
          let lastBudgetError = errorDetails;
          let lastBudgetErrorText = errorText;
          let recovered = false;
          const maxBudgetRetries = 3;

          for (let attempt = 1; attempt <= maxBudgetRetries; attempt += 1) {
            const floorMinorUnits = parseBudgetFloorFromMetaError(
              lastBudgetError?.error_user_msg,
            );
            const previousBudget = adSetPayload.daily_budget;
            const conservativeBuffer = 10_000; // Add NGN/LCY 100 headroom to avoid strict-threshold retries.
            const minExclusiveBudget = floorMinorUnits != null
              ? floorMinorUnits + conservativeBuffer
              : previousBudget + conservativeBuffer;
            adSetPayload.daily_budget = Math.max(
              previousBudget + conservativeBuffer,
              minExclusiveBudget,
            );

            if (
              !warnings.some((warning) =>
                warning.code === "BUDGET_ADJUSTED_TO_PLATFORM_MINIMUM"
              )
            ) {
              warnings.push({
                code: "BUDGET_ADJUSTED_TO_PLATFORM_MINIMUM",
                message:
                  lastBudgetError?.error_user_msg ??
                  "Facebook required a higher minimum budget; automatically increased to pass validation.",
              });
            }

            logStep("Retrying Ad Set creation with increased daily budget", {
              attempt,
              previousBudget,
              adjustedBudget: adSetPayload.daily_budget,
              error: lastBudgetError,
            });

            const retryResponse = await submitAdSetRequest();
            if (retryResponse.ok) {
              adSetResult = await retryResponse.json();
              recovered = true;
              break;
            }

            const retryText = await retryResponse.text();
            lastBudgetErrorText = retryText;
            let retryJson: FacebookErrorResponse | undefined;
            try {
              retryJson = JSON.parse(retryText);
            } catch {
              retryJson = undefined;
            }
            const retryError = retryJson?.error;
            if (!isBudgetTooLowMetaError(retryError)) {
              logStep("Ad Set creation with adjusted minimum budget failed", {
                status: retryResponse.status,
                error: retryText,
              });
              throw new Error(
                `Ad Set creation failed (${retryResponse.status}): ${retryText}`,
              );
            }
            lastBudgetError = retryError;
          }

          if (!recovered) {
            throw new Error(
              `Ad Set creation failed (400): ${lastBudgetErrorText}`,
            );
          }
        } else {
        logStep("Ad Set creation failed", {
          status: adSetResponse.status,
          error: errorText,
        });
        throw new Error(
          `Ad Set creation failed (${adSetResponse.status}): ${errorText}`,
        );
        }
      }
    } else {
      adSetResult = await adSetResponse.json();
    }

    const adSetId = adSetResult.id;

    // Step 4: Create Creative
    const normalizeMediaUrls = (
      values: Array<string | null | undefined>,
    ): string[] => {
      const seen = new Set<string>();
      const urls: string[] = [];
      for (const value of values) {
        if (typeof value !== "string") continue;
        const trimmed = value.trim();
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        urls.push(trimmed);
      }
      return urls;
    };
    const imageUrls = normalizeMediaUrls([
      ...(Array.isArray(campaignData.imageUrls) ? campaignData.imageUrls : []),
      campaignData.imageUrl,
      campaignData.galleryImageUrl,
    ]);
    const videoUrls = normalizeMediaUrls([
      ...(Array.isArray(campaignData.videoUrls) ? campaignData.videoUrls : []),
      campaignData.videoUrl,
    ]);
    const creativeImage = imageUrls[0] ?? campaignData.imageUrl;
    const galleryImages = imageUrls.slice(1);
    const thumbnailImage = campaignData.thumbnailUrl || creativeImage ||
      campaignData.imageUrl || null;
    const selectedVideoUrl = videoUrls[0] ?? campaignData.videoUrl;
    const wantsVideoCreative = Boolean(selectedVideoUrl);
    let usingVideoCreative = false;
    let uploadedVideoId: string | undefined;

    if (videoUrls.length > 1) {
      warnings.push({
        code: "MULTIPLE_VIDEO_ASSETS_IGNORED",
        message:
          "Multiple videos were provided. Meta single-ad creative supports one video, so only the first video was used.",
      });
    }

    if (wantsVideoCreative) {
      try {
        const videoParams = new URLSearchParams({
          file_url: selectedVideoUrl ?? "",
          access_token: accessToken,
          title: campaignData.name,
          description: campaignData.description,
        });

        const videoUploadResponse = await fetch(
          `${baseUrl}/act_${normalizedAdAccountId}/advideos`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: videoParams,
          },
        );

        const videoUploadResult = await handleFacebookResponse(
          videoUploadResponse,
          "Video upload",
        );
        if (videoUploadResult?.id) {
          uploadedVideoId = String(videoUploadResult.id);
          usingVideoCreative = true;
          logStep("Video uploaded for creative", {
            videoId: uploadedVideoId,
          });
        }
      } catch (error) {
        const uploadError = error instanceof Error
          ? error.message
          : String(error);
        warnings.push({
          code: "VIDEO_UPLOAD_FAILED",
          message: "Facebook/Instagram video upload failed; falling back to image creative.",
        });
        logStep("Video upload failed, falling back to image creative", {
          error: uploadError,
          videoUrl: selectedVideoUrl,
        });
      }
    }

    const buildCreativeRequest = (payload: CreativePayload) =>
      fetch(`${baseUrl}/act_${normalizedAdAccountId}/adcreatives`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

    const retryCreativeWithoutInstagramActor = async (
      payload: CreativePayload,
      reason: string,
    ): Promise<Response> => {
      const rejectedActorId = payload.object_story_spec.instagram_actor_id ??
        resolvedInstagramActorId;
      delete payload.object_story_spec.instagram_actor_id;
      resolvedInstagramActorId = null;
      await onMetaIdentityResolved?.({
        pageId: resolvedPageId,
        instagramActorId: null,
      });
      warnings.push({
        code: "INSTAGRAM_ACTOR_FALLBACK",
        message:
          "Meta rejected instagram_actor_id for this Page. Retried creative creation using the connected Page identity.",
      });
      logStep("Retrying creative without instagram_actor_id", {
        pageId: resolvedPageId,
        rejectedActorId,
        reason,
      });
      return await buildCreativeRequest(payload);
    };

    let creativePayload: CreativePayload;
    let creativeResponse: Response;
    let creativeResult;
    let usingCarouselCreative = false;

    if (usingVideoCreative && uploadedVideoId) {
      const videoData: NonNullable<
        CreativePayload["object_story_spec"]["video_data"]
      > = {
        video_id: uploadedVideoId,
        title: campaignData.name,
        message: campaignData.description,
        call_to_action: {
          type: mapCTAToFacebook(campaignData.ctaText),
          value: { link: campaignData.ctaUrl },
        },
      };
      if (thumbnailImage) {
        videoData.image_url = thumbnailImage;
      }
      if (campaignData.description) {
        videoData.link_description = campaignData.description;
      }

      creativePayload = {
        name: `${campaignData.name} - Creative`,
        object_story_spec: {
          page_id: resolvedPageId,
          ...(platform === "instagram_ads" && resolvedInstagramActorId
            ? { instagram_actor_id: resolvedInstagramActorId }
            : {}),
          video_data: videoData,
        },
        access_token: accessToken,
      };

      creativeResponse = await buildCreativeRequest(creativePayload);
      if (!creativeResponse.ok) {
        let errorText = await creativeResponse.text();
        if (platform === "instagram_ads" && isInvalidInstagramActorError(errorText)) {
          const refreshedActor = await resolveInstagramActorForPage(
            accessToken,
            resolvedPageId,
            resolvedInstagramActorId,
          );
          if (refreshedActor && refreshedActor !== resolvedInstagramActorId) {
            resolvedInstagramActorId = refreshedActor;
            creativePayload.object_story_spec.instagram_actor_id = refreshedActor;
            creativeResponse = await buildCreativeRequest(creativePayload);
          } else {
            const refreshedIdentity = await resolveInstagramIdentityAfterCreativeFailure(
              accessToken,
              resolvedPageId,
              resolvedInstagramActorId,
            );
            if ("error" in refreshedIdentity) {
              throw new Error(
                `Instagram actor ID is invalid for the selected Page. ${refreshedIdentity.error}`,
              );
            }
            if (
              refreshedIdentity.pageId !== resolvedPageId ||
              refreshedIdentity.instagramActorId !== resolvedInstagramActorId
            ) {
              resolvedPageId = refreshedIdentity.pageId;
              resolvedInstagramActorId = refreshedIdentity.instagramActorId;
              creativePayload.object_story_spec.page_id = resolvedPageId;
              if (resolvedInstagramActorId) {
                creativePayload.object_story_spec.instagram_actor_id =
                  resolvedInstagramActorId;
              } else {
                delete creativePayload.object_story_spec.instagram_actor_id;
              }
              await onMetaIdentityResolved?.({
                pageId: resolvedPageId,
                instagramActorId: resolvedInstagramActorId,
              });
              creativeResponse = await buildCreativeRequest(creativePayload);
            } else {
              creativeResponse = await retryCreativeWithoutInstagramActor(
                creativePayload,
                "invalid instagram actor after identity refresh",
              );
            }
          }
          if (!creativeResponse.ok) {
            errorText = await creativeResponse.text();
          }
        }

        if (
          !creativeResponse.ok &&
          isInvalidImageFormatMetaError(errorText) &&
          creativePayload.object_story_spec.video_data?.image_url
        ) {
          warnings.push({
            code: "VIDEO_THUMBNAIL_SKIPPED",
            message:
              "Meta rejected the video thumbnail image. Retried creative creation without thumbnail.",
          });
          delete creativePayload.object_story_spec.video_data.image_url;
          creativeResponse = await buildCreativeRequest(creativePayload);
          if (!creativeResponse.ok) {
            errorText = await creativeResponse.text();
          }
        } else {
          // Preserve current behavior for non-image-format errors.
          // `errorText` remains from the latest failed attempt.
        }

        if (!creativeResponse.ok) {
          throw new Error(
            `Creative creation with video failed (${creativeResponse.status}): ${errorText}`,
          );
        }
      }
      creativeResult = await handleFacebookResponse(
        creativeResponse,
        "Creative creation with video",
      );
    } else {
      const imageForCreative = creativeImage || thumbnailImage || undefined;
      const imageCandidates = normalizeMediaUrls([
        imageForCreative,
        ...galleryImages,
        thumbnailImage,
      ]);
      const carouselImageUrls = [...imageCandidates];
      const hasStoryOrReelsPlacement = (campaignData.placement ?? []).some((
        placement,
      ) => {
        const normalized = placement.toLowerCase();
        return normalized.includes("story") || normalized.includes("reels");
      });
      const canUseCarousel = carouselImageUrls.length > 1 &&
        !hasStoryOrReelsPlacement;
      usingCarouselCreative = canUseCarousel;
      const ctaType = mapCTAToFacebook(campaignData.ctaText);
      const buildSingleImageLinkData = (
        opts: { picture?: string; image_hash?: string },
      ) => ({
        name: campaignData.name,
        message: campaignData.description,
        link: campaignData.ctaUrl,
        ...(opts.picture ? { picture: opts.picture } : {}),
        ...(opts.image_hash ? { image_hash: opts.image_hash } : {}),
        call_to_action: {
          type: ctaType,
          value: {
            link: campaignData.ctaUrl,
          },
        },
      });
      creativePayload = {
        name: `${campaignData.name} - Creative`,
        object_story_spec: {
          page_id: resolvedPageId,
          ...(platform === "instagram_ads" && resolvedInstagramActorId
            ? { instagram_actor_id: resolvedInstagramActorId }
            : {}),
          link_data: canUseCarousel
            ? {
              ...buildSingleImageLinkData({ picture: imageForCreative }),
              child_attachments: carouselImageUrls.slice(0, 10).map(
                (url, index) => ({
                  link: campaignData.ctaUrl,
                  name: index === 0 ? campaignData.name : undefined,
                  description: index === 0
                    ? campaignData.description
                    : undefined,
                  picture: url,
                  call_to_action: {
                    type: ctaType,
                    value: { link: campaignData.ctaUrl },
                  },
                }),
              ),
              multi_share_optimized: false,
              multi_share_end_card: false,
            }
            : buildSingleImageLinkData({ picture: imageForCreative }),
        },
        access_token: accessToken,
      };

      creativeResponse = await buildCreativeRequest(creativePayload);

      if (!creativeResponse.ok) {
        let errorText = await creativeResponse.clone().text();
        if (platform === "instagram_ads" && isInvalidInstagramActorError(errorText)) {
          const refreshedActor = await resolveInstagramActorForPage(
            accessToken,
            resolvedPageId,
            resolvedInstagramActorId,
          );
          if (refreshedActor && refreshedActor !== resolvedInstagramActorId) {
            resolvedInstagramActorId = refreshedActor;
            creativePayload.object_story_spec.instagram_actor_id = refreshedActor;
            creativeResponse = await buildCreativeRequest(creativePayload);
          } else {
            const refreshedIdentity = await resolveInstagramIdentityAfterCreativeFailure(
              accessToken,
              resolvedPageId,
              resolvedInstagramActorId,
            );
            if ("error" in refreshedIdentity) {
              throw new Error(
                `Instagram actor ID is invalid for the selected Page. ${refreshedIdentity.error}`,
              );
            }
            if (
              refreshedIdentity.pageId !== resolvedPageId ||
              refreshedIdentity.instagramActorId !== resolvedInstagramActorId
            ) {
              resolvedPageId = refreshedIdentity.pageId;
              resolvedInstagramActorId = refreshedIdentity.instagramActorId;
              creativePayload.object_story_spec.page_id = resolvedPageId;
              if (resolvedInstagramActorId) {
                creativePayload.object_story_spec.instagram_actor_id =
                  resolvedInstagramActorId;
              } else {
                delete creativePayload.object_story_spec.instagram_actor_id;
              }
              await onMetaIdentityResolved?.({
                pageId: resolvedPageId,
                instagramActorId: resolvedInstagramActorId,
              });
              creativeResponse = await buildCreativeRequest(creativePayload);
            } else {
              creativeResponse = await retryCreativeWithoutInstagramActor(
                creativePayload,
                "invalid instagram actor after identity refresh",
              );
            }
          }
          if (!creativeResponse.ok) {
            errorText = await creativeResponse.clone().text();
          }
        }
        if (!creativeResponse.ok) {
          errorText = await creativeResponse.text();
          logStep("Creative creation with picture failed, attempting fallbacks", {
            status: creativeResponse.status,
            error: errorText,
          });

          if (usingCarouselCreative && imageForCreative) {
            warnings.push({
              code: "CAROUSEL_CREATIVE_FALLBACK",
              message:
                "Meta rejected the carousel creative for this placement mix; falling back to single-image creative.",
            });
            creativePayload.object_story_spec.link_data =
              buildSingleImageLinkData({ picture: imageForCreative });
            creativeResponse = await buildCreativeRequest(creativePayload);
            if (creativeResponse.ok) {
              creativeResult = await handleFacebookResponse(
                creativeResponse,
                "Creative creation fallback from carousel",
              );
            } else {
              errorText = await creativeResponse.text();
              logStep("Creative fallback to single image failed", {
                status: creativeResponse.status,
                error: errorText,
              });
            }
          }

          if (!creativeResult) {
            const invalidImageFormat = isInvalidImageFormatMetaError(errorText);

            if (invalidImageFormat) {
              for (const candidateUrl of imageCandidates) {
                if (!candidateUrl || candidateUrl === imageForCreative) continue;
                creativePayload.object_story_spec.link_data =
                  buildSingleImageLinkData({ picture: candidateUrl });
                const candidateCreativeResponse = await buildCreativeRequest(
                  creativePayload,
                );
                if (candidateCreativeResponse.ok) {
                  warnings.push({
                    code: "IMAGE_ALTERNATE_FALLBACK",
                    message:
                      "Primary image was rejected by Meta. A fallback image was used.",
                  });
                  creativeResult = await handleFacebookResponse(
                    candidateCreativeResponse,
                    "Creative creation with alternate image",
                  );
                  break;
                }
                errorText = await candidateCreativeResponse.text();
                logStep("Creative alternate image attempt failed", {
                  candidateUrl,
                  status: candidateCreativeResponse.status,
                  error: errorText,
                });
              }
            }

            if (!creativeResult) {
              const uploadCandidates = invalidImageFormat
                ? imageCandidates
                : (imageForCreative ? [imageForCreative] : []);

              if (!uploadCandidates.length) {
                throw new Error("Creative image missing, cannot upload to Facebook.");
              }

              for (const candidateUrl of uploadCandidates) {
                const imageResponse = await fetch(
                  `${baseUrl}/act_${normalizedAdAccountId}/adimages`,
                  {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      url: candidateUrl,
                      access_token: accessToken,
                    }),
                  },
                );

                if (!imageResponse.ok) {
                  const uploadErrorText = await imageResponse.text();
                  errorText = uploadErrorText;
                  logStep("Image upload candidate failed", {
                    candidateUrl,
                    status: imageResponse.status,
                    error: uploadErrorText,
                  });
                  continue;
                }

                const imageResult = await imageResponse.json().catch(() => null);
                const imageHash = imageResult?.images &&
                    typeof imageResult.images === "object"
                  ? Object.values(imageResult.images).find((entry) =>
                    typeof (entry as { hash?: unknown })?.hash === "string"
                  )
                  : null;
                const resolvedImageHash =
                  typeof (imageHash as { hash?: unknown })?.hash === "string"
                    ? (imageHash as { hash: string }).hash
                    : null;

                if (!resolvedImageHash) {
                  logStep("Image upload response missing hash", {
                    candidateUrl,
                    result: imageResult,
                  });
                  continue;
                }

                creativePayload.object_story_spec.link_data =
                  buildSingleImageLinkData({ image_hash: resolvedImageHash });
                warnings.push({
                  code: "IMAGE_UPLOAD_REQUIRED",
                  message:
                    "Direct image URL failed; image uploaded and image_hash used.",
                });

                const hashCreativeResponse = await buildCreativeRequest(
                  creativePayload,
                );

                if (hashCreativeResponse.ok) {
                  creativeResult = await handleFacebookResponse(
                    hashCreativeResponse,
                    "Creative creation with image hash",
                  );
                  break;
                }

                errorText = await hashCreativeResponse.text();
                logStep("Creative creation with uploaded image hash failed", {
                  candidateUrl,
                  status: hashCreativeResponse.status,
                  error: errorText,
                });
              }
            }

            if (!creativeResult) {
              if (invalidImageFormat) {
                throw new Error(
                  "Invalid image format: None of the available ad images could be processed by Meta. Upload a public JPG or PNG and retry.",
                );
              }
              throw new Error(
                `Creative creation failed (${creativeResponse.status}): ${errorText}`,
              );
            }
          }
        } else {
          creativeResult = await handleFacebookResponse(
            creativeResponse,
            "Creative creation",
          );
        }
      }

      if (!creativeResult) {
        creativeResult = await handleFacebookResponse(
          creativeResponse,
          "Creative creation",
        );
      }
    }

    const creativeId = creativeResult.id;

    // Step 5: Create Ad
    const adResponse = await fetch(`${baseUrl}/act_${normalizedAdAccountId}/ads`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: `${campaignData.name} - Ad`,
        adset_id: adSetId,
        creative: { creative_id: creativeId },
        status: "ACTIVE",
        access_token: accessToken,
      }),
    });

    const adResult = await handleFacebookResponse(adResponse, "Ad creation");

    const appliedInterests = Array.isArray(adSetTargeting.flexible_spec)
      ? adSetTargeting.flexible_spec.flatMap((spec) =>
        Array.isArray(spec?.interests)
          ? spec.interests.map((interest) => interest.name)
          : []
      )
      : [];

    const targetingSummary = {
      requested: {
        ...requestedTargeting,
        locations: locationRequests,
        placement: placements,
        interests: interestTerms,
      },
      applied: {
        geo_locations: adSetTargeting.geo_locations,
        age_min: adSetTargeting.age_min,
        age_max: adSetTargeting.age_max,
        publisher_platforms: adSetTargeting.publisher_platforms ?? [],
        facebook_positions: adSetTargeting.facebook_positions ?? [],
        instagram_positions: adSetTargeting.instagram_positions ?? [],
        genders: adSetTargeting.genders ?? [],
        start_time: adSetPayload.start_time ?? null,
        end_time: adSetPayload.end_time ?? null,
        interests: appliedInterests,
      },
    };

    const aggregatedWarnings = warnings.length > 0 ? warnings : undefined;
    return {
      success: true,
      campaignId: campaignId,
      adSetId: adSetId,
      adId: adResult.id,
      creativeId: creativeId,
      warning: aggregatedWarnings?.[0],
      warnings: aggregatedWarnings,
      data: {
        campaignId,
        adSetId,
        adId: adResult.id,
        creativeId,
        platform,
        warnings: aggregatedWarnings,
        targeting: targetingSummary,
        creative: {
          imageUrl: thumbnailImage ?? creativeImage ?? null,
          galleryImageUrl: galleryImages[0] ?? null,
          primaryImageUrl: creativeImage ?? null,
          imageCount: imageUrls.length,
          videoUrl: usingVideoCreative ? selectedVideoUrl ?? null : null,
          videoCount: videoUrls.length,
          videoId: usingVideoCreative ? uploadedVideoId ?? null : null,
          mediaType: usingVideoCreative ? "video" : "image",
        },
      },
    };
  } catch (error) {
    let errorMessage = error instanceof Error
      ? error.message
      : "Failed to create Facebook campaign";
    if (typeof errorMessage === "string") {
      try {
        const match = errorMessage.match(/\{.*\}$/);
        if (match) {
          const fbError = JSON.parse(match[0]);
          const userTitle = fbError.error?.error_user_title;
          const userMsg = fbError.error?.error_user_msg;
          if (userTitle || userMsg) {
            errorMessage = userTitle
              ? `${userTitle}: ${userMsg || ""}`
              : userMsg;
          }
        }
      } catch {
        // ignore parse errors
      }
    }

    if (createdCampaignId) {
      try {
        await fetch(`${FACEBOOK_GRAPH_BASE_URL}/${createdCampaignId}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: "ARCHIVED",
            access_token: accessToken,
          }),
        });
        logStep("Archived partial Meta campaign after failure", {
          campaignId: createdCampaignId,
        });
      } catch (rollbackError) {
        logStep("Failed to archive partial Meta campaign", {
          campaignId: createdCampaignId,
          error: rollbackError instanceof Error
            ? rollbackError.message
            : String(rollbackError),
        });
      }
    }

    logStep("Facebook campaign creation error", { error: errorMessage });
    return {
      success: false,
      warnings: undefined,
      error: errorMessage,
    };
  }
}

async function updateFacebookCampaign(
  accessToken: string,
  campaignId: string,
  campaignData: CampaignData,
): Promise<
  IntegrationResult<{ campaignId: string; updated: boolean; result: unknown }>
> {
  try {
    const baseUrl = FACEBOOK_GRAPH_BASE_URL;

    const response = await fetch(`${baseUrl}/${campaignId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: campaignData.name,
        access_token: accessToken,
      }),
    });

    const result = await handleFacebookResponse(response, "Campaign update");

    return {
      success: true,
      data: { campaignId, updated: true, result },
      warning: undefined,
      warnings: undefined,
    };
  } catch (error) {
    logStep("Facebook campaign update error", {
      error: error instanceof Error ? error.message : error,
    });
    return {
      success: false,
      warning: undefined,
      warnings: undefined,
      error: error instanceof Error
        ? error.message
        : "Failed to update campaign",
    };
  }
}

async function pauseFacebookCampaign(
  accessToken: string,
  campaignId: string,
): Promise<IntegrationResult<{ campaignId: string; status: string }>> {
  try {
    const baseUrl = FACEBOOK_GRAPH_BASE_URL;

    const response = await fetch(`${baseUrl}/${campaignId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "PAUSED",
        access_token: accessToken,
      }),
    });

    await handleFacebookResponse(response, "Campaign pause");

    return {
      success: true,
      data: { campaignId, status: "paused" },
      warning: undefined,
      warnings: undefined,
    };
  } catch (error) {
    logStep("Facebook campaign pause error", {
      error: error instanceof Error ? error.message : error,
    });
    return {
      success: false,
      warning: undefined,
      warnings: undefined,
      error: error instanceof Error
        ? error.message
        : "Failed to pause campaign",
    };
  }
}

async function resumeFacebookCampaign(
  accessToken: string,
  campaignId: string,
): Promise<IntegrationResult<{ campaignId: string; status: string }>> {
  try {
    const baseUrl = FACEBOOK_GRAPH_BASE_URL;

    const response = await fetch(`${baseUrl}/${campaignId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "ACTIVE",
        access_token: accessToken,
      }),
    });

    await handleFacebookResponse(response, "Campaign resume");

    return {
      success: true,
      data: { campaignId, status: "active" },
      warning: undefined,
      warnings: undefined,
    };
  } catch (error) {
    logStep("Facebook campaign resume error", {
      error: error instanceof Error ? error.message : error,
    });
    return {
      success: false,
      warning: undefined,
      warnings: undefined,
      error: error instanceof Error
        ? error.message
        : "Failed to resume campaign",
    };
  }
}

// Measured audience (age band and gender) for a campaign. Two separate
// requests so each dimension adds up to the campaign total on its own.
// Read-only; failure here never affects the main performance sync.
async function getFacebookDemographics(
  accessToken: string,
  campaignId: string,
): Promise<IntegrationResult<{ rows: DemographicRow[] }>> {
  try {
    const rows: DemographicRow[] = [];
    for (const dimension of ["age", "gender"] as const) {
      const params = new URLSearchParams({
        fields: "impressions,clicks,spend,reach",
        breakdowns: dimension,
        access_token: accessToken,
      });
      const response = await fetch(
        `${FACEBOOK_GRAPH_BASE_URL}/${campaignId}/insights?${params.toString()}`,
      );
      const result = await handleFacebookResponse(
        response,
        "Audience data fetch",
      );
      const data = Array.isArray(result.data) ? result.data : [];
      for (const entry of data) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as Record<string, unknown>;
        rows.push(buildDemographicRow(dimension, record[dimension], record));
      }
    }
    return { success: true, data: { rows } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to get audience data",
    };
  }
}

async function getFacebookPerformance(
  accessToken: string,
  campaignId: string,
): Promise<
  IntegrationResult<{
    totals: Record<string, unknown>;
    breakdown: Array<Record<string, unknown>>;
  }>
> {
  try {
    const baseUrl = FACEBOOK_GRAPH_BASE_URL;

    const fetchInsights = async (breakdowns: string) => {
      const params = new URLSearchParams({
        fields: "impressions,clicks,spend,reach,ctr,cpc,cpp",
        breakdowns,
        access_token: accessToken,
      });
      const response = await fetch(
        `${baseUrl}/${campaignId}/insights?${params.toString()}`,
      );
      const result = await handleFacebookResponse(
        response,
        "Performance data fetch",
      );
      return Array.isArray(result.data) ? result.data : [];
    };

    const breakdownCandidates: Array<{ breakdown: string; field: string }> = [
      { breakdown: "city", field: "city" },
      { breakdown: "region", field: "region" },
      { breakdown: "country", field: "country" },
    ];

    let rows: Array<Record<string, unknown>> = [];
    let breakdown: Array<Record<string, unknown>> = [];
    for (const candidate of breakdownCandidates) {
      let candidateRows: Array<Record<string, unknown>> = [];
      try {
        candidateRows = await fetchInsights(candidate.breakdown);
      } catch (error) {
        logStep("Facebook performance breakdown fetch failed", {
          breakdown: candidate.breakdown,
          error: error instanceof Error ? error.message : error,
        });
        continue;
      }
      const filtered = candidateRows.filter(
        (row): row is Record<string, unknown> =>
          row && typeof row === "object" &&
          candidate.field in (row as Record<string, unknown>),
      );
      if (filtered.length > 0) {
        rows = candidateRows;
        breakdown = filtered;
        break;
      }
      if (rows.length === 0) {
        rows = candidateRows;
      }
    }

    const totals = rows.reduce<Record<string, number | string>>(
      (acc, row) => {
        const impressions = Number((row.impressions as string) ?? 0);
        const clicks = Number((row.clicks as string) ?? 0);
        const spend = Number((row.spend as string) ?? 0);
        const reach = Number((row.reach as string) ?? 0);
        acc.impressions = (acc.impressions as number) +
          (Number.isFinite(impressions) ? impressions : 0);
        acc.clicks = (acc.clicks as number) +
          (Number.isFinite(clicks) ? clicks : 0);
        acc.spend = (acc.spend as number) +
          (Number.isFinite(spend) ? spend : 0);
        acc.reach = (acc.reach as number) +
          (Number.isFinite(reach) ? reach : 0);
        return acc;
      },
      { impressions: 0, clicks: 0, spend: 0, reach: 0 },
    );
    const aggregatedImpressions = Number(totals.impressions ?? 0);
    const aggregatedClicks = Number(totals.clicks ?? 0);
    const aggregatedSpend = Number(totals.spend ?? 0);
    const aggregatedReach = Number(totals.reach ?? 0);
    const aggregatedTotals: Record<string, number | string> = {
      impressions: aggregatedImpressions,
      clicks: aggregatedClicks,
      spend: Number(aggregatedSpend.toFixed(2)),
      reach: aggregatedReach,
      ctr: aggregatedImpressions > 0
        ? Number(((aggregatedClicks / aggregatedImpressions) * 100).toFixed(2))
        : 0,
      cpc: aggregatedClicks > 0
        ? Number((aggregatedSpend / aggregatedClicks).toFixed(2))
        : 0,
      cpp: aggregatedReach > 0
        ? Number((aggregatedSpend / aggregatedReach).toFixed(2))
        : 0,
    };
    const firstRow = rows[0];
    if (firstRow && typeof firstRow.date_start === "string") {
      aggregatedTotals.date_start = firstRow.date_start as string;
    }
    if (firstRow && typeof firstRow.date_stop === "string") {
      aggregatedTotals.date_stop = firstRow.date_stop as string;
    }

    return {
      success: true,
      data: {
        totals: aggregatedTotals,
        breakdown,
      },
      warning: undefined,
      warnings: undefined,
    };
  } catch (error) {
    logStep("Facebook performance fetch error", {
      error: error instanceof Error ? error.message : error,
    });
    return {
      success: false,
      warning: undefined,
      warnings: undefined,
      error: error instanceof Error
        ? error.message
        : "Failed to get performance data",
    };
  }
}

async function getFacebookAdSetTargeting(
  accessToken: string,
  adSetId: string,
): Promise<IntegrationResult<{ targeting: Record<string, unknown> | null }>> {
  try {
    const baseUrl = FACEBOOK_GRAPH_BASE_URL;
    const response = await fetch(
      `${baseUrl}/${adSetId}?fields=targeting&access_token=${accessToken}`,
    );
    const result = await handleFacebookResponse(
      response,
      "Ad set targeting fetch",
    );
    return {
      success: true,
      data: {
        targeting: (result.targeting as Record<string, unknown> | undefined) ??
          null,
      },
      warning: undefined,
      warnings: undefined,
    };
  } catch (error) {
    logStep("Facebook targeting fetch error", {
      adSetId,
      error: error instanceof Error ? error.message : error,
    });
    return {
      success: false,
      warning: undefined,
      warnings: undefined,
      error: error instanceof Error
        ? error.message
        : "Failed to get ad set targeting",
    };
  }
}

function mapCTAToFacebook(ctaText?: string): string {
  if (!ctaText) return "LEARN_MORE";

  const cta = ctaText.toLowerCase();
  if (cta.includes("shop") || cta.includes("buy")) return "SHOP_NOW";
  if (cta.includes("sign up") || cta.includes("register")) return "SIGN_UP";
  if (cta.includes("download")) return "DOWNLOAD";
  if (cta.includes("book") || cta.includes("appointment")) return "BOOK_TRAVEL";
  if (cta.includes("contact") || cta.includes("call")) return "CONTACT_US";
  if (cta.includes("apply")) return "APPLY_NOW";
  if (cta.includes("subscribe")) return "SUBSCRIBE";

  return "LEARN_MORE";
}
