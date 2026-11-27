import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Image } from "https://deno.land/x/imagescript@1.2.15/mod.ts";
import md5 from "https://esm.sh/md5@2.3.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { analyzeInternalInvocation } from "../_shared/internal-call.ts";
import {
  convertWebpToPngBytes,
  isLikelyWebpImage,
} from "../_shared/webp-conversion.ts";
import { ISO_COUNTRY_CODE_MAP } from "../_shared/countryCodes.ts";
import {
  buildDemographicRow,
  type DemographicRow,
  mergeDemographicRows,
} from "../_shared/audience-demographics.ts";
import {
  DEFAULT_TIKTOK_COUNTRY_LOCATION_ID,
  TIKTOK_COUNTRY_LOCATION_ID_BY_ISO2,
} from "../_shared/tiktok-country-location-ids.ts";

interface LogDetails {
  userId?: string;
  action?: string;
  adId?: string;
  campaignId?: string;
  campaignName?: string;
  success?: boolean;
  message?: string;
  error?: string;
  [key: string]: unknown;
}

type LogStepFn = (step: string, details?: LogDetails) => void;

const logStep: LogStepFn = (step, details) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  logger.info(`[TIKTOK-ADS] ${step}${detailsStr}`);
};

interface TikTokCampaignData {
  name: string;
  description: string;
  ctaText?: string;
  ctaUrl?: string;
  budget: number;
  budgetMode?: "BUDGET_MODE_DAY" | "BUDGET_MODE_TOTAL";
  targetAudience?: string;
  creative: TikTokCreativeRequest;
  targeting?: TikTokTargetingRequest;
  schedule?: TikTokScheduleRequest;
  optimization?: TikTokOptimizationRequest;
  identity?: TikTokIdentityRequest;
  externalReference?: string;
  imageUrl?: string; // Backward compatibility support
  videoUrl?: string; // Backward compatibility support
  objective?: string;
}

type TikTokCreativeType = "IMAGE" | "VIDEO";

interface TikTokCreativeRequest {
  type: TikTokCreativeType;
  imageUrl?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  videoAspectRatio?: string | number;
  imageAssetId?: string;
  videoAssetId?: string;
  thumbnailAssetId?: string;
}

interface TikTokTargetingRequest {
  location_ids?: string[];
  zipcode_ids?: string[];
  age_groups?: string[];
  genders?: string[];
  interest_categories?: string[];
  locations?: string[]; // Deprecated alias for backwards compatibility
}

interface TikTokScheduleRequest {
  startTime?: string;
  endTime?: string;
}

interface TikTokOptimizationRequest {
  objectiveType: string;
  optimizationGoal: string;
  billingEvent: string;
  promotionType: string;
  pacing: string;
  placementType: "PLACEMENT_TYPE_AUTOMATIC" | "PLACEMENT_TYPE_NORMAL";
  placements?: string[];
  frequency?: number;
  frequencySchedule?: number;
}

interface TikTokIdentityRequest {
  type:
    | "BUSINESS_ACCOUNT"
    | "SPARK_AD"
    | "CUSTOM_IDENTITY"
    | "ADVERTISER"
    | "CUSTOMIZED_USER"
    | "TT_USER"
    | "AUTH_CODE"
    | "UNSET"
    | "BC_SELF_TT"
    | "BC_AUTH_TT";
  id: string;
  authorizedBcId?: string;
}

type TikTokResolvedIdentity = {
  type: "CUSTOMIZED_USER" | "TT_USER" | "AUTH_CODE" | "UNSET" | "BC_SELF_TT" |
    "BC_AUTH_TT";
  id: string;
  authorizedBcId?: string;
};

type SupabaseClientType = ReturnType<typeof createClient>;

interface TikTokPlatformConfigRow {
  access_token?: string | null;
  refresh_token?: string | null;
  api_key?: string | null;
  token_expires_at?: string | null;
  identity_type?: string | null;
  identity_id?: string | null;
  identity_authorized_bc_id?: string | null;
}

interface TikTokCreativeAssets {
  imageAssetId?: string;
  videoAssetId?: string;
  thumbnailAssetId?: string;
}

interface TikTokActionResult<T = unknown> {
  success: boolean;
  error?: string;
  data?: T;
  [key: string]: unknown;
}

const TIKTOK_OAUTH_REFRESH_ENDPOINT =
  "https://business-api.tiktok.com/open_api/v1.3/oauth2/refresh_token/";
const TIKTOK_MIN_START_LEAD_TIME_MS = 2 * 60 * 1000;

interface TikTokAdsRequest {
  action:
    | "create_campaign"
    | "update_campaign"
    | "pause_campaign"
    | "resume_campaign"
    | "get_performance"
    | "get_demographics"
    | "check_campaign_name";
  adId?: string;
  credentialMode?: "connected_account" | "platform_wallet";
  platformConnectionId?: string;
  campaignData?: TikTokCampaignData;
  campaignId?: string;
  campaignName?: string;
}

const resolveCredentialMode = (
  value: unknown,
): "connected_account" | "platform_wallet" =>
  value === "platform_wallet" ? "platform_wallet" : "connected_account";

const VALID_TIKTOK_OPTIMIZATION_GOALS = new Set<string>([
  "MT_LIVE_FOLLOW",
  "VIDEO_VIEW",
  "POST_ENGAGEMNT",
  "ENGAGEMENT_SESSION",
  "LEADS",
  "A3",
  "ENGAGED_VIEW",
  "CLICK",
  "MESSAGE",
  "PRODUCT_CLICK_IN_LIVE",
  "IN_APP_EVENT",
  "ENGAGED_VIEW_FIFTEEN",
  "PAGE_VISIT",
  "SHOW",
  "VALUE",
  "MT_LIVE_ROOM",
  "CONVERT",
  "ANCHOR_CLICK_PURCHASE",
  "MESSAGE_CLUE",
  "INSTALL",
  "TRAFFIC_LANDING_PAGE_VIEW",
  "AUTOMATIC_VALUE_OPTIMIZATION",
  "CONVERSATION",
  "CONVERSION_LEADS",
  "PREFERRED_LEAD",
  "LEAD_GENERATION",
  "MT_LIVE_SHOPPING",
  "LEAD_WEB_ENGAGEMENT",
  "REACH",
  "DESTINATION_VISIT",
  "FOLLOWERS",
  "PROFILE_VIEWS",
  "ANCHOR_CLICK",
]);

const VALID_TIKTOK_PROMOTION_TYPES = new Set<string>([
  "AEO_APK",
  "LEAD_GENERATION",
  "WEBSITE",
  "TIKTOK_SHOP",
  "LIVE_SHOPPING",
  "MINI_APP",
  "APP_IOS",
  "GAME",
  "LEAD_GEN_CLICK_TO_CALL",
  "PSA_PRODUCT",
  "WEBSITE_OR_DISPLAY",
  "VIDEO_SHOPPING",
  "APP_ANDROID",
  "LEAD_GEN_CLICK_TO_SOCIAL_MEDIA_APP_MESSAGE",
  "LEAD_GEN_CLICK_TO_TT_DIRECT_MESSAGE",
]);

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  try {
    logStep("TikTok Ads integration started");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { isServiceRoleToken, isMarkedInternal } = analyzeInternalInvocation({
      headers: req.headers,
      token,
    });

    if (isServiceRoleToken) {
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
      campaignData,
      campaignId,
      campaignName,
      platformConnectionId,
      credentialMode: requestCredentialMode,
    }:
      TikTokAdsRequest = await req.json();
    const credentialMode = resolveCredentialMode(requestCredentialMode);
    logStep("Request parsed", { action, adId, credentialMode });

    if (isServiceRoleToken && adId) {
      const { data: adOwner } = await supabaseClient
        .from("ads")
        .select("user_id")
        .eq("id", adId)
        .maybeSingle();
      requesterUserId = adOwner?.user_id ?? null;
    }

    // Get TikTok API credentials
    const {
      accessToken: resolvedAccessToken,
      advertiserId: tiktokAdvertiserId,
      refreshToken: resolvedRefreshToken,
      identityType: configIdentityType,
      identityId: configIdentityId,
      identityAuthorizedBcId: configIdentityAuthorizedBcId,
    } = await resolveTikTokCredentials(
      supabaseClient,
      requesterUserId ?? undefined,
      platformConnectionId,
      credentialMode,
    );

    let tiktokAccessToken = resolvedAccessToken;
    let tiktokRefreshToken = resolvedRefreshToken;

    const configIdentity = configIdentityType && configIdentityId
      ? {
        type: configIdentityType,
        id: configIdentityId,
        authorizedBcId: configIdentityAuthorizedBcId,
      }
      : undefined;

    if (!tiktokAccessToken || !tiktokAdvertiserId) {
      throw new Error("TikTok API credentials not configured");
    }

    let result: TikTokActionResult;
    let publicationStatus;

    switch (action) {
      case "create_campaign": {
        if (!campaignData) {
          throw new Error("Campaign data required for creation");
        }

        logStep("Creating TikTok campaign", {
          campaignName: campaignData.name,
        });
        const campaignPayload = !campaignData.identity && configIdentity
          ? { ...campaignData, identity: configIdentity }
          : campaignData;
        ({
          result,
          accessToken: tiktokAccessToken,
          refreshToken: tiktokRefreshToken,
        } = await executeTikTokActionWithRetry(
          supabaseClient,
          tiktokAccessToken,
          tiktokRefreshToken,
          logStep,
          (token) =>
            createTikTokCampaign(
              token,
              tiktokAdvertiserId,
              campaignPayload,
              logStep,
              configIdentity,
            ),
        ));
        publicationStatus = result.success ? "published" : "failed";

        await supabaseClient.from("ad_platform_publications").upsert(
          {
            ad_id: adId,
            platform: "tiktok_ads",
            status: publicationStatus,
            platform_campaign_id: result.campaignId,
            platform_ad_id: result.adId,
            published_at: result.success ? new Date().toISOString() : null,
            error_message: result.error || null,
            metadata: {
              budget: campaignData.budget,
              budgetCurrency: "GBP",
              budgetMode: campaignData.budgetMode ?? "BUDGET_MODE_DAY",
              selected_connection_id: platformConnectionId?.trim() || null,
              targetAudience: campaignData.targetAudience,
              creative: {
                type: campaignData.creative?.type ??
                  (campaignData.videoUrl ? "VIDEO" : "IMAGE"),
                imageUrl: campaignData.creative?.imageUrl ??
                  campaignData.imageUrl ?? undefined,
                videoUrl: campaignData.creative?.videoUrl ??
                  campaignData.videoUrl ?? undefined,
                assets: result.data?.assets ?? null,
              },
              optimization: campaignData.optimization ?? null,
              schedule: campaignData.schedule ?? null,
              targeting: campaignData.targeting ?? null,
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

        logStep("Updating TikTok campaign", { campaignId });
        ({
          result,
          accessToken: tiktokAccessToken,
          refreshToken: tiktokRefreshToken,
        } = await executeTikTokActionWithRetry(
          supabaseClient,
          tiktokAccessToken,
          tiktokRefreshToken,
          logStep,
          (token) => updateTikTokCampaign(token, campaignId, campaignData),
        ));

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: result.success ? "published" : "failed",
            error_message: result.error || null,
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", "tiktok_ads");

        break;

      case "check_campaign_name":
        if (!campaignName || campaignName.trim().length === 0) {
          throw new Error("Campaign name required for availability check");
        }

        ({
          result,
          accessToken: tiktokAccessToken,
          refreshToken: tiktokRefreshToken,
        } = await executeTikTokActionWithRetry(
          supabaseClient,
          tiktokAccessToken,
          tiktokRefreshToken,
          logStep,
          (token) =>
            checkTikTokCampaignName(token, tiktokAdvertiserId, campaignName),
        ));

        break;

      case "pause_campaign":
        if (!campaignId) throw new Error("Campaign ID required for pausing");

        logStep("Pausing TikTok campaign", { campaignId });
        ({
          result,
          accessToken: tiktokAccessToken,
          refreshToken: tiktokRefreshToken,
        } = await executeTikTokActionWithRetry(
          supabaseClient,
          tiktokAccessToken,
          tiktokRefreshToken,
          logStep,
          (token) => pauseTikTokCampaign(token, campaignId),
        ));

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: "paused",
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", "tiktok_ads");

        break;

      case "resume_campaign":
        if (!campaignId) throw new Error("Campaign ID required for resuming");

        logStep("Resuming TikTok campaign", { campaignId });
        ({
          result,
          accessToken: tiktokAccessToken,
          refreshToken: tiktokRefreshToken,
        } = await executeTikTokActionWithRetry(
          supabaseClient,
          tiktokAccessToken,
          tiktokRefreshToken,
          logStep,
          (token) => resumeTikTokCampaign(token, campaignId),
        ));

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: "published",
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", "tiktok_ads");

        break;

      case "get_performance":
        if (!campaignId) {
          throw new Error("Campaign ID required for performance data");
        }

        logStep("Getting TikTok performance", { campaignId });
        ({
          result,
          accessToken: tiktokAccessToken,
          refreshToken: tiktokRefreshToken,
        } = await executeTikTokActionWithRetry(
          supabaseClient,
          tiktokAccessToken,
          tiktokRefreshToken,
          logStep,
          (token) =>
            getTikTokPerformance(token, tiktokAdvertiserId, campaignId),
        ));

        if (result.success) {
          await supabaseClient
            .from("ad_platform_publications")
            .update({
              metadata: {
                performance: result.data,
                lastUpdated: new Date().toISOString(),
              },
            })
            .eq("ad_id", adId)
            .eq("platform", "tiktok_ads");
        }

        break;

      case "get_demographics":
        if (!campaignId) {
          throw new Error("Campaign ID required for audience data");
        }

        logStep("Getting TikTok audience data", { campaignId });
        ({
          result,
          accessToken: tiktokAccessToken,
          refreshToken: tiktokRefreshToken,
        } = await executeTikTokActionWithRetry(
          supabaseClient,
          tiktokAccessToken,
          tiktokRefreshToken,
          logStep,
          (token) =>
            getTikTokDemographics(token, tiktokAdvertiserId, campaignId),
        ));
        break;

      default:
        throw new Error(`Unsupported action: ${action}`);
    }

    logStep("TikTok operation completed", { action, success: result.success });

    return new Response(
      JSON.stringify({
        success: result.success,
        data: result.data,
        error: result.error,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: result.success ? 200 : 400,
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR in TikTok integration", { message: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      },
    );
  }
});

// TikTok for Business API helper functions
async function createTikTokCampaign(
  accessToken: string,
  advertiserId: string,
  campaignData: TikTokCampaignData,
  logStepFn: LogStepFn,
  configIdentity?: TikTokIdentityRequest,
) {
  try {
    const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";
    const advertiserDefaultLocationId = await resolveAdvertiserDefaultLocationId(
      accessToken,
      advertiserId,
      logStepFn,
    );
    const creative = normalizeTikTokCreative(campaignData);
    const resolvedVideoAspectRatio = creative.type === "VIDEO"
      ? parseAspectRatioInput(creative.videoAspectRatio)
      : undefined;
    logStepFn("TikTok creative aspect ratio resolved", {
      creativeType: creative.type,
      aspectRatioSource: creative.videoAspectRatio != null
        ? "creative.videoAspectRatio"
        : "missing",
      aspectRatioRaw: creative.videoAspectRatio ?? null,
      aspectRatioParsed: resolvedVideoAspectRatio ?? null,
    });
    const assetRefs = await ensureTikTokCreativeAssets(
      accessToken,
      advertiserId,
      creative,
      logStepFn,
      resolvedVideoAspectRatio,
    );
    const optimization = normalizeTikTokOptimization(campaignData.optimization);
    const schedule = normalizeTikTokSchedule(campaignData.schedule);
    const resolvedStartTime = resolveTikTokAdGroupStartTime(schedule?.startTime);
    const resolvedEndTime = resolveTikTokAdGroupEndTime(
      schedule?.endTime,
      resolvedStartTime.startTime,
    );
    if (resolvedStartTime.adjusted || resolvedEndTime.droppedReason) {
      logStepFn("Adjusted TikTok schedule for API constraints", {
        originalStartTime: schedule?.startTime ?? null,
        originalEndTime: schedule?.endTime ?? null,
        resolvedStartTime: resolvedStartTime.startTime,
        resolvedEndTime: resolvedEndTime.endTime ?? null,
        startAdjustmentReason: resolvedStartTime.adjusted
          ? resolvedStartTime.reason
          : null,
        endAdjustmentReason: resolvedEndTime.droppedReason ?? null,
      });
    }
    const targeting = normalizeTikTokTargeting(
      campaignData.targeting,
      campaignData.targetAudience,
      advertiserDefaultLocationId,
    );
    const identity = resolveTikTokIdentity(
      campaignData.identity,
      configIdentity,
    );
    const budgetMode = campaignData.budgetMode ?? "BUDGET_MODE_DAY";
    const budgetAmount = Math.round(campaignData.budget * 100); // TODO: confirm unit with account configuration
    const defaultBidPrice = deriveTikTokBidPrice(
      campaignData.budget,
      optimization.billingEvent,
    );
    const callToAction = mapCTAToTikTok(campaignData.ctaText);

    // Step 1: Create Campaign
    const campaignResponse = await fetch(`${baseUrl}/campaign/create/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Access-Token": accessToken,
      },
      body: JSON.stringify({
        advertiser_id: advertiserId,
        campaign_name: campaignData.name,
        objective_type: optimization.objectiveType,
        budget_mode: budgetMode,
        budget: budgetAmount,
        status: "ENABLE",
      }),
    });

    if (!campaignResponse.ok) {
      const errorData = await campaignResponse.text();
      throw new Error(
        `Campaign creation failed: ${campaignResponse.statusText} - ${errorData}`,
      );
    }

    const campaignResult = await campaignResponse.json();

    if (campaignResult.code !== 0) {
      throw new Error(`TikTok API error: ${campaignResult.message}`);
    }

    const campaignId = campaignResult.data.campaign_id;

    // Step 2: Create Ad Group
    const adGroupPayload: Record<string, unknown> = {
      advertiser_id: advertiserId,
      campaign_id: campaignId,
      adgroup_name: `${campaignData.name} - AdGroup`,
      placement_type: optimization.placementType,
      placements: optimization.placements,
      promotion_type: optimization.promotionType,
      budget_mode: budgetMode,
      budget: budgetAmount,
      optimization_goal: optimization.optimizationGoal,
      billing_event: optimization.billingEvent,
      pacing: optimization.pacing,
      schedule_type: schedule ? "SCHEDULE_START_END" : "SCHEDULE_FROM_NOW",
      schedule_start_time: resolvedStartTime.startTime,
      schedule_end_time: resolvedEndTime.endTime ?? undefined,
      external_action_id: campaignData.externalReference ?? undefined,
      status: "ENABLE",
    };
    if (defaultBidPrice != null) {
      adGroupPayload.bid_price = defaultBidPrice;
    }
    if (
      typeof optimization.frequency === "number" &&
      optimization.frequency > 0
    ) {
      adGroupPayload.frequency = optimization.frequency;
    }
    if (
      typeof optimization.frequencySchedule === "number" &&
      optimization.frequencySchedule > 0
    ) {
      adGroupPayload.frequency_schedule = optimization.frequencySchedule;
    }

    // TikTok adgroup targeting fields must be top-level (not nested under "targeting").
    if (targeting?.location_ids?.length) {
      adGroupPayload.location_ids = targeting.location_ids;
    }
    if (targeting?.zipcode_ids?.length) {
      adGroupPayload.zipcode_ids = targeting.zipcode_ids;
    }
    if (targeting?.age_groups?.length) {
      adGroupPayload.age_groups = targeting.age_groups;
    }
    if (targeting?.genders?.length) {
      adGroupPayload.genders = targeting.genders;
    }
    if (targeting?.interest_categories?.length) {
      adGroupPayload.interest_categories = targeting.interest_categories;
    }

    logStepFn("Submitting TikTok adgroup targeting", {
      hasLocationIds: Boolean(targeting?.location_ids?.length),
      hasZipcodeIds: Boolean(targeting?.zipcode_ids?.length),
      locationIds: targeting?.location_ids,
      zipcodeIds: targeting?.zipcode_ids,
      placements: optimization.placements,
      pacing: adGroupPayload.pacing ?? null,
      frequency: adGroupPayload.frequency ?? null,
      frequencySchedule: adGroupPayload.frequency_schedule ?? null,
      bidPrice: adGroupPayload.bid_price ?? null,
    });

    let adGroupResult: {
      code?: number;
      message?: string;
      data?: { adgroup_id?: string };
    } = {};

    // Retry with progressively safer fallbacks for common TikTok validation errors.
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      adGroupResult = await createTikTokAdGroup(
        accessToken,
        baseUrl,
        adGroupPayload,
      );
      if (adGroupResult.code === 0) {
        break;
      }

      const errorMessage = String(adGroupResult.message ?? "");
      const currentLocationIds = sanitizeStringArray(
        (adGroupPayload.location_ids as string[] | undefined),
      );
      const alreadyUsingFallbackLocation =
        advertiserDefaultLocationId != null &&
        currentLocationIds.length === 1 &&
        currentLocationIds[0] === advertiserDefaultLocationId;

      if (
        isTikTokLocationPermissionError(errorMessage) &&
        advertiserDefaultLocationId &&
        !alreadyUsingFallbackLocation
      ) {
        adGroupPayload.location_ids = [advertiserDefaultLocationId];
        delete adGroupPayload.zipcode_ids;
        logStepFn(
          "Retrying TikTok adgroup create with advertiser default location",
          {
            advertiserId,
            advertiserDefaultLocationId,
            originalLocationIds: currentLocationIds,
            attempt,
          },
        );
        continue;
      }

      if (
        isTikTokFrequencyCapRequiredError(errorMessage) &&
        !hasTikTokFrequencyCap(adGroupPayload)
      ) {
        const frequencyCap = deriveTikTokFrequencyCapDefaults();
        adGroupPayload.frequency = frequencyCap.frequency;
        adGroupPayload.frequency_schedule = frequencyCap.frequencySchedule;
        logStepFn("Retrying TikTok adgroup create with fallback frequency cap", {
          advertiserId,
          frequency: adGroupPayload.frequency,
          frequencySchedule: adGroupPayload.frequency_schedule,
          attempt,
        });
        continue;
      }

      if (isTikTokBidRequiredError(errorMessage)) {
        const currentBidPrice = typeof adGroupPayload.bid_price === "number"
          ? adGroupPayload.bid_price
          : null;
        adGroupPayload.bid_price = deriveTikTokBidRetryPrice(
          currentBidPrice,
          campaignData.budget,
        );

        logStepFn("Retrying TikTok adgroup create with fallback bid", {
          advertiserId,
          bidPrice: adGroupPayload.bid_price,
          budget: campaignData.budget,
          billingEvent: optimization.billingEvent,
          optimizationGoal: optimization.optimizationGoal,
          attempt,
        });
        continue;
      }

      if (isTikTokOCPMBillingRequiredError(errorMessage)) {
        const currentBillingEvent = String(adGroupPayload.billing_event ?? "")
          .trim()
          .toUpperCase();
        if (currentBillingEvent !== "OCPM") {
          adGroupPayload.billing_event = "OCPM";
          delete adGroupPayload.bid_price;

          logStepFn(
            "Retrying TikTok adgroup create with OCPM billing_event fallback",
            {
              advertiserId,
              previousBillingEvent: currentBillingEvent || null,
              optimizationGoal: adGroupPayload.optimization_goal ?? null,
              attempt,
            },
          );
          continue;
        }
      }

      break;
    }

    if (adGroupResult.code !== 0) {
      throw new Error(`TikTok AdGroup API error: ${adGroupResult.message}`);
    }

    const adGroupId = adGroupResult.data.adgroup_id;

    const creativeMaterialMode = creative.type === "VIDEO"
      ? "SINGLE_VIDEO"
      : "SINGLE_IMAGE";
    const normalizedAdText = normalizeTikTokAdText(
      campaignData.description,
      campaignData.name,
    );
    const normalizedLandingPageUrl = normalizeTikTokLandingPageUrl(
      campaignData.ctaUrl,
    );
    const normalizedDisplayName = normalizeTikTokDisplayName(campaignData.name);
    const normalizedIdentityType = normalizeTikTokIdentityType(identity.type);
    if (!normalizedIdentityType) {
      throw new Error(`Unsupported TikTok identity type: ${identity.type}`);
    }
    if (normalizedIdentityType !== "BC_AUTH_TT") {
      throw new Error(
        `TikTok identity_type must be BC_AUTH_TT for linked ad-delivery identities. Received: ${normalizedIdentityType}.`,
      );
    }
    const normalizedIdentityId = String(identity.id ?? "").trim();
    if (!normalizedIdentityId) {
      throw new Error("TikTok identity ID is required.");
    }
    const normalizedIdentityAuthorizedBcId = String(
      identity.authorizedBcId ?? "",
    ).trim();
    if (!normalizedIdentityAuthorizedBcId) {
      throw new Error(
        "TikTok identity_authorized_bc_id is required for BC_AUTH_TT identities. Update TikTok platform config with the authorized BC identity mapping.",
      );
    }
    if (normalizedIdentityId === advertiserId.trim()) {
      throw new Error(
        `TikTok identity_id must be the linked TikTok account identity ID, not advertiser_id. Keep advertiser id in account_id only. identity_id=${normalizedIdentityId}, advertiser_id=${advertiserId.trim()}.`,
      );
    }
    const adPayload: Record<string, unknown> = {
      advertiser_id: advertiserId,
      adgroup_id: adGroupId,
      ad_name: `${campaignData.name} - Ad`,
      ad_text: normalizedAdText,
      landing_page_url: normalizedLandingPageUrl,
      call_to_action: callToAction,
      creative_material_mode: creativeMaterialMode,
      identity_type: normalizedIdentityType,
      identity_id: normalizedIdentityId,
      identity_authorized_bc_id: normalizedIdentityAuthorizedBcId,
      status: "ENABLE",
    };

    if (creativeMaterialMode === "SINGLE_IMAGE") {
      const imageAsset = assetRefs.imageAssetId;
      if (!imageAsset) {
        throw new Error("TikTok image creative requires an image asset ID");
      }
      adPayload.image_ids = [imageAsset];
    } else {
      const videoAsset = assetRefs.videoAssetId;
      if (!videoAsset) {
        throw new Error("TikTok video creative requires a video asset ID");
      }
      const coverImageAsset = assetRefs.thumbnailAssetId ?? assetRefs.imageAssetId;
      if (!coverImageAsset) {
        throw new Error(
          "TikTok video creative requires an image asset for thumbnail/cover. Provide thumbnailUrl or imageUrl.",
        );
      }
      adPayload.video_id = videoAsset;
      adPayload.cover_image_ids = [coverImageAsset];
    }

    const creativeRecord: Record<string, unknown> = {
      ad_format: creativeMaterialMode,
      ad_name: `${campaignData.name} - Ad`,
      ad_text: normalizedAdText,
      landing_page_url: normalizedLandingPageUrl,
      call_to_action: callToAction,
      display_name: normalizedDisplayName,
      identity_type: normalizedIdentityType,
      identity_id: normalizedIdentityId,
      identity_authorized_bc_id: normalizedIdentityAuthorizedBcId,
      operation_status: "ENABLE",
    };
    if (creativeMaterialMode === "SINGLE_IMAGE") {
      creativeRecord.image_ids = adPayload.image_ids;
    } else {
      creativeRecord.video_id = adPayload.video_id;
      if (Array.isArray(adPayload.cover_image_ids) && adPayload.cover_image_ids.length > 0) {
        creativeRecord.image_ids = adPayload.cover_image_ids;
      }
    }
    // v1.3 ad/create requires creatives[]; keep legacy top-level fields for compatibility.
    adPayload.creatives = [creativeRecord];

    let adResult = await createTikTokAd(
      accessToken,
      baseUrl,
      adPayload,
    );

    if (adResult.code !== 0) {
      const shouldRetryWithoutCover = creativeMaterialMode === "SINGLE_VIDEO" &&
        Boolean(adPayload.cover_image_ids) &&
        isTikTokThumbnailAspectRatioError(adResult.message);
      if (shouldRetryWithoutCover) {
        const fallbackImageId = assetRefs.imageAssetId;
        const coverImageId = assetRefs.thumbnailAssetId;
        if (
          fallbackImageId && coverImageId && fallbackImageId !== coverImageId
        ) {
          adPayload.cover_image_ids = [fallbackImageId];
          setTikTokCreativeImageIds(adPayload, fallbackImageId);
          logStepFn(
            "Retrying TikTok ad create with fallback image due to thumbnail/video aspect mismatch",
            {
              advertiserId,
              adGroupId,
              message: adResult.message ?? null,
              requestId: adResult.request_id ?? null,
            },
          );
          adResult = await createTikTokAd(
            accessToken,
            baseUrl,
            adPayload,
          );
        }
        if (adResult.code !== 0) {
          // Keep creatives[].image_ids in place for v1.3, but drop legacy cover_image_ids.
          delete adPayload.cover_image_ids;
          logStepFn(
            "Retrying TikTok ad create without top-level cover_image_ids after thumbnail/video aspect mismatch",
            {
              advertiserId,
              adGroupId,
              message: adResult.message ?? null,
              requestId: adResult.request_id ?? null,
            },
          );
          adResult = await createTikTokAd(
            accessToken,
            baseUrl,
            adPayload,
          );
        }
      }
    }

    if (
      adResult.code !== 0 &&
      creativeMaterialMode === "SINGLE_VIDEO" &&
      isTikTokImageRequiredError(adResult.message) &&
      assetRefs.imageAssetId
    ) {
      setTikTokCreativeImageIds(adPayload, assetRefs.imageAssetId);
      if (!Array.isArray(adPayload.cover_image_ids) || adPayload.cover_image_ids.length === 0) {
        adPayload.cover_image_ids = [assetRefs.imageAssetId];
      }
      logStepFn("Retrying TikTok ad create with required creative image", {
        advertiserId,
        adGroupId,
        message: adResult.message ?? null,
        requestId: adResult.request_id ?? null,
      });
      adResult = await createTikTokAd(
        accessToken,
        baseUrl,
        adPayload,
      );
    }

    if (adResult.code !== 0) {
      logStepFn("TikTok ad create validation failed", {
        advertiserId,
        adGroupId,
        message: adResult.message,
        requestId: adResult.request_id ?? null,
        adPayloadKeys: Object.keys(adPayload),
      });
      throw new Error(`TikTok Ad API error: ${adResult.message}`);
    }

    return {
      success: true,
      campaignId: campaignId,
      adGroupId: adGroupId,
      adId: adResult.data.ad_id,
      data: {
        campaignId,
        adGroupId,
        adId: adResult.data.ad_id,
        creativeType: creative.type,
        assets: assetRefs,
      },
    };
  } catch (error) {
    logStep("TikTok campaign creation error", { error: error.message });
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to create TikTok campaign",
    };
  }
}

async function createTikTokAdGroup(
  accessToken: string,
  baseUrl: string,
  payload: Record<string, unknown>,
): Promise<{ code?: number; message?: string; data?: { adgroup_id?: string } }> {
  const adGroupResponse = await fetch(`${baseUrl}/adgroup/create/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Access-Token": accessToken,
    },
    body: JSON.stringify(payload),
  });

  if (!adGroupResponse.ok) {
    const errorData = await adGroupResponse.text();
    throw new Error(
      `Ad Group creation failed: ${adGroupResponse.statusText} - ${errorData}`,
    );
  }

  return await adGroupResponse.json() as {
    code?: number;
    message?: string;
    data?: { adgroup_id?: string };
  };
}

async function createTikTokAd(
  accessToken: string,
  baseUrl: string,
  payload: Record<string, unknown>,
): Promise<{
  code?: number;
  message?: string;
  data?: { ad_id?: string };
  request_id?: string;
}> {
  const adResponse = await fetch(`${baseUrl}/ad/create/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Access-Token": accessToken,
    },
    body: JSON.stringify(payload),
  });

  if (!adResponse.ok) {
    const errorData = await adResponse.text();
    throw new Error(
      `Ad creation failed: ${adResponse.statusText} - ${errorData}`,
    );
  }

  return await adResponse.json() as {
    code?: number;
    message?: string;
    data?: { ad_id?: string };
    request_id?: string;
  };
}

function parseAspectRatioInput(
  value: string | number | null | undefined,
): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : undefined;
  }

  if (typeof value !== "string") return undefined;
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
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

async function centerCropImageBytesToRatio(
  sourceBytes: Uint8Array,
  targetAspectRatio: number,
): Promise<{
  data: Uint8Array;
  changed: boolean;
  originalAspectRatio: number;
  transformedAspectRatio: number;
}> {
  if (!Number.isFinite(targetAspectRatio) || targetAspectRatio <= 0) {
    throw new Error(`Invalid target aspect ratio: ${targetAspectRatio}`);
  }

  const image = await Image.decode(sourceBytes);
  const originalAspectRatio = image.width / image.height;
  const ratioDelta = Math.abs(originalAspectRatio - targetAspectRatio);
  if (ratioDelta <= 0.01) {
    return {
      data: sourceBytes,
      changed: false,
      originalAspectRatio,
      transformedAspectRatio: originalAspectRatio,
    };
  }

  let cropped = image;
  if (originalAspectRatio > targetAspectRatio) {
    const targetWidth = Math.max(
      1,
      Math.min(image.width, Math.round(image.height * targetAspectRatio)),
    );
    const offsetX = Math.max(0, Math.floor((image.width - targetWidth) / 2));
    cropped = image.crop(offsetX, 0, targetWidth, image.height);
  } else {
    const targetHeight = Math.max(
      1,
      Math.min(image.height, Math.round(image.width / targetAspectRatio)),
    );
    const offsetY = Math.max(0, Math.floor((image.height - targetHeight) / 2));
    cropped = image.crop(0, offsetY, image.width, targetHeight);
  }

  const encoded = await cropped.encode();
  return {
    data: encoded,
    changed: true,
    originalAspectRatio,
    transformedAspectRatio: cropped.width / cropped.height,
  };
}

function isTikTokThumbnailAspectRatioError(message?: string): boolean {
  if (!message) return false;
  const normalized = message.toLowerCase();
  return (
    normalized.includes("aspect ratio") &&
    (normalized.includes("thumbnail") || normalized.includes("cover")) &&
    normalized.includes("video")
  );
}

function isTikTokImageRequiredError(message?: string): boolean {
  if (!message) return false;
  const normalized = message.toLowerCase();
  return normalized.includes("upload an image") ||
    (normalized.includes("image") && normalized.includes("required"));
}

function setTikTokCreativeImageIds(
  adPayload: Record<string, unknown>,
  imageId: string,
): void {
  const normalizedImageId = imageId.trim();
  if (!normalizedImageId) return;
  const creatives = adPayload.creatives;
  if (!Array.isArray(creatives) || creatives.length === 0) return;
  const firstCreative = creatives[0];
  if (!firstCreative || typeof firstCreative !== "object") return;
  (firstCreative as Record<string, unknown>).image_ids = [normalizedImageId];
}

function isTikTokLocationPermissionError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return false;
  return normalized.includes("doesn't have permission to target this location") ||
    normalized.includes("does not have permission to target this location") ||
    normalized.includes("permission to target this location");
}

function isTikTokBidRequiredError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return false;
  return normalized.includes("bid needs to be greater than") ||
    (normalized.includes("missing required field") && normalized.includes("bid"));
}

function isTikTokFrequencyCapRequiredError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return false;
  return normalized.includes("frequency cap") ||
    (normalized.includes("missing required field") &&
      normalized.includes("frequency"));
}

function isTikTokOCPMBillingRequiredError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return false;
  return normalized.includes("only select ocpm") &&
    normalized.includes("billing event");
}

function hasTikTokFrequencyCap(payload: Record<string, unknown>): boolean {
  return typeof payload.frequency === "number" &&
    payload.frequency > 0 &&
    typeof payload.frequency_schedule === "number" &&
    payload.frequency_schedule > 0;
}

function deriveTikTokFrequencyCapDefaults(): {
  frequency: number;
  frequencySchedule: number;
} {
  const envFrequency = Number(
    Deno.env.get("TIKTOK_FREQUENCY_CAP_DEFAULT") ?? "",
  );
  const envFrequencySchedule = Number(
    Deno.env.get("TIKTOK_FREQUENCY_SCHEDULE_DEFAULT") ?? "",
  );

  return {
    frequency: Number.isFinite(envFrequency) && envFrequency > 0
      ? envFrequency
      : 1,
    frequencySchedule: Number.isFinite(envFrequencySchedule) &&
        envFrequencySchedule > 0
      ? envFrequencySchedule
      : 1,
  };
}

function deriveTikTokBidPrice(
  budgetMajorUnits: number,
  billingEvent: string,
): number | null {
  if (billingEvent.toUpperCase() !== "CPC") {
    return null;
  }
  if (!Number.isFinite(budgetMajorUnits) || budgetMajorUnits <= 0) {
    return 0.1;
  }
  const derived = Math.max(0.1, budgetMajorUnits / 20);
  return Math.round(derived * 100) / 100;
}

function deriveTikTokBidRetryPrice(
  currentBidPrice: number | null,
  budgetMajorUnits: number,
): number {
  if (currentBidPrice != null && currentBidPrice > 0) {
    return Math.round(Math.max(0.1, currentBidPrice * 2) * 100) / 100;
  }
  return deriveTikTokBidPrice(budgetMajorUnits, "CPC") ?? 0.1;
}

async function resolveAdvertiserDefaultLocationId(
  accessToken: string,
  advertiserId: string,
  logStepFn: LogStepFn,
): Promise<string> {
  const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";
  const fields = encodeURIComponent(JSON.stringify(["country"]));
  const advertiserIds = encodeURIComponent(JSON.stringify([advertiserId]));

  const requests = [
    `${baseUrl}/advertiser/info/?advertiser_id=${
      encodeURIComponent(advertiserId)
    }&fields=${fields}`,
    `${baseUrl}/advertiser/info/?advertiser_ids=${advertiserIds}&fields=${fields}`,
  ];

  for (const url of requests) {
    try {
      const response = await fetch(url, {
        headers: { "Access-Token": accessToken },
      });
      if (!response.ok) continue;
      const payload = await response.json() as {
        code?: number;
        data?: {
          country?: string;
          list?: Array<{ country?: string }>;
          advertiser_ids?: Array<{ country?: string }>;
        };
      };
      if (typeof payload.code === "number" && payload.code !== 0) continue;

      const country = payload.data?.country ??
        payload.data?.list?.[0]?.country ??
        payload.data?.advertiser_ids?.[0]?.country ??
        null;
      const countryCode = typeof country === "string"
        ? country.trim().toUpperCase()
        : "";
      if (!countryCode) continue;

      const locationId = TIKTOK_COUNTRY_LOCATION_ID_BY_ISO2[countryCode];
      if (locationId) {
        return locationId;
      }
    } catch {
      continue;
    }
  }

  logStepFn("Falling back to default TikTok location ID", {
    advertiserId,
    locationId: DEFAULT_TIKTOK_COUNTRY_LOCATION_ID,
  });
  return DEFAULT_TIKTOK_COUNTRY_LOCATION_ID;
}

async function updateTikTokCampaign(
  accessToken: string,
  campaignId: string,
  campaignData: TikTokCampaignData,
) {
  try {
    const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";

    const response = await fetch(`${baseUrl}/campaign/update/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Access-Token": accessToken,
      },
      body: JSON.stringify({
        advertiser_id: Deno.env.get("TIKTOK_ADVERTISER_ID"),
        campaign_id: campaignId,
        campaign_name: campaignData.name,
        budget: Math.round(campaignData.budget * 100),
      }),
    });

    if (!response.ok) {
      throw new Error(`Campaign update failed: ${response.statusText}`);
    }

    const result = await response.json();

    if (result.code !== 0) {
      throw new Error(`TikTok API error: ${result.message}`);
    }

    return {
      success: true,
      data: { campaignId, updated: true, result },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to update campaign",
    };
  }
}

async function pauseTikTokCampaign(accessToken: string, campaignId: string) {
  try {
    const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";

    const response = await fetch(`${baseUrl}/campaign/update/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Access-Token": accessToken,
      },
      body: JSON.stringify({
        advertiser_id: Deno.env.get("TIKTOK_ADVERTISER_ID"),
        campaign_id: campaignId,
        status: "DISABLE",
      }),
    });

    if (!response.ok) {
      throw new Error(`Campaign pause failed: ${response.statusText}`);
    }

    const result = await response.json();

    if (result.code !== 0) {
      throw new Error(`TikTok API error: ${result.message}`);
    }

    return {
      success: true,
      data: { campaignId, status: "paused" },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to pause campaign",
    };
  }
}

async function resumeTikTokCampaign(accessToken: string, campaignId: string) {
  try {
    const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";

    const response = await fetch(`${baseUrl}/campaign/update/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Access-Token": accessToken,
      },
      body: JSON.stringify({
        advertiser_id: Deno.env.get("TIKTOK_ADVERTISER_ID"),
        campaign_id: campaignId,
        status: "ENABLE",
      }),
    });

    if (!response.ok) {
      throw new Error(`Campaign resume failed: ${response.statusText}`);
    }

    const result = await response.json();

    if (result.code !== 0) {
      throw new Error(`TikTok API error: ${result.message}`);
    }

    return {
      success: true,
      data: { campaignId, status: "active" },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to resume campaign",
    };
  }
}

async function checkTikTokCampaignName(
  accessToken: string,
  advertiserId: string,
  campaignName: string,
): Promise<
  TikTokActionResult<
    { exists: boolean; campaign?: { id: string; name: string } }
  >
> {
  try {
    const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";

    const params = new URLSearchParams({
      advertiser_id: advertiserId,
      filtering: JSON.stringify({ campaign_name: campaignName }),
      page: "1",
      page_size: "10",
    });
    params.set("fields", JSON.stringify(["campaign_id", "campaign_name"]));

    const response = await fetch(
      `${baseUrl}/campaign/get/?${params.toString()}`,
      {
        method: "GET",
        headers: {
          "Access-Token": accessToken,
        },
      },
    );

    if (!response.ok) {
      throw new Error(`Campaign lookup failed: ${response.statusText}`);
    }

    const result = await response.json();

    if (result.code !== 0) {
      return {
        success: true,
        error: `TikTok API error: ${result.message}`,
        data: { exists: false },
      };
    }

    const normalized = campaignName.trim().toLowerCase();
    const matches: Array<
      { campaign_id?: string; campaignId?: string; campaign_name?: string }
    > = Array.isArray(result.data?.list) ? result.data.list : [];
    const exactMatch = matches.find((item) => {
      const candidate = (item.campaign_name ?? "").toString().trim()
        .toLowerCase();
      return candidate === normalized;
    });

    return {
      success: true,
      data: {
        exists: Boolean(exactMatch),
        campaign: exactMatch
          ? {
            id: (exactMatch.campaign_id ?? exactMatch.campaignId ?? "")
              .toString(),
            name: exactMatch.campaign_name ?? campaignName,
          }
          : undefined,
      },
    };
  } catch (error) {
    return {
      success: true,
      error: error instanceof Error
        ? error.message
        : "Failed to check TikTok campaign name availability",
      data: { exists: false },
    };
  }
}

// Measured audience (age band and gender) for a campaign, last 30 days, from
// TikTok's audience report. Read-only; a failure here never affects the main
// performance sync.
async function getTikTokDemographics(
  accessToken: string,
  advertiserId: string,
  campaignId: string,
): Promise<TikTokActionResult<{ rows: DemographicRow[] }>> {
  try {
    const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";
    const endDate = new Date().toISOString().split("T")[0];
    const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      .toISOString().split("T")[0];
    const rows: DemographicRow[] = [];

    for (const dimension of ["age", "gender"] as const) {
      const response = await fetch(`${baseUrl}/report/integrated/get/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Access-Token": accessToken,
        },
        body: JSON.stringify({
          advertiser_id: advertiserId,
          report_type: "AUDIENCE",
          data_level: "AUCTION_CAMPAIGN",
          dimensions: ["campaign_id", dimension],
          metrics: ["impressions", "clicks", "spend"],
          start_date: startDate,
          end_date: endDate,
          filters: [
            {
              field_name: "campaign_ids",
              filter_type: "IN",
              filter_value: [campaignId],
            },
          ],
        }),
      });
      if (!response.ok) {
        throw new Error(`Audience data fetch failed: ${response.statusText}`);
      }
      const payload = await response.json();
      if (payload.code !== 0) {
        throw new Error(
          `TikTok audience fetch failed (code ${payload.code}): ${
            typeof payload.message === "string" ? payload.message : "unknown"
          }`,
        );
      }
      const list = Array.isArray(payload.data?.list) ? payload.data.list : [];
      for (const entry of list) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as {
          dimensions?: Record<string, unknown>;
          metrics?: Record<string, unknown>;
        };
        rows.push(
          buildDemographicRow(
            dimension,
            record.dimensions?.[dimension],
            record.metrics ?? {},
          ),
        );
      }
    }
    return { success: true, data: { rows: mergeDemographicRows(rows) } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to get audience data",
    };
  }
}

async function getTikTokPerformance(
  accessToken: string,
  advertiserId: string,
  campaignId: string,
) {
  try {
    const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";

    const startDate =
      new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split(
        "T",
      )[0];
    const endDate = new Date().toISOString().split("T")[0];

    const response = await fetch(`${baseUrl}/report/integrated/get/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Access-Token": accessToken,
      },
      body: JSON.stringify({
        advertiser_id: advertiserId,
        report_type: "BASIC",
        data_level: "AUCTION_CAMPAIGN",
        dimensions: ["campaign_id"],
        metrics: [
          "impressions",
          "clicks",
          "spend",
          "ctr",
          "cpc",
          "conversions",
        ],
        start_date: startDate,
        end_date: endDate,
        filters: [
          {
            field_name: "campaign_ids",
            filter_type: "IN",
            filter_value: [campaignId],
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Performance data fetch failed: ${response.statusText}`);
    }

    const result = await response.json();

    if (result.code !== 0) {
      const apiMessage = typeof result.message === "string" &&
          result.message.trim().length > 0
        ? result.message
        : typeof result.msg === "string" && result.msg.trim().length > 0
        ? result.msg
        : "Unknown TikTok API error";
      return {
        success: false,
        error:
          `TikTok performance fetch failed (code ${result.code}): ${apiMessage}`,
      };
    }

    const performanceData = result.data.list?.[0] || {
      impressions: 0,
      clicks: 0,
      spend: "0.00",
      ctr: "0.00",
      cpc: "0.00",
      conversions: 0,
      video_view_rate: "0.00",
      date_start: startDate,
      date_stop: endDate,
    };

    return {
      success: true,
      data: performanceData,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to get performance data",
    };
  }
}

async function resolveTikTokCredentials(
  supabaseClient: SupabaseClientType,
  requesterUserId?: string,
  platformConnectionId?: string,
  credentialMode: "connected_account" | "platform_wallet" = "connected_account",
): Promise<{
  accessToken?: string;
  advertiserId?: string;
  refreshToken?: string;
  identityType?: TikTokIdentityRequest["type"];
  identityId?: string;
  identityAuthorizedBcId?: string;
}> {
  let accessToken = credentialMode === "platform_wallet"
    ? Deno.env.get("TIKTOK_ACCESS_TOKEN") ?? undefined
    : undefined;
  let advertiserId = credentialMode === "platform_wallet"
    ? Deno.env.get("TIKTOK_ADVERTISER_ID") ?? undefined
    : undefined;
  let refreshToken: string | undefined;
  let tokenExpiresAt: string | undefined;
  const requestedConnectionId = platformConnectionId?.trim() || null;

  if (credentialMode === "connected_account" && !requesterUserId) {
    throw new Error(
      "Unable to resolve ad owner for connected-account credential mode.",
    );
  }

  if (credentialMode === "connected_account" && requesterUserId) {
    let { data: userConnection, error: userConnectionError } =
      await supabaseClient
        .from("user_platform_connections")
        .select(
          "access_token, refresh_token, status, account_id, provider_account_id, token_expires_at",
        )
        .eq("user_id", requesterUserId)
        .eq("platform", "tiktok_ads")
        .eq("status", "connected")
        .eq("is_default", true)
        .maybeSingle();

    if (!userConnectionError && platformConnectionId) {
      const selected = await supabaseClient
        .from("user_platform_connections")
        .select(
          "access_token, refresh_token, status, account_id, provider_account_id, token_expires_at",
        )
        .eq("id", platformConnectionId)
        .eq("user_id", requesterUserId)
        .eq("platform", "tiktok_ads")
        .eq("status", "connected")
        .maybeSingle();
      if (selected.error) {
        throw new Error(
          `Failed to resolve selected TikTok Ads connection: ${selected.error.message}`,
        );
      }
      if (!selected.data) {
        throw new Error("Selected TikTok Ads connection not found");
      }
      userConnection = selected.data ?? null;
      userConnectionError = null;
    }

    if (!platformConnectionId && !userConnectionError && !userConnection) {
      const fallback = await supabaseClient
        .from("user_platform_connections")
        .select(
          "access_token, refresh_token, status, account_id, provider_account_id, token_expires_at",
        )
        .eq("user_id", requesterUserId)
        .eq("platform", "tiktok_ads")
        .eq("status", "connected")
        .order("last_validated_at", { ascending: false, nullsFirst: false })
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      userConnection = fallback.data ?? null;
      userConnectionError = fallback.error ?? null;
    }

    if (userConnectionError) {
      throw new Error(
        `Failed to resolve TikTok Ads connection: ${userConnectionError.message}`,
      );
    }
    if (!userConnection || userConnection.status !== "connected") {
      throw new Error(
        "A connected default account is required for tiktok_ads before publishing.",
      );
    }

    const missingFields: string[] = [];
    if (!userConnection.access_token) {
      missingFields.push("access_token");
    }
    if (!userConnection.account_id) {
      missingFields.push("account_id");
    }
    if (missingFields.length > 0) {
      throw new Error(
        requestedConnectionId
          ? `Selected TikTok Ads connection is missing required fields: ${missingFields.join(", ")}`
          : `Connected TikTok Ads credentials are incomplete: missing ${missingFields.join(", ")}`,
      );
    }

    accessToken = userConnection.access_token ?? accessToken;
    advertiserId = userConnection.account_id ?? advertiserId;
    refreshToken = userConnection.refresh_token ?? refreshToken;
    tokenExpiresAt = userConnection.token_expires_at ?? tokenExpiresAt;
  }

  const { data: configRowRaw, error } = await supabaseClient
    .from("platform_configurations")
    .select(
      "access_token, refresh_token, api_key, token_expires_at, identity_type, identity_id, identity_authorized_bc_id",
    )
    .eq("platform", "tiktok_ads")
    .maybeSingle();

  const configRow = configRowRaw as TikTokPlatformConfigRow | null;

  if (error) {
    logStep("Failed to load TikTok platform configuration", {
      error: error.message,
    });
  }

  if (credentialMode === "platform_wallet") {
    refreshToken = refreshToken ?? configRow?.refresh_token ?? undefined;
    tokenExpiresAt = tokenExpiresAt ?? configRow?.token_expires_at ?? undefined;
  }

  if (credentialMode === "platform_wallet" && !accessToken &&
    configRow?.access_token) {
    accessToken = configRow.access_token;
  }

  if (credentialMode === "platform_wallet" && !advertiserId && configRow?.api_key) {
    advertiserId = configRow.api_key;
  }

  const rawIdentityType = configRow?.identity_type
    ? String(configRow.identity_type).toUpperCase()
    : undefined;
  const identityType =
    rawIdentityType && isValidTikTokIdentityType(rawIdentityType)
      ? (rawIdentityType as TikTokIdentityRequest["type"])
      : undefined;
  const configIdentityId = configRow?.identity_id
    ? String(configRow.identity_id).trim() || undefined
    : undefined;
  const configIdentityAuthorizedBcId = configRow?.identity_authorized_bc_id
    ? String(configRow.identity_authorized_bc_id).trim() || undefined
    : undefined;
  // TikTok ad identity must be configured explicitly and must not fall back
  // to advertiser/account IDs from the user connection.
  const identityId = configIdentityId;
  let resolvedIdentityType: TikTokIdentityRequest["type"] | undefined;
  if (configIdentityId) {
    if (identityType && identityType !== "BC_AUTH_TT") {
      logStep(
        "Overriding TikTok identity_type to BC_AUTH_TT for linked ad-delivery identity",
        { configuredIdentityType: identityType },
      );
    }
    if (!configIdentityAuthorizedBcId) {
      throw new Error(
        "TikTok identity_authorized_bc_id is missing for BC_AUTH_TT identity. Set it in TikTok platform config before publishing.",
      );
    }
    resolvedIdentityType = "BC_AUTH_TT";
  } else {
    if (identityType && !configIdentityId) {
      logStep(
        "TikTok identity_type configured without identity_id",
        { identityType, identityIdSource: "missing" },
      );
    }
    resolvedIdentityType = undefined;
  }

  const appId = Deno.env.get("TIKTOK_APP_ID") ??
    Deno.env.get("TIKTOK_CLIENT_KEY") ?? "";
  const appSecret = Deno.env.get("TIKTOK_APP_SECRET") ??
    Deno.env.get("TIKTOK_CLIENT_SECRET") ?? "";

  const needsRefresh = credentialMode === "platform_wallet" &&
    Boolean(refreshToken) &&
    Boolean(appId) &&
    Boolean(appSecret) &&
    (isTokenExpiringSoon(tokenExpiresAt) || !accessToken);

  if (needsRefresh && refreshToken) {
    const refreshed = await refreshTikTokAccessToken(
      appId,
      appSecret,
      refreshToken,
    );

    if (refreshed?.access_token) {
      accessToken = refreshed.access_token;
      refreshToken = refreshed.refresh_token ?? refreshToken;
      const newExpiry = computeExpiryTimestamp(refreshed.expires_in);

      const { error: updateError } = await supabaseClient
        .from("platform_configurations")
        .update({
          access_token: accessToken,
          refresh_token: refreshToken ?? null,
          token_expires_at: newExpiry,
          token_last_refreshed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("platform", "tiktok_ads");

      if (updateError) {
        logStep("Failed to persist refreshed TikTok token", {
          error: updateError.message,
        });
      } else {
        logStep("Refreshed TikTok access token using refresh token");
      }
    }
  }

  const normalizedAdvertiserId = advertiserId?.trim();
  if (identityId && normalizedAdvertiserId && identityId === normalizedAdvertiserId) {
    throw new Error(
      `TikTok identity_id must be the linked TikTok account identity ID, not advertiser_id. Keep advertiser id in account_id only. identity_id=${identityId}, advertiser_id=${normalizedAdvertiserId}.`,
    );
  }

  return {
    accessToken,
    advertiserId,
    refreshToken,
    identityType: resolvedIdentityType,
    identityId,
    identityAuthorizedBcId: configIdentityAuthorizedBcId,
  };
}

function isTokenExpiringSoon(tokenExpiresAt?: string | null): boolean {
  if (!tokenExpiresAt) return false;
  const expiryMs = new Date(tokenExpiresAt).getTime();
  if (Number.isNaN(expiryMs)) return false;
  const thresholdMs = Date.now() + 60 * 1000; // refresh if expiring within 60 seconds
  return expiryMs <= thresholdMs;
}

function computeExpiryTimestamp(expiresIn?: number): string | null {
  if (!expiresIn || expiresIn <= 0) return null;
  return new Date(Date.now() + expiresIn * 1000).toISOString();
}

async function refreshTikTokAccessToken(
  appId: string,
  appSecret: string,
  refreshToken: string,
): Promise<
  { access_token?: string; refresh_token?: string; expires_in?: number } | null
> {
  try {
    const response = await fetch(TIKTOK_OAUTH_REFRESH_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        app_id: appId,
        secret: appSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    const payload = await response.json();
    const tokenData = normalizeTokenPayload(payload);

    if (
      !response.ok || (payload.code !== undefined && payload.code !== 0) ||
      !tokenData.access_token
    ) {
      logStep("TikTok token refresh failed", {
        status: response.status,
        payload,
      });
      return null;
    }

    return {
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token ?? undefined,
      expires_in: tokenData.expires_in ?? undefined,
    };
  } catch (error) {
    logStep("Unexpected error refreshing TikTok token", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function refreshTikTokTokenWithPersistence(
  supabaseClient: SupabaseClientType,
  refreshToken: string,
  logStep: (step: string, details?: LogDetails) => void,
): Promise<{ accessToken?: string; refreshToken?: string } | null> {
  const appId = Deno.env.get("TIKTOK_APP_ID") ??
    Deno.env.get("TIKTOK_CLIENT_KEY") ?? "";
  const appSecret = Deno.env.get("TIKTOK_APP_SECRET") ??
    Deno.env.get("TIKTOK_CLIENT_SECRET") ?? "";

  if (!appId || !appSecret) {
    logStep(
      "Unable to refresh TikTok access token - client credentials missing",
    );
    return null;
  }

  const refreshed = await refreshTikTokAccessToken(
    appId,
    appSecret,
    refreshToken,
  );

  if (!refreshed?.access_token) {
    logStep("TikTok token refresh attempt failed", {
      reason: "No access token returned",
    });
    return null;
  }

  const nextRefreshToken = refreshed.refresh_token ?? refreshToken;
  const expiry = computeExpiryTimestamp(refreshed.expires_in);

  const { error } = await supabaseClient
    .from("platform_configurations")
    .update({
      access_token: refreshed.access_token,
      refresh_token: nextRefreshToken,
      token_expires_at: expiry,
      token_last_refreshed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("platform", "tiktok_ads");

  if (error) {
    logStep("Failed to persist refreshed TikTok token", {
      error: error.message,
    });
  } else {
    logStep("Persisted refreshed TikTok token");
  }

  return {
    accessToken: refreshed.access_token,
    refreshToken: nextRefreshToken,
  };
}

function normalizeTokenPayload(
  payload: Record<string, unknown>,
): { access_token?: string; refresh_token?: string; expires_in?: number } {
  const data = typeof payload.data === "object" && payload.data !== null
    ? payload.data
    : payload;
  return {
    access_token:
      typeof (data as { access_token?: unknown }).access_token === "string"
        ? (data as { access_token: string }).access_token
        : undefined,
    refresh_token:
      typeof (data as { refresh_token?: unknown }).refresh_token === "string"
        ? (data as { refresh_token: string }).refresh_token
        : undefined,
    expires_in:
      typeof (data as { expires_in?: unknown }).expires_in === "number"
        ? (data as { expires_in: number }).expires_in
        : undefined,
  };
}

function isTikTokAuthError(error?: string): boolean {
  if (!error) return false;
  const normalized = error.toLowerCase();
  return (
    (normalized.includes("access token") &&
      (normalized.includes("incorrect") ||
        normalized.includes("revoked") ||
        normalized.includes("expired") ||
        normalized.includes("invalid"))) ||
    normalized.includes("unauthorized")
  );
}

async function executeTikTokActionWithRetry<T>(
  supabaseClient: SupabaseClientType,
  accessToken: string,
  refreshToken: string | undefined,
  logStep: (step: string, details?: LogDetails) => void,
  action: (token: string) => Promise<TikTokActionResult<T>>,
): Promise<
  { result: TikTokActionResult<T>; accessToken: string; refreshToken?: string }
> {
  let currentToken = accessToken;
  let currentRefreshToken = refreshToken;
  let result = await action(currentToken);

  if (
    !result.success && isTikTokAuthError(result.error) && currentRefreshToken
  ) {
    logStep("TikTok access token invalid, attempting refresh");
    const refreshed = await refreshTikTokTokenWithPersistence(
      supabaseClient,
      currentRefreshToken,
      logStep,
    );

    if (refreshed?.accessToken) {
      currentToken = refreshed.accessToken;
      currentRefreshToken = refreshed.refreshToken ?? currentRefreshToken;
      result = await action(currentToken);
    }
  }

  return {
    result,
    accessToken: currentToken,
    refreshToken: currentRefreshToken,
  };
}

async function ensureTikTokCreativeAssets(
  accessToken: string,
  advertiserId: string,
  creative: TikTokCreativeRequest,
  logStep: (step: string, details?: LogDetails) => void,
  videoAspectRatio?: number,
): Promise<TikTokCreativeAssets> {
  const assetRefs: TikTokCreativeAssets = {
    imageAssetId: creative.imageAssetId,
    videoAssetId: creative.videoAssetId,
    thumbnailAssetId: creative.thumbnailAssetId,
  };

  if (creative.type === "VIDEO") {
    const assetId = assetRefs.videoAssetId ??
      (creative.videoUrl
        ? await uploadTikTokVideoAsset(
          accessToken,
          advertiserId,
          creative.videoUrl,
          logStep,
        )
        : undefined);

    if (!assetId) {
      throw new Error(
        "TikTok video creative requires a video asset. Upload a video file or provide videoAssetId when publishing.",
      );
    }

    if (!assetRefs.imageAssetId && creative.imageUrl) {
      assetRefs.imageAssetId = await uploadTikTokImageAsset(
        accessToken,
        advertiserId,
        creative.imageUrl,
        logStep,
        {
          targetAspectRatio: videoAspectRatio,
          transformSource: "creative.imageUrl",
        },
      );
    }

    if (!assetRefs.thumbnailAssetId && creative.thumbnailUrl) {
      const normalizedImageUrl = creative.imageUrl?.trim() ?? "";
      const normalizedThumbnailUrl = creative.thumbnailUrl.trim();
      if (
        assetRefs.imageAssetId &&
        normalizedImageUrl &&
        normalizedImageUrl === normalizedThumbnailUrl
      ) {
        assetRefs.thumbnailAssetId = assetRefs.imageAssetId;
      } else {
        assetRefs.thumbnailAssetId = await uploadTikTokImageAsset(
          accessToken,
          advertiserId,
          creative.thumbnailUrl,
          logStep,
          {
            targetAspectRatio: videoAspectRatio,
            transformSource: "creative.thumbnailUrl",
          },
        );
      }
    }

    if (!assetRefs.thumbnailAssetId && assetRefs.imageAssetId) {
      assetRefs.thumbnailAssetId = assetRefs.imageAssetId;
    }

    assetRefs.videoAssetId = assetId;
    return assetRefs;
  }

  if (creative.type === "IMAGE") {
    const assetId = assetRefs.imageAssetId ??
      (creative.imageUrl
        ? await uploadTikTokImageAsset(
          accessToken,
          advertiserId,
          creative.imageUrl,
          logStep,
          {
            transformSource: "creative.imageUrl",
          },
        )
        : undefined);

    if (!assetId) {
      throw new Error(
        "TikTok image creative requires an image asset. Upload an image file or provide imageAssetId when publishing.",
      );
    }

    assetRefs.imageAssetId = assetId;
    return assetRefs;
  }

  return assetRefs;
}

async function uploadTikTokVideoAsset(
  accessToken: string,
  advertiserId: string,
  sourceUrl: string,
  logStep: (step: string, details?: LogDetails) => void,
): Promise<string> {
  const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";
  const media = await downloadMediaFromUrl(sourceUrl);
  const videoSignature = await computeMD5Hex(media.data);

  const formData = new FormData();
  formData.append("advertiser_id", advertiserId);
  formData.append("upload_type", "UPLOAD_BY_FILE");
  formData.append("video_signature", videoSignature);
  formData.append(
    "video_file",
    new File([media.data], media.filename, {
      type: media.contentType ?? "application/octet-stream",
    }),
  );

  const response = await fetch(`${baseUrl}/file/video/ad/upload/`, {
    method: "POST",
    headers: {
      "Access-Token": accessToken,
    },
    body: formData,
  });

  const result = await response.json();

  if (!response.ok || result.code !== 0) {
    const message = result.message || result.error_message ||
      `Video asset upload failed: ${response.statusText}`;
    throw new Error(message);
  }

  const rawData = result.data;
  const candidate =
    (Array.isArray(rawData) && rawData.length > 0
      ? rawData[0]?.video_id ?? rawData[0]?.material_id ?? rawData[0]?.id
      : undefined) ??
      rawData?.video_id ??
      rawData?.material_id ??
      rawData?.video?.video_id ??
      rawData?.id ??
      undefined;

  if (!candidate) {
    logStep("TikTok video upload missing asset id", { response: result });
    throw new Error(
      "TikTok returned a successful video upload response but no video_id was provided.",
    );
  }

  logStep("TikTok video asset uploaded", { assetId: candidate });
  return candidate;
}

async function uploadTikTokImageAsset(
  accessToken: string,
  advertiserId: string,
  sourceUrl: string,
  logStep: (step: string, details?: LogDetails) => void,
  options?: {
    targetAspectRatio?: number;
    transformSource?: string;
  },
): Promise<string> {
  const baseUrl = "https://business-api.tiktok.com/open_api/v1.3";
  const media = await downloadMediaFromUrl(sourceUrl);
  const requestedAspectRatio = options?.targetAspectRatio;
  let uploadBytes = new Uint8Array(media.data);
  let uploadContentType = media.contentType ?? "application/octet-stream";
  let uploadFilename = media.filename;

  if (isLikelyWebpImage(uploadBytes, uploadContentType, uploadFilename)) {
    try {
      uploadBytes = await convertWebpToPngBytes(uploadBytes);
      uploadContentType = "image/png";
      uploadFilename = ensureFilenameExtension(uploadFilename, ".png");
      logStep("Converted WEBP image to PNG for TikTok upload", {
        sourceUrl,
        transformSource: options?.transformSource ?? null,
        originalContentType: media.contentType ?? null,
      });
    } catch (error) {
      throw new Error(
        `WEBP image conversion failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  if (requestedAspectRatio) {
    try {
      const transformed = await centerCropImageBytesToRatio(
        uploadBytes,
        requestedAspectRatio,
      );
      if (transformed.changed) {
        uploadBytes = transformed.data;
        uploadContentType = "image/png";
        uploadFilename = ensureFilenameExtension(media.filename, ".png");
        logStep("TikTok image aspect-ratio transform applied", {
          sourceUrl,
          transformSource: options?.transformSource ?? null,
          targetAspectRatio: requestedAspectRatio,
          originalAspectRatio: transformed.originalAspectRatio,
          transformedAspectRatio: transformed.transformedAspectRatio,
        });
      } else {
        logStep("TikTok image aspect-ratio transform skipped", {
          sourceUrl,
          transformSource: options?.transformSource ?? null,
          targetAspectRatio: requestedAspectRatio,
          originalAspectRatio: transformed.originalAspectRatio,
          reason: "already_matching",
        });
      }
    } catch (error) {
      logStep("TikTok image aspect-ratio transform failed; using original image", {
        sourceUrl,
        transformSource: options?.transformSource ?? null,
        targetAspectRatio: requestedAspectRatio,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const imageSignature = await computeMD5Hex(toArrayBuffer(uploadBytes));

  const formData = new FormData();
  formData.append("advertiser_id", advertiserId);
  formData.append("upload_type", "UPLOAD_BY_FILE");
  formData.append("image_signature", imageSignature);
  formData.append(
    "image_file",
    new File([uploadBytes], uploadFilename, {
      type: uploadContentType,
    }),
  );

  const response = await fetch(`${baseUrl}/file/image/ad/upload/`, {
    method: "POST",
    headers: {
      "Access-Token": accessToken,
    },
    body: formData,
  });

  const result = await response.json();

  if (!response.ok || result.code !== 0) {
    const message = result.message || result.error_message ||
      `Image asset upload failed: ${response.statusText}`;
    throw new Error(message);
  }

  const rawData = result.data;
  const candidate =
    (Array.isArray(rawData) && rawData.length > 0
      ? rawData[0]?.image_id ?? rawData[0]?.material_id ?? rawData[0]?.id
      : undefined) ??
      rawData?.image_id ??
      rawData?.material_id ??
      rawData?.image?.image_id ??
      rawData?.id ??
      undefined;

  if (!candidate) {
    logStep("TikTok image upload missing asset id", { response: result });
    throw new Error(
      "TikTok returned a successful image upload response but no image_id was provided.",
    );
  }

  logStep("TikTok image asset uploaded", { assetId: candidate });
  return candidate;
}

async function downloadMediaFromUrl(
  sourceUrl: string,
): Promise<{ data: ArrayBuffer; filename: string; contentType?: string }> {
  const response = await fetch(sourceUrl);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch media from ${sourceUrl}: ${response.status} ${response.statusText}`,
    );
  }

  const contentType = response.headers.get("content-type") ?? undefined;
  const arrayBuffer = await response.arrayBuffer();
  const filename = resolveFilename(sourceUrl, contentType);

  return { data: arrayBuffer, filename, contentType };
}

function resolveFilename(sourceUrl: string, contentType?: string): string {
  try {
    const url = new URL(sourceUrl);
    const parts = url.pathname.split("/").filter(Boolean);
    const candidate = parts[parts.length - 1];
    if (candidate && candidate.includes(".")) {
      return candidate;
    }
  } catch {
    // ignore parse errors and fall back to generated name
  }

  const extension = inferExtension(contentType);
  return `asset-${Date.now()}${extension}`;
}

function ensureFilenameExtension(filename: string, extension: string): string {
  const normalizedExtension = extension.startsWith(".")
    ? extension
    : `.${extension}`;
  if (filename.toLowerCase().endsWith(normalizedExtension.toLowerCase())) {
    return filename;
  }
  const stripped = filename.replace(/\.[a-z0-9]+$/iu, "");
  return `${stripped}${normalizedExtension}`;
}

function inferExtension(contentType?: string): string {
  if (!contentType) return "";
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/mpeg": ".mpg",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
  };
  return map[contentType.toLowerCase()] ?? "";
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  return bytes.slice().buffer;
}

function computeMD5Hex(buffer: ArrayBuffer): string {
  const uint8 = new Uint8Array(buffer);
  return md5(uint8);
}

function normalizeTikTokCreative(
  campaignData: TikTokCampaignData,
): TikTokCreativeRequest {
  const fallbackType: TikTokCreativeType = campaignData.videoUrl
    ? "VIDEO"
    : "IMAGE";
  const incoming = campaignData.creative ?? {
    type: fallbackType,
    imageUrl: campaignData.imageUrl,
    videoUrl: campaignData.videoUrl,
  };

  const type = incoming.type ?? fallbackType;

  return {
    type,
    imageUrl: incoming.imageAssetId
      ? undefined
      : incoming.imageUrl ?? campaignData.imageUrl,
    videoUrl: incoming.videoAssetId
      ? undefined
      : incoming.videoUrl ?? campaignData.videoUrl,
    thumbnailUrl: incoming.thumbnailAssetId ? undefined : incoming.thumbnailUrl,
    videoAspectRatio: incoming.videoAspectRatio,
    imageAssetId: incoming.imageAssetId,
    videoAssetId: incoming.videoAssetId,
    thumbnailAssetId: incoming.thumbnailAssetId,
  };
}

function normalizeTikTokSchedule(
  schedule: TikTokScheduleRequest | undefined,
): TikTokScheduleRequest | undefined {
  if (!schedule || (!schedule.startTime && !schedule.endTime)) {
    return undefined;
  }

  const startTime = normalizeIsoTimestamp(schedule.startTime);
  const endTime = normalizeIsoTimestamp(schedule.endTime);
  if (!startTime && !endTime) {
    return undefined;
  }

  return {
    startTime: startTime ?? undefined,
    endTime: endTime ?? undefined,
  };
}

function normalizeIsoTimestamp(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

function resolveTikTokAdGroupStartTime(
  startTime: string | undefined,
): { startTime: string; adjusted: boolean; reason?: string } {
  const minStart = Date.now() + TIKTOK_MIN_START_LEAD_TIME_MS;
  if (!startTime) {
    return {
      startTime: new Date(minStart).toISOString(),
      adjusted: true,
      reason: "missing_start_time",
    };
  }

  const parsed = new Date(startTime);
  if (Number.isNaN(parsed.getTime())) {
    return {
      startTime: new Date(minStart).toISOString(),
      adjusted: true,
      reason: "invalid_start_time",
    };
  }

  if (parsed.getTime() < minStart) {
    return {
      startTime: new Date(minStart).toISOString(),
      adjusted: true,
      reason: "start_time_in_past_or_too_soon",
    };
  }

  return { startTime: parsed.toISOString(), adjusted: false };
}

function resolveTikTokAdGroupEndTime(
  endTime: string | undefined,
  startTime: string,
): { endTime?: string; droppedReason?: string } {
  if (!endTime) return {};
  const parsed = new Date(endTime);
  if (Number.isNaN(parsed.getTime())) {
    return { droppedReason: "invalid_end_time" };
  }
  const startMs = new Date(startTime).getTime();
  if (parsed.getTime() <= startMs) {
    return { droppedReason: "end_time_not_after_start_time" };
  }
  return { endTime: parsed.toISOString() };
}

function normalizeTikTokOptimization(
  optimization: Partial<TikTokOptimizationRequest> | undefined,
): TikTokOptimizationRequest {
  const defaults: TikTokOptimizationRequest = {
    objectiveType: "TRAFFIC",
    optimizationGoal: "TRAFFIC_LANDING_PAGE_VIEW",
    billingEvent: "CPC",
    promotionType: "WEBSITE",
    pacing: "PACING_MODE_SMOOTH",
    placementType: "PLACEMENT_TYPE_AUTOMATIC",
    placements: ["PLACEMENT_TIKTOK"],
  };

  if (!optimization) {
    return defaults;
  }

  const resolvedGoal = normalizeTikTokOptimizationGoal(
    optimization.optimizationGoal ?? defaults.optimizationGoal,
  );

  return {
    objectiveType: optimization.objectiveType ?? defaults.objectiveType,
    optimizationGoal: resolvedGoal,
    billingEvent: optimization.billingEvent ?? defaults.billingEvent,
    promotionType: normalizeTikTokPromotionType(
      optimization.promotionType ?? defaults.promotionType,
    ),
    pacing: normalizeTikTokPacing(optimization.pacing ?? defaults.pacing),
    placementType: optimization.placementType === "PLACEMENT_TYPE_NORMAL"
      ? "PLACEMENT_TYPE_NORMAL"
      : defaults.placementType,
    placements: normalizeTikTokPlacements(optimization.placements),
    frequency: normalizePositiveNumber(optimization.frequency),
    frequencySchedule: normalizePositiveNumber(optimization.frequencySchedule),
  };
}

function normalizeTikTokPacing(value: string): string {
  const normalized = value.trim().toUpperCase();
  if (!normalized) return "PACING_MODE_SMOOTH";
  return normalized;
}

function normalizePositiveNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  return undefined;
}

function normalizeTikTokPlacements(values: string[] | undefined): string[] {
  const defaults = ["PLACEMENT_TIKTOK"];
  if (!values?.length) return defaults;

  const normalized = new Set<string>();
  for (const value of values) {
    const upper = value.trim().toUpperCase();
    if (!upper) continue;
    if (upper === "IN_FEED" || upper === "TOPVIEW" || upper === "STORIES") {
      normalized.add("PLACEMENT_TIKTOK");
      continue;
    }
    normalized.add(upper.startsWith("PLACEMENT_") ? upper : `PLACEMENT_${upper}`);
  }

  if (!normalized.size) {
    normalized.add("PLACEMENT_TIKTOK");
  }
  return Array.from(normalized);
}

function normalizeTikTokTargeting(
  targeting: TikTokTargetingRequest | undefined,
  fallbackAudience?: string,
  fallbackLocationId?: string,
): TikTokTargetingRequest | undefined {
  const normalized: TikTokTargetingRequest = {};

  const locationIds = normalizeTikTokLocationIds(
    targeting?.location_ids ?? targeting?.locations,
  );
  const zipcodeIds = sanitizeStringArray(targeting?.zipcode_ids);
  if (locationIds.length) normalized.location_ids = locationIds;
  if (zipcodeIds.length) normalized.zipcode_ids = zipcodeIds;

  // TikTok adgroup creation requires at least one of location_ids or zipcode_ids.
  if (!normalized.location_ids?.length && !normalized.zipcode_ids?.length) {
    normalized.location_ids = [fallbackLocationId ?? DEFAULT_TIKTOK_COUNTRY_LOCATION_ID];
  }

  const ageGroups = sanitizeStringArray(targeting?.age_groups);
  if (ageGroups.length) normalized.age_groups = ageGroups;

  const genders = sanitizeStringArray(targeting?.genders);
  if (genders.length) normalized.genders = genders;

  const interestCategories = sanitizeStringArray(
    targeting?.interest_categories,
  );
  if (interestCategories.length) {
    normalized.interest_categories = interestCategories;
  } else if (fallbackAudience) {
    normalized.interest_categories = [fallbackAudience];
  }

  return normalized;
}

function normalizeTikTokLocationIds(values: string[] | undefined): string[] {
  if (!values?.length) return [];

  const normalized = new Set<string>();

  for (const rawValue of values) {
    const trimmed = rawValue.trim();
    if (!trimmed) continue;

    // Already in TikTok-accepted integer-string format.
    if (/^\d+$/.test(trimmed)) {
      normalized.add(trimmed);
      continue;
    }

    const upper = trimmed.toUpperCase();
    const compact = upper.replace(/[^A-Z0-9]/g, "");

    const countryCode = ISO_COUNTRY_CODE_MAP[upper] ??
      ISO_COUNTRY_CODE_MAP[compact] ??
      ((compact.length === 2 && /^[A-Z]{2}$/.test(compact)) ? compact : null);

    if (!countryCode) continue;
    const tiktokLocationId = TIKTOK_COUNTRY_LOCATION_ID_BY_ISO2[countryCode];
    if (tiktokLocationId) {
      normalized.add(tiktokLocationId);
    }
  }

  return Array.from(normalized);
}

function sanitizeStringArray(values: string[] | undefined): string[] {
  if (!values) return [];
  return values.map((value) => value.trim()).filter((value) =>
    value.length > 0
  );
}

function resolveTikTokIdentity(
  identity?: TikTokIdentityRequest,
  configIdentity?: TikTokIdentityRequest,
): TikTokResolvedIdentity {
  const candidates: (TikTokIdentityRequest | undefined)[] = [
    identity,
    configIdentity,
  ];

  for (const candidate of candidates) {
    if (candidate && candidate.type && candidate.id) {
      const normalizedType = normalizeTikTokIdentityType(candidate.type);
      if (!normalizedType) {
        throw new Error(`Unsupported TikTok identity type: ${candidate.type}`);
      }
      return {
        type: normalizedType,
        id: candidate.id,
        authorizedBcId: candidate.authorizedBcId,
      };
    }
  }

  const typeFromEnv = (Deno.env.get("TIKTOK_IDENTITY_TYPE") ?? "")
    .toUpperCase();
  const idFromEnv = Deno.env.get("TIKTOK_IDENTITY_ID") ?? "";
  const authorizedBcIdFromEnv =
    Deno.env.get("TIKTOK_IDENTITY_AUTHORIZED_BC_ID") ?? "";

  if (!typeFromEnv || !idFromEnv) {
    throw new Error(
      "TikTok ad identity is not configured. Set identity_type=BC_AUTH_TT, identity_id=<linked TikTok account identity id>, and identity_authorized_bc_id=<authorized BC mapping id> in TikTok platform config before publishing.",
    );
  }

  const normalizedEnvType = normalizeTikTokIdentityType(typeFromEnv);
  if (!normalizedEnvType) {
    throw new Error(`Unsupported TikTok identity type: ${typeFromEnv}`);
  }
  if (normalizedEnvType === "BC_AUTH_TT" && !authorizedBcIdFromEnv.trim()) {
    throw new Error(
      "TikTok identity_authorized_bc_id is required when identity_type=BC_AUTH_TT. Set TIKTOK_IDENTITY_AUTHORIZED_BC_ID or platform config value.",
    );
  }

  return {
    type: normalizedEnvType,
    id: idFromEnv,
    authorizedBcId: authorizedBcIdFromEnv,
  };
}

function isValidTikTokIdentityType(
  value: string,
): value is TikTokIdentityRequest["type"] {
  return normalizeTikTokIdentityType(value) !== null;
}

function normalizeTikTokIdentityType(
  value: string,
): TikTokResolvedIdentity["type"] | null {
  const normalized = value.trim().toUpperCase();
  if (!normalized) return null;

  const direct =
    [
      "CUSTOMIZED_USER",
      "TT_USER",
      "AUTH_CODE",
      "UNSET",
      "BC_SELF_TT",
      "BC_AUTH_TT",
    ] as const;
  if (direct.includes(normalized as typeof direct[number])) {
    return normalized as TikTokResolvedIdentity["type"];
  }

  switch (normalized) {
    case "BUSINESS_ACCOUNT":
      return "BC_AUTH_TT";
    case "SPARK_AD":
      return "AUTH_CODE";
    case "CUSTOM_IDENTITY":
      return "CUSTOMIZED_USER";
    case "ADVERTISER":
      return "UNSET";
    default:
      return null;
  }
}

function normalizeTikTokOptimizationGoal(goal?: string): string {
  if (!goal) return "TRAFFIC_LANDING_PAGE_VIEW";

  const normalized = goal.toUpperCase();
  if (normalized === "LANDING_PAGE_VIEW") {
    return "TRAFFIC_LANDING_PAGE_VIEW";
  }

  if (VALID_TIKTOK_OPTIMIZATION_GOALS.has(normalized)) {
    return normalized;
  }

  return "TRAFFIC_LANDING_PAGE_VIEW";
}

function normalizeTikTokPromotionType(value?: string): string {
  if (!value) return "WEBSITE";

  const normalized = value.toUpperCase();
  if (normalized === "PROMOTIONAL_LINK") {
    return "WEBSITE";
  }

  if (VALID_TIKTOK_PROMOTION_TYPES.has(normalized)) {
    return normalized;
  }

  return "WEBSITE";
}

function mapCTAToTikTok(ctaText?: string): string {
  if (!ctaText) return "LEARN_MORE";

  const cta = ctaText.toLowerCase();
  if (cta.includes("shop") || cta.includes("buy")) return "SHOP_NOW";
  if (cta.includes("download")) return "DOWNLOAD";
  if (cta.includes("sign up") || cta.includes("register")) return "SIGN_UP";
  if (cta.includes("contact") || cta.includes("call")) return "CONTACT_US";
  if (cta.includes("apply")) return "APPLY_NOW";
  if (cta.includes("watch") || cta.includes("view")) return "WATCH_MORE";

  return "LEARN_MORE";
}

function normalizeTikTokAdText(
  description: string | undefined,
  campaignName: string,
): string {
  const candidate = (description ?? "").replace(/\s+/g, " ").trim();
  if (candidate.length > 0) {
    return candidate.substring(0, 80);
  }
  const fallback = campaignName.replace(/\s+/g, " ").trim();
  return (fallback.length > 0 ? fallback : "Ad").substring(0, 80);
}

function normalizeTikTokDisplayName(campaignName: string): string {
  const cleaned = campaignName.replace(/\s+/g, " ").trim();
  if (cleaned.length > 0) {
    return cleaned.substring(0, 40);
  }
  return "Adverteese";
}

function normalizeTikTokLandingPageUrl(url: string | undefined): string {
  const configuredFallback =
    (Deno.env.get("TIKTOK_DEFAULT_LANDING_PAGE_URL") ?? "").trim();
  const fallback = configuredFallback.length > 0
    ? configuredFallback
    : "https://www.example.com";
  const candidate = (url ?? "").trim() || fallback;

  try {
    const normalized = candidate.startsWith("http://") ||
        candidate.startsWith("https://")
      ? candidate
      : `https://${candidate}`;
    const parsed = new URL(normalized);
    if (!parsed.hostname) {
      return fallback;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
}
