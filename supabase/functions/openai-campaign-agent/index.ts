// Updated openai-campaign-agent. This version includes fixes to how
// reference images are passed to the Veo video generation model. In
// particular, we avoid using base64-encoded data URIs as reference
// frames and only forward user-provided URLs. Additionally, the
// internal generateVideoAsset helper now skips attempts to send
// reference images that are data URIs (which Vertex AI rejects),
// falling back cleanly to the image‑less invocation.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { encode as encodeBase64 } from "https://deno.land/std@0.190.0/encoding/base64.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";
import "https://deno.land/x/xhr@0.1.0/mod.ts";

import { getCorsHeaders } from "../_shared/cors.ts";
import logger from "../_shared/logger.ts";
import {
  type AdCopyCheckResult,
  checkAdCopy,
} from "../_shared/ad-copy-checks.ts";
import { getClientTrust } from "../_shared/client-trust.ts";
import { resolvePublishingBillingMode } from "../_shared/publishing-billing-mode.ts";
import {
  buildGroundingContext,
  type CampaignPlan,
  createPipelineRecord,
  describePipelineForClient,
  evaluateAndReviseCopy,
  type EvaluationRecord,
  type PipelineRecord,
  runPlanner,
  runStrategist,
  sanitizeCarriedPipelineRecord,
  type StrategyRecord,
} from "../_shared/campaign-pipeline.ts";
import { formatLessonsForPrompt, isPremiumTier } from "../_shared/lessons.ts";
import {
  answerCampaignQuestion,
  QA_MAX_ADS,
  QA_MAX_QUESTION_CHARS,
  type QaDatasetRow,
} from "../_shared/campaign-qa.ts";
import { checkRateLimit } from "../_shared/rate-limit.ts";
import { checkMediaAsset } from "../_shared/media-check.ts";
import type {
  GenerateJson,
  JsonGenerationRequest,
} from "../_shared/pipeline-types.ts";
import {
  extractFirstWebsiteUrl,
  inspectWebsite,
  type WebsiteIntelligence,
} from "../_shared/website-intelligence.ts";

const ASSISTANT_NAME = "Anabel";
const NAME_DIRECTIVE =
  `Your name is ${ASSISTANT_NAME}. Always introduce yourself as ${ASSISTANT_NAME} and, whenever a user asks for your name or who you are, respond confidently that you are ${ASSISTANT_NAME}.`;
const HISTORY_WINDOW = 20;
const AD_TITLE_MAX_LENGTH = 35;
const AD_DESCRIPTION_MAX_LENGTH = 125;
const AD_COPY_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    adTitle: { type: "string" },
    shortDescription: { type: "string" },
    headline: { type: "string" },
    body: { type: "string" },
    cta: { type: "string" },
    audience: { type: "string" },
    audiencePlatforms: {
      type: "array",
      items: {
        type: "object",
        properties: {
          platform: { type: "string" },
          segments: {
            type: "array",
            items: {
              type: "object",
              properties: {
                segment: { type: "string" },
                type: { type: "string" },
              },
            },
          },
        },
      },
    },
    bullets: { type: "array", items: { type: "string" } },
    category: { type: "string" },
    servicesProducts: { type: "array", items: { type: "string" } },
    tone: { type: "string" },
    metrics: { type: "object" },
    imagePrompt: { type: "string" },
    videoPrompt: { type: "string" },
    trainingNotes: { type: "string" },
  },
  required: [
    "headline",
    "body",
    "cta",
    "audience",
    "imagePrompt",
    "videoPrompt",
  ],
};

const VERTEX_PROJECT_ID = Deno.env.get("VERTEX_PROJECT_ID") ?? "";
const VERTEX_LOCATION = Deno.env.get("VERTEX_LOCATION") ?? "us-central1";
const VERTEX_GEMINI_MODEL = Deno.env.get("VERTEX_GEMINI_MODEL") ??
  "gemini-2.5-pro";
// Updated default image model to Imagen 4.0. This supersedes the previous
// nano banana model and ensures high-quality visual generation by default.
const VERTEX_IMAGE_MODEL = Deno.env.get("VERTEX_IMAGE_MODEL") ??
  "imagen-4.0-generate-001";
// Default to the latest Veo preview model. Override VERTEX_VIDEO_MODEL to pin
// a different version if needed. Keep this aligned with the Vertex docs for
// image-to-video predictLongRunning calls.
const VERTEX_VIDEO_MODEL = Deno.env.get("VERTEX_VIDEO_MODEL") ??
  "veo-3.1-generate-preview";
// Default to the Gemini embedding model, which uses the embedContent endpoint
// and consistently returns dense vectors via `embedding.values`. Override
// VERTEX_EMBEDDING_MODEL if a different embedding is required.
const VERTEX_EMBEDDING_MODEL = Deno.env.get("VERTEX_EMBEDDING_MODEL") ??
  "gemini-embedding-001";
const VERTEX_SERVICE_ACCOUNT = Deno.env.get("VERTEX_SERVICE_ACCOUNT") ??
  Deno.env.get("VERTEX_SERVICE_ACCOUNT_JSON") ?? "";

interface VertexServiceAccount {
  client_email: string;
  private_key: string;
}

const vertexCredentials: VertexServiceAccount | null = (() => {
  if (!VERTEX_SERVICE_ACCOUNT) return null;
  try {
    const parsed = JSON.parse(VERTEX_SERVICE_ACCOUNT) as VertexServiceAccount;
    if (!parsed?.client_email || !parsed?.private_key) {
      logger.error(
        "openai-campaign-agent: supplied Vertex key is missing client_email/private_key",
      );
      return null;
    }
    return parsed;
  } catch (error) {
    logger.error(
      "openai-campaign-agent: failed to parse VERTEX_SERVICE_ACCOUNT",
      error,
    );
    return null;
  }
})();

const GOOGLE_OAUTH_AUD = "https://oauth2.googleapis.com/token";
const VERTEX_SCOPE = "https://www.googleapis.com/auth/cloud-platform";
let cachedVertexToken: { token: string; expiresAt: number } | null = null;
const TEXT_ENCODER = new TextEncoder();
const WORD_BOUNDARY_REGEX = /\s/;

interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

type PublishingPlatform =
  | "google_ads"
  | "facebook_ads"
  | "instagram_ads"
  | "tiktok_ads"
  | "youtube_ads";
type CampaignObjective = "awareness" | "traffic" | "conversions" | "leads";
const isCampaignObjective = (value: unknown): value is CampaignObjective =>
  typeof value === "string" &&
  ["awareness", "traffic", "conversions", "leads"].includes(value);

type PlatformConfigInput = {
  startDate?: string;
  endDate?: string;
  budget?: number;
  ctaUrl?: string;
  locations?: string | string[];
};

const SUPPORTED_PUBLISHING_PLATFORMS: PublishingPlatform[] = [
  "google_ads",
  "facebook_ads",
  "instagram_ads",
  "tiktok_ads",
  "youtube_ads",
];

interface AgentMetadata {
  // Lessons (ids) the owner un-ticked for this one ad.
  excludedLessonIds?: string[];
  forceCampaign?: boolean;
  requestedAssets?: {
    video?: boolean;
    image?: boolean;
  };
  userImages?: string[];
  userVideos?: string[];
  selectedPlatforms?: PublishingPlatform[];
  dailyAdRate?: number;
  ctaUrl?: string;
  startDate?: string;
  endDate?: string;
  platformConfigs?: Record<string, PlatformConfigInput>;
  targetLocations?: string[];
  objective?: CampaignObjective;
  chatMode?: boolean;
  seedAdId?: string;
  seedAction?: "recreate";
  // The id of the ad this chat is currently working on, if any. When set
  // (and that ad hasn't already been approved/rejected by admin), a
  // correction updates that same row instead of creating a new one — this
  // mirrors how the n8n build kept one row per campaign_id rather than
  // leaving an orphaned draft behind on every revision. Distinct from
  // seedAdId/seedAction above, which copies an *old, separate* ad as a
  // style reference for a brand-new campaign, not a correction of it.
  activeAdId?: string;
  // The client's answer to a trust-tier fast-lane offer (see
  // AgentResponse.fastLaneOffer): publish this pending ad immediately, or
  // leave it with admin for a human check anyway. Requires activeAdId.
  fastLaneDecision?: "publish_now" | "keep_in_review";
}

interface AgentRequest {
  message: string;
  history?: ConversationMessage[];
  userId?: string;
  metadata?: AgentMetadata;
  // jobId is optional and used when polling the status of a long‑running video.
  jobId?: string;
  videoPrompt?: string;
  pendingAd?: PendingAdPayload;
}

interface AgentStep {
  id: string;
  label: string;
  status: "in_progress" | "completed" | "failed";
  detail?: string;
  durationMs?: number;
}

interface AdCopyAsset {
  headline: string;
  body: string;
  cta: string;
  audience: string;
  audiencePlatforms?: {
    platform: PublishingPlatform;
    segments: { segment: string; type: string }[];
  }[];
  bullets?: string[];
  tone?: string;
  metrics?: Record<string, unknown>;
  adTitle?: string;
  shortDescription?: string;
  category?: string;
  servicesProducts?: string[];
  // Record of the planning / strategy / quality-review stages (see
  // _shared/campaign-pipeline.ts). Informational for admin review only.
  pipeline?: PipelineRecord;
}

interface ImageAsset {
  url: string;
  prompt: string;
  provider: string;
}

interface VideoAsset {
  /**
   * The state of the generated video. In addition to the normal 'ready' and
   * 'processing' states, a 'failed' state indicates the render encountered
   * an unrecoverable error. Clients should surface an appropriate error to
   * users when receiving a failed status.
   */
  status: "ready" | "processing" | "failed";
  /**
   * URL to the finished clip when the status is 'ready'. Absent otherwise.
   */
  url?: string;
  /**
   * The text prompt used to create the clip. Useful for display purposes.
   */
  prompt: string;
  /**
   * The provider/model used. Defaults to 'veo-3.1' in this implementation.
   */
  provider: string;
  /**
   * Duration of the clip in seconds. We request 8‑second renders by default.
   */
  durationSeconds: number;
  /**
   * Optional thumbnail preview. Provided when available.
   */
  thumbnailUrl?: string;
  /**
   * Job identifier for tracking in‑progress renders. Missing when not
   * applicable.
   */
  jobId?: string;
}

interface AgentAssets {
  adCopy?: AdCopyAsset;
  image?: ImageAsset;
  video?: VideoAsset;
  // arbitrary gallery property for user‑provided images
  [key: string]: unknown;
}

interface PendingAdPayload {
  copy?: AdCopyAsset;
  image?: ImageAsset;
  gallery?: string[];
  selectedPlatforms?: PublishingPlatform[];
  campaignSettings?: {
    dailyAdRate?: number;
    ctaUrl?: string;
    startDate?: string;
    endDate?: string;
    targetLocations?: string[];
    objective?: CampaignObjective;
  };
  platformConfigs?: Record<string, PlatformConfigInput>;
  // Carried through from the chat's metadata.activeAdId so that when a
  // video job finishes, the resulting ad record updates the same row this
  // chat has already been correcting, instead of starting a new one.
  activeAdId?: string;
}

interface CreditEvent {
  id: string;
  type: AICreditType;
  amount: number;
  description: string;
  status: "estimated" | "debited" | "blocked" | "skipped";
  occurredAt: string;
  detail?: string;
}

interface CreditBreakdown {
  estimatedTotal: number;
  chargedTotal: number;
  remainingCredits?: number;
  events: CreditEvent[];
}

interface CreditErrorInfo {
  type?: AICreditType | "bundle";
  requiredCredits?: number;
  remainingCredits?: number;
  planName?: string | null;
  detail?: string;
}

interface AgentResponse {
  ok: boolean;
  message: string;
  assets: AgentAssets;
  steps: AgentStep[];
  suggestions: string[];
  timestamp: string;
  adId?: string;
  creditBreakdown?: CreditBreakdown;
  creditError?: CreditErrorInfo;
  // Present when this ad qualified for the trust-tier fast lane on a
  // connected (client-owned) ad account. The ad is NOT auto-published —
  // it's saved as pending_approval and the client is offered an explicit
  // choice (see metadata.fastLaneDecision below) between publishing now
  // or sending it to admin for a human check anyway.
  fastLaneOffer?: { adId: string };
}

type AICreditType = "text" | "image" | "video";

const AI_CREDIT_COSTS: Record<AICreditType, number> = {
  text: 0.3,
  image: 1,
  video: 3.5,
};

const CREDIT_LABELS: Record<AICreditType, string> = {
  text: "text generation",
  image: "image generation",
  video: "video generation",
};

const formatCreditAmount = (value: number): string => {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value)
    ? value.toString()
    : value.toFixed(2).replace(/\.00$/, "");
};

interface AICreditSummary {
  subscriptionId: string;
  planName: string;
  planTier?: string | null;
  allowance: number;
  used: number;
  remaining: number;
}

class CreditError extends Error {
  code: string;
  creditType?: AICreditType;

  constructor(code: string, message: string, creditType?: AICreditType) {
    super(message);
    this.code = code;
    this.creditType = creditType;
    this.name = "CreditError";
  }
}

async function fetchAICreditSummary({
  supabase,
  userId,
}: {
  supabase: SupabaseClient;
  userId: string;
}): Promise<AICreditSummary> {
  const { data, error } = await supabase
    .from("user_subscriptions")
    .select(
      `
        id,
        started_at,
        ai_credit_period_start,
        billing_interval,
        subscription_plans (
          name,
          tier,
          ai_generation_enabled,
          ai_generation_credits,
          ai_generation_credits_yearly,
          ai_credit_cycle
        )
      `,
    )
    .eq("user_id", userId)
    .eq("status", "active")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data || !data.subscription_plans) {
    throw new CreditError(
      "NO_ACTIVE_SUBSCRIPTION",
      "No active subscription found for AI credits.",
    );
  }

  const plan = data.subscription_plans as {
    name?: string;
    tier?: string;
    ai_generation_enabled?: boolean;
    ai_generation_credits?: number;
    ai_generation_credits_yearly?: number | null;
    ai_credit_cycle?: string;
  };

  if (!plan.ai_generation_enabled) {
    throw new CreditError(
      "AI_DISABLED",
      "Your current subscription does not include AI generation.",
    );
  }

  // Same allowance as the dashboard: yearly allowance for yearly billing.
  const usesYearlyCredits = (data as { billing_interval?: string }).billing_interval === "yearly" ||
    plan.ai_credit_cycle === "yearly";
  const allowance = Number(
    usesYearlyCredits
      ? plan.ai_generation_credits_yearly ?? plan.ai_generation_credits ?? 0
      : plan.ai_generation_credits ?? 0,
  );
  // Only the current billing period counts; credits reset on renewal.
  const periodStart = (data as { ai_credit_period_start?: string | null }).ai_credit_period_start ??
    (data as { started_at?: string | null }).started_at ?? null;

  const { data: ledgerRows, error: ledgerError } = await supabase
    .from("ai_credit_ledger")
    .select("amount")
    .eq("user_id", userId)
    .eq("subscription_id", data.id)
    .gte("created_at", periodStart ?? "1970-01-01T00:00:00Z");

  if (ledgerError && ledgerError.code !== "PGRST116") {
    throw ledgerError;
  }

  const used = (ledgerRows ?? []).reduce(
    (sum, entry) => sum + Number(entry?.amount ?? 0),
    0,
  );
  const remaining = Math.max(allowance - used, 0);

  return {
    subscriptionId: data.id,
    planName: plan.name ?? plan.tier ?? "your plan",
    planTier: plan.tier ?? null,
    allowance,
    used,
    remaining,
  };
}

const hasSufficientCredits = (
  summary: AICreditSummary | null,
  cost: number,
): boolean => {
  if (!summary) return false;
  if (cost <= 0) return true;
  return summary.remaining >= cost;
};

async function spendAICredit({
  supabase,
  userId,
  summary,
  type,
  amount,
  description,
}: {
  supabase: SupabaseClient;
  userId: string;
  summary: AICreditSummary;
  type: AICreditType;
  amount: number;
  description: string;
}): Promise<void> {
  if (amount <= 0) return;

  const { data, error } = await supabase.rpc("spend_ai_credit", {
    p_user_id: userId,
    p_credit_type: type,
    p_amount: amount,
    p_description: description,
  });

  if (error) {
    const message = typeof error.message === "string" ? error.message : "";
    if (message.includes("INSUFFICIENT_CREDITS")) {
      throw new CreditError(
        "INSUFFICIENT_CREDITS",
        "Not enough credits remain for this generation.",
        type,
      );
    }
    if (message.includes("NO_ACTIVE_SUBSCRIPTION")) {
      throw new CreditError(
        "NO_ACTIVE_SUBSCRIPTION",
        "Your subscription is not active.",
        type,
      );
    }
    if (
      message.includes("AI_DISABLED") ||
      message.includes("NO_CREDITS_AVAILABLE")
    ) {
      throw new CreditError(
        "NO_CREDITS_AVAILABLE",
        "Your plan does not include credits for this asset.",
        type,
      );
    }
    throw new CreditError(
      "SPEND_FAILED",
      message || "Unable to update credit balance.",
      type,
    );
  }

  summary.used += amount;
  const recordedRemaining = Array.isArray(data) && data.length > 0 && data[0] &&
      typeof data[0].remaining !== "undefined"
    ? Number(data[0].remaining)
    : summary.remaining - amount;
  summary.remaining = Math.max(0, recordedRemaining);
}

/**
 * Generate a general chat response using the configured Gemini model.
 *
 * This helper provides a fallback for non‑campaign queries. It constructs a
 * message array that includes the conversation history (if any) and the
 * current user message, then calls the chat completions endpoint. A simple
 * system prompt instructs the model to behave as a helpful assistant. The
 * response content is extracted from the first choice and returned. Any
 * failures surface as errors to the caller.
 */
async function generateChatResponse({
  message,
  history,
}: {
  message: string;
  history: ConversationMessage[];
}): Promise<string> {
  const systemPrompt =
    `${NAME_DIRECTIVE} You are a helpful and knowledgeable advertising strategist. Only discuss topics related to marketing, advertising, media buying, campaign planning, ad creative production, or paid media performance. Politely refuse or redirect any request that falls outside advertising and creative work. Provide concise, accurate answers and follow user instructions. If the user asks for ad campaign assets, generate a brief campaign and prompt the correct helper functions.`;

  const contents = Array.isArray(history)
    ? history.map((entry) => ({
      role: entry.role === "assistant" ? "model" : "user",
      parts: [{ text: entry.content }],
    }))
    : [];
  contents.push({
    role: "user",
    parts: [{ text: message }],
  });

  const response = await callVertexModel({
    model: VERTEX_GEMINI_MODEL,
    body: {
      systemInstruction: {
        role: "system",
        parts: [{ text: systemPrompt }],
      },
      contents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 800,
      },
    },
  });

  const content = extractVertexText(response);
  return content?.trim() ?? "";
}

interface GeneratedCopy {
  headline: string;
  body: string;
  cta: string;
  audience: string;
  audiencePlatforms?: {
    platform: PublishingPlatform;
    segments: { segment: string; type: string }[];
  }[];
  bullets: string[];
  tone?: string;
  metrics?: Record<string, unknown>;
  imagePrompt: string;
  videoPrompt: string;
  trainingNotes?: string;
  adTitle?: string;
  shortDescription?: string;
  category?: string;
  servicesProducts?: string[];
  pipeline?: PipelineRecord;
}

interface ImageResult {
  url: string;
  prompt: string;
}

interface VideoResult {
  /**
   * The state of the video render. When the clip is complete the status is
   * 'ready' and a URL will be present. While the render is ongoing the status
   * is 'processing' and the jobId may be used to poll for completion. If the
   * render fails for any reason the status will be 'failed'.
   */
  status: "ready" | "processing" | "failed";
  /**
   * A publicly accessible URL to the finished clip. Only present when
   * `status` is 'ready'.
   */
  url?: string;
  /**
   * The text prompt used to generate this video. Provided back to the
   * client so it can be surfaced in the UI.
   */
  prompt: string;
  /**
   * A thumbnail preview image for the clip. Not all API versions return this
   * field. Only present when available and the video is ready.
   */
  thumbnailUrl?: string;
  /**
   * An opaque identifier for the asynchronous video render job. When present
   * the client can poll for updates using this ID. If missing the render
   * cannot be tracked and will be treated as failed.
   */
  jobId?: string;
  /**
   * The underlying provider/model used to generate the clip. Defaults to
   * 'veo-3.1' for Vertex AI renders.
   */
  provider?: string;
  /**
   * The length of the clip in seconds. We request 8‑second clips by default.
   */
  durationSeconds?: number;
  /**
   * Optional error message when status is 'failed'.
   */
  errorMessage?: string;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const headers = {
    ...corsHeaders,
    "Content-Type": "application/json",
  };

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers,
    });
  }

  let payload: AgentRequest | null = null;
  try {
    payload = await req.json();
  } catch (error) {
    logger.error("openai-campaign-agent: failed to parse body", error);
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers,
    });
  }

  // "Ask Anabel about a past campaign": a read-only question about the
  // signed-in person's own ads. Identity comes from their sign-in, never from
  // the request body.
  if ((payload as { action?: unknown } | null)?.action === "ask_about_campaign") {
    return await handleAskAboutCampaign(req, payload as unknown as Record<string, unknown>, headers);
  }

  const userId =
    typeof payload?.userId === "string" && payload.userId.trim().length > 0
      ? payload.userId
      : null;

  // Allow polling for video status by jobId. If the request payload contains
  // a `jobId` property, bypass normal message handling and fetch the current
  // status of the corresponding video from Vertex AI. This enables the client
  // UI to update when long‑running video renders complete. See
  // `pollVideoStatus` for details on how the API call is structured.
  if (payload?.jobId) {
    try {
      if (!vertexCredentials || !VERTEX_PROJECT_ID) {
        throw new Error(
          "Vertex AI is not configured. Set VERTEX_PROJECT_ID and VERTEX_SERVICE_ACCOUNT to poll video jobs.",
        );
      }
      const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
      const SUPABASE_SERVICE_ROLE_KEY =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabaseAdmin: SupabaseClient | null =
        SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
          ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
            auth: { persistSession: false },
          })
          : null;

      const video = await pollVideoStatus({
        jobId: payload.jobId,
        prompt: payload.videoPrompt,
      });
      let adId: string | undefined;
      let clientComplianceNote: string | null = null;
      let fastLaneOfferAdId: string | null = null;
      let finalVideo = video;

      const pendingAd = payload.pendingAd;
      const selectedPlatforms: PublishingPlatform[] =
        Array.isArray(pendingAd?.selectedPlatforms)
          ? pendingAd.selectedPlatforms.filter((
            platform,
          ): platform is PublishingPlatform =>
            SUPPORTED_PUBLISHING_PLATFORMS.includes(
              platform as PublishingPlatform,
            )
          )
          : [];
      const campaignSettings = pendingAd?.campaignSettings ?? {};
      const pendingPlatformConfigs = normalizePlatformConfigs(
        selectedPlatforms,
        pendingAd?.platformConfigs,
        {
          startDate: campaignSettings.startDate,
          endDate: campaignSettings.endDate,
          budget: typeof campaignSettings.dailyAdRate === "number" &&
              Number.isFinite(campaignSettings.dailyAdRate)
            ? campaignSettings.dailyAdRate
            : undefined,
          ctaUrl: campaignSettings.ctaUrl,
          locations: campaignSettings.targetLocations,
        },
      );

      if (
        finalVideo.status === "ready" && supabaseAdmin && userId &&
        pendingAd?.copy
      ) {
        const imageUrls: string[] = [];
        if (pendingAd.image?.url) {
          const storedImageUrl = await persistUrlToSupabase({
            supabase: supabaseAdmin,
            url: pendingAd.image.url,
            filenameHint: "image",
            bucket: "ad-images",
          });
          if (storedImageUrl) {
            imageUrls.push(storedImageUrl);
          } else {
            imageUrls.push(pendingAd.image.url);
          }
        }
        const storedGallery: string[] = [];
        if (Array.isArray(pendingAd.gallery)) {
          for (const entry of pendingAd.gallery) {
            if (typeof entry !== "string") continue;
            const stored = await persistUrlToSupabase({
              supabase: supabaseAdmin,
              url: entry,
              filenameHint: "gallery",
              bucket: "ad-images",
            });
            if (stored) storedGallery.push(stored);
          }
        }
        imageUrls.push(...storedGallery);
        if (finalVideo.url) {
          const storedVideoUrl = await persistUrlToSupabase({
            supabase: supabaseAdmin,
            url: finalVideo.url,
            filenameHint: "video",
            bucket: "ad-videos",
          });
          if (storedVideoUrl) {
            finalVideo = { ...finalVideo, url: storedVideoUrl };
          }
        }

        const copyPayload: GeneratedCopy = {
          headline: pendingAd.copy.headline ?? "AI Campaign",
          body: pendingAd.copy.body ?? "",
          cta: pendingAd.copy.cta ?? "Learn More",
          audience: pendingAd.copy.audience ?? "Target customers",
          bullets: pendingAd.copy.bullets ?? [],
          tone: pendingAd.copy.tone,
          metrics: pendingAd.copy.metrics,
          imagePrompt: pendingAd.image.prompt ?? pendingAd.copy.headline ?? "",
          videoPrompt: finalVideo.prompt ?? pendingAd.copy.headline ?? "",
          trainingNotes: undefined,
          adTitle: pendingAd.copy.adTitle,
          shortDescription: pendingAd.copy.shortDescription,
          category: pendingAd.copy.category,
          servicesProducts: pendingAd.copy.servicesProducts,
          // Came back through the browser, so rebuilt field-by-field and
          // marked as carried. Informational only; nothing that gates
          // publishing reads it.
          pipeline: sanitizeCarriedPipelineRecord(pendingAd.copy.pipeline) ??
            undefined,
        };

        const created = await createAdFromAssets({
          supabase: supabaseAdmin,
          userId,
          copy: copyPayload,
          imageUrls,
          video: finalVideo,
          platforms: selectedPlatforms,
          ctaUrl: campaignSettings.ctaUrl,
          dailyAdRate: campaignSettings.dailyAdRate,
          startDate: campaignSettings.startDate,
          endDate: campaignSettings.endDate,
          categoryName: copyPayload.category ?? pendingAd.copy.category ?? null,
          servicesProducts: copyPayload.servicesProducts ??
            pendingAd.copy.servicesProducts,
          shortDescription: copyPayload.shortDescription ?? null,
          objective: campaignSettings.objective,
          existingAdId: pendingAd.activeAdId ?? null,
        });
        adId = created.adId;

        // The ad is always saved as pending_approval here — nothing is
        // published automatically. When this client/ad qualifies for the
        // trust-tier fast lane, they're offered an explicit choice instead
        // (see metadata.fastLaneDecision); otherwise it simply waits for
        // admin, same as before.
        if (created.fastLaneEligible) {
          fastLaneOfferAdId = created.adId;
        }
        clientComplianceNote = describeComplianceIssuesForClient(
          created.complianceCheck,
        );
      }

      const fastLaneOfferNote = fastLaneOfferAdId
        ? describeFastLaneOffer()
        : null;
      const responseBody: AgentResponse = {
        ok: true,
        assets: { video: finalVideo },
        message: [clientComplianceNote, fastLaneOfferNote]
          .filter(Boolean)
          .join(" "),
        steps: [],
        suggestions: [],
        timestamp: new Date().toISOString(),
        adId,
        ...(fastLaneOfferAdId
          ? { fastLaneOffer: { adId: fastLaneOfferAdId } }
          : {}),
      };
      return new Response(JSON.stringify(responseBody), { headers });
    } catch (error) {
      logger.error("openai-campaign-agent: video polling failed", error);
      return new Response(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
        }),
        { status: 500, headers },
      );
    }
  }

  // Handle the client's answer to a trust-tier fast-lane offer. Bypasses
  // normal message handling the same way the jobId branch above does,
  // since this is a lightweight decision on an ad that already exists,
  // not a new generation request.
  const fastLaneDecision = payload?.metadata?.fastLaneDecision;
  const fastLaneAdId = payload?.metadata?.activeAdId;
  if (fastLaneDecision && fastLaneAdId) {
    try {
      const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
      const SUPABASE_SERVICE_ROLE_KEY =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const supabaseAdmin: SupabaseClient | null =
        SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
          ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
            auth: { persistSession: false },
          })
          : null;

      if (!supabaseAdmin || !userId) {
        return new Response(
          JSON.stringify({ error: "Unable to process that right now." }),
          { status: 400, headers },
        );
      }

      const { data: ad, error: adError } = await supabaseAdmin
        .from("ads")
        .select("id, user_id, status, publishing_platforms, duration_days, compliance_flags")
        .eq("id", fastLaneAdId)
        .maybeSingle();

      const trustTier = (ad?.compliance_flags as { trustTier?: { fastLaneEligible?: boolean } } | null)
        ?.trustTier;

      const stillEligible = !adError &&
        ad &&
        ad.user_id === userId &&
        ad.status === "pending_approval" &&
        trustTier?.fastLaneEligible === true;

      if (!stillEligible) {
        const response: AgentResponse = {
          ok: false,
          message:
            "That offer is no longer available for this ad — it may already have been reviewed, or something changed. It's still sitting with admin, so nothing has been lost.",
          assets: {},
          steps: [],
          suggestions: [],
          timestamp: new Date().toISOString(),
        };
        return new Response(JSON.stringify(response), { headers });
      }

      if (fastLaneDecision === "keep_in_review") {
        const response: AgentResponse = {
          ok: true,
          message:
            "Good call — I've left this with our admin team for a final check. You'll hear back once it's reviewed.",
          assets: {},
          steps: [],
          suggestions: [],
          timestamp: new Date().toISOString(),
          adId: fastLaneAdId,
        };
        return new Response(JSON.stringify(response), { headers });
      }

      // "publish_now" — re-check the billing mode fresh rather than trust
      // the flag saved at creation time, in case the client's plan changed
      // in between. The fast lane is never offered on the shared platform
      // account, so this must still come back connected_account.
      const freshBillingMode =
        (await resolvePublishingBillingMode(supabaseAdmin, userId)).mode;
      if (freshBillingMode !== "connected_account") {
        const response: AgentResponse = {
          ok: false,
          message:
            "This ad is still with admin for review — your account's publishing setup changed since this was created, so I can't publish it directly anymore. You'll hear back once a human has checked it.",
          assets: {},
          steps: [],
          suggestions: [],
          timestamp: new Date().toISOString(),
          adId: fastLaneAdId,
        };
        return new Response(JSON.stringify(response), { headers });
      }

      const { error: approveError } = await supabaseAdmin
        .from("ads")
        .update({ status: "approved" })
        .eq("id", fastLaneAdId);
      if (approveError) {
        throw approveError;
      }

      const platforms = Array.isArray(ad.publishing_platforms)
        ? ad.publishing_platforms
        : [];
      let publishWarning: string | null = null;
      if (platforms.length > 0) {
        const { error: publishError } = await supabaseAdmin.functions.invoke(
          "publish-to-platforms",
          {
            headers: { Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
            body: {
              adId: fastLaneAdId,
              userId,
              platforms,
              duration: ad.duration_days || 30,
            },
          },
        );
        if (publishError) {
          logger.warn(
            "openai-campaign-agent: client fast-lane publish failed",
            publishError,
          );
          publishWarning =
            " I approved it, but publishing hit a snag — our team has been notified and will sort it out.";
        }
      }

      const response: AgentResponse = {
        ok: true,
        message: `Done — your ad is published.${publishWarning ?? ""}`,
        assets: {},
        steps: [],
        suggestions: [],
        timestamp: new Date().toISOString(),
        adId: fastLaneAdId,
      };
      return new Response(JSON.stringify(response), { headers });
    } catch (error) {
      logger.error("openai-campaign-agent: fast-lane decision failed", error);
      return new Response(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
        }),
        { status: 500, headers },
      );
    }
  }

  const message = payload?.message?.trim();
  if (!message) {
    return new Response(JSON.stringify({ error: "Message is required" }), {
      status: 400,
      headers,
    });
  }

  if (isVeoCurlSampleRequest(message)) {
    const response: AgentResponse = {
      ok: true,
      message: buildVeoCurlSampleMessage(),
      assets: {},
      steps: [
        {
          id: "veo_curl",
          label: "Veo 3.1 preview cURL",
          status: "completed",
          detail:
            "Shared predictLongRunning example for veo-3.1-generate-preview",
        },
      ],
      suggestions: [
        "Generate a Veo prompt for my brand",
        "Show how to poll the operation status",
      ],
      timestamp: new Date().toISOString(),
    };

    return new Response(JSON.stringify(response), {
      status: 200,
      headers,
    });
  }

  const missingVertexInputs: string[] = [];
  if (!VERTEX_PROJECT_ID) missingVertexInputs.push("VERTEX_PROJECT_ID");
  if (!vertexCredentials) missingVertexInputs.push("VERTEX_SERVICE_ACCOUNT");

  if (missingVertexInputs.length > 0) {
    logger.error(
      "openai-campaign-agent: missing Vertex configuration",
      missingVertexInputs,
    );
    return new Response(
      JSON.stringify({
        ok: false,
        message:
          `I'm not available right now because the Vertex AI configuration is incomplete. Please set ${
            missingVertexInputs.join(
              ", ",
            )
          } to continue.`,
        assets: {},
        steps: [],
        suggestions: [],
        timestamp: new Date().toISOString(),
      }),
      {
        status: 503,
        headers,
      },
    );
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    "";

  const supabaseAdmin: SupabaseClient | null =
    SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
      ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      })
      : null;

  const steps: AgentStep[] = [];
  const stepTimings = new Map<string, number>();
  const creditEvents: CreditEvent[] = [];
  let estimatedCreditTotal = 0;
  let creditSummary: AICreditSummary | null = null;
  const refreshCreditSummary = async () => {
    if (!supabaseAdmin || !userId) return creditSummary;
    try {
      const refreshed = await fetchAICreditSummary({
        supabase: supabaseAdmin,
        userId,
      });
      creditSummary = refreshed;
      return refreshed;
    } catch (error) {
      logger.warn("openai-campaign-agent: credit summary refresh failed", {
        userId,
        error,
      });
      return creditSummary;
    }
  };
  const ensureCreditCoverage = async (cost: number): Promise<boolean> => {
    if (hasSufficientCredits(creditSummary, cost)) {
      return true;
    }
    await refreshCreditSummary();
    return hasSufficientCredits(creditSummary, cost);
  };

  const recordCreditEvent = (
    type: AICreditType,
    amount: number,
    description: string,
    status: CreditEvent["status"],
    detail?: string,
  ) => {
    creditEvents.push({
      id: crypto.randomUUID(),
      type,
      amount,
      description,
      status,
      detail,
      occurredAt: new Date().toISOString(),
    });
  };

  const buildCreditBreakdown = (): CreditBreakdown | undefined => {
    if (!creditEvents.length && estimatedCreditTotal <= 0) {
      return undefined;
    }
    const chargedTotal = creditEvents
      .filter((event) => event.status === "debited")
      .reduce((sum, event) => sum + event.amount, 0);
    const estimatedFromEvents = creditEvents
      .filter((event) => event.status === "estimated")
      .reduce((sum, event) => sum + event.amount, 0);
    const estimatedTotal = estimatedCreditTotal > 0
      ? estimatedCreditTotal
      : estimatedFromEvents;
    if (!estimatedTotal && !chargedTotal && !creditEvents.length) {
      return undefined;
    }
    return {
      estimatedTotal: Number(estimatedTotal.toFixed(2)),
      chargedTotal: Number(chargedTotal.toFixed(2)),
      remainingCredits: creditSummary?.remaining,
      events: creditEvents,
    };
  };

  const startStep = (id: string, label: string, detail?: string) => {
    const step: AgentStep = { id, label, status: "in_progress", detail };
    steps.push(step);
    stepTimings.set(id, Date.now());
    return step;
  };

  const finishStep = (
    id: string,
    status: AgentStep["status"],
    detail?: string,
  ) => {
    const step = steps.find((entry) => entry.id === id);
    if (!step) return;
    step.status = status;
    if (detail) step.detail = detail;
    const startedAt = stepTimings.get(id);
    if (typeof startedAt === "number") {
      step.durationMs = Date.now() - startedAt;
      stepTimings.delete(id);
    }
  };

  const buildCreditSuggestions = () => [
    "Visit the Credits page to review your balance.",
    "Upgrade your subscription for more AI credits.",
  ];

  const respondWithCreditError = (
    message: string,
    status = 402,
    creditError?: CreditErrorInfo,
  ) => {
    const response: AgentResponse = {
      ok: false,
      message,
      assets: {},
      steps,
      suggestions: buildCreditSuggestions(),
      timestamp: new Date().toISOString(),
    };
    const breakdown = buildCreditBreakdown();
    if (breakdown) {
      response.creditBreakdown = breakdown;
    }
    if (creditError) {
      response.creditError = creditError;
    }
    return new Response(JSON.stringify(response), {
      status,
      headers,
    });
  };

  const respondWithCreditShortfall = (
    type: AICreditType,
    summary?: AICreditSummary,
    required?: number,
    detail?: string,
  ) => {
    const planName = summary?.planName ?? "your plan";
    const label = CREDIT_LABELS[type];
    const remaining = summary ? formatCreditAmount(summary.remaining) : "0";
    const needed = typeof required === "number"
      ? formatCreditAmount(required)
      : "additional";
    const message =
      `You do not have enough credits left on ${planName} to cover ${label} (${remaining} remaining, ${needed} required). Visit the Credits page to review your balance or upgrade your plan for more credits.`;
    if (typeof required === "number" && required > estimatedCreditTotal) {
      estimatedCreditTotal = required;
    }
    if (typeof required === "number") {
      recordCreditEvent(
        type,
        required,
        label,
        "blocked",
        detail ?? "Insufficient credits available",
      );
    }
    return respondWithCreditError(message, 402, {
      type,
      requiredCredits: required,
      remainingCredits: summary?.remaining,
      planName,
      detail,
    });
  };
  const respondWithBundleShortfall = (
    summary: AICreditSummary,
    required: number,
    types: AICreditType[],
  ) => {
    const remaining = formatCreditAmount(summary.remaining);
    const need = formatCreditAmount(required);
    const labels = types.length === 1
      ? CREDIT_LABELS[types[0]]
      : `${types.map((type) => CREDIT_LABELS[type]).join(", ")} requests`;
    const message =
      `This run requires ${need} credits for ${labels}, but only ${remaining} remain on ${
        summary.planName || "your plan"
      }. Top up or upgrade before running another bundle.`;
    estimatedCreditTotal = Math.max(estimatedCreditTotal, required);
    types.forEach((type) => {
      recordCreditEvent(
        type,
        AI_CREDIT_COSTS[type],
        `Bundle preflight for ${CREDIT_LABELS[type]}`,
        "blocked",
        "Bundle preflight failed",
      );
    });
    return respondWithCreditError(message, 402, {
      type: "bundle",
      requiredCredits: required,
      remainingCredits: summary.remaining,
      planName: summary.planName,
    });
  };

  startStep(
    "interpret",
    "Understand creative brief",
    "Parsing user intent and context",
  );
  const metadata: AgentMetadata = payload?.metadata ?? {};
  const chatModeOnly = metadata.chatMode === true;
  const forceCampaign = chatModeOnly ? false : metadata.forceCampaign === true;
  const requestedAssets = metadata.requestedAssets ?? {};
  const userProvidedImages =
    Array.isArray(metadata.userImages) && metadata.userImages.length > 0
      ? Array.from(
        new Set(
          metadata.userImages
            .filter((url): url is string =>
              typeof url === "string" && url.trim().length > 0
            )
            .map((url) => url.trim()),
        ),
      )
      : [];
  const selectedPlatforms: PublishingPlatform[] =
    Array.isArray(metadata.selectedPlatforms)
      ? Array.from(
        new Set(
          metadata.selectedPlatforms.filter((
            platform,
          ): platform is PublishingPlatform =>
            SUPPORTED_PUBLISHING_PLATFORMS.includes(
              platform as PublishingPlatform,
            )
          ),
        ),
      )
      : [];
  const campaignSettings = {
    dailyAdRate: typeof metadata.dailyAdRate === "number" &&
        Number.isFinite(metadata.dailyAdRate)
      ? metadata.dailyAdRate
      : undefined,
    ctaUrl: metadata.ctaUrl,
    startDate: metadata.startDate,
    endDate: metadata.endDate,
    targetLocations: Array.isArray(metadata.targetLocations)
      ? metadata.targetLocations.filter((loc): loc is string =>
        typeof loc === "string" && loc.trim().length > 0
      )
      : undefined,
    objective: isCampaignObjective(metadata.objective)
      ? metadata.objective
      : undefined,
  };
  const seedAdId =
    typeof metadata.seedAdId === "string" && metadata.seedAdId.trim().length > 0
      ? metadata.seedAdId.trim()
      : null;
  const seedAction = metadata.seedAction === "recreate" ? "recreate" : null;
  // Lessons the owner un-ticked for this one ad.
  const excludedLessonIds = new Set(
    Array.isArray(metadata.excludedLessonIds)
      ? metadata.excludedLessonIds
        .filter((id: unknown): id is string => typeof id === "string" && id.length <= 64)
        .slice(0, 50)
      : [],
  );
  const activeAdId =
    typeof metadata.activeAdId === "string" &&
      metadata.activeAdId.trim().length > 0
      ? metadata.activeAdId.trim()
      : null;
  const normalizedPlatformConfigs = normalizePlatformConfigs(
    selectedPlatforms,
    metadata.platformConfigs,
    {
      startDate: campaignSettings.startDate,
      endDate: campaignSettings.endDate,
      budget: campaignSettings.dailyAdRate,
      ctaUrl: campaignSettings.ctaUrl,
      locations: campaignSettings.targetLocations,
    },
  );
  const wantsImageAsset = !chatModeOnly && requestedAssets.image !== false;
  const wantsVideoAsset = !chatModeOnly && requestedAssets.video !== false;

  const conversationHistory: ConversationMessage[] =
    Array.isArray(payload?.history)
      ? (payload.history as ConversationMessage[]).slice(-HISTORY_WINDOW)
      : [];
  const historyText = formatHistory(conversationHistory);
  finishStep(
    "interpret",
    "completed",
    historyText ? "Conversation history incorporated" : "Single‑turn prompt",
  );

  const campaignIntent = detectCampaignIntent(message, conversationHistory);
  const hasCampaignIntent = !chatModeOnly && (campaignIntent || forceCampaign);
  if (!hasCampaignIntent) {
    // When the request is not obviously a campaign brief, respond using Gemini
    // chat completions instead of prompting the user for marketing details.
    const chatStep = startStep("chat", "Answer query");
    let chatMessage: string | null = null;
    try {
      chatMessage = await generateChatResponse({
        message,
        history: conversationHistory,
      });
      finishStep(chatStep.id, "completed");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      finishStep(chatStep.id, "failed", reason);
      logger.error("openai-campaign-agent: general query failed", reason);
    }

    const response: AgentResponse = {
      ok: Boolean(chatMessage),
      message: chatMessage ??
        "I'm sorry, I couldn't process your request at this time.",
      assets: {},
      steps,
      suggestions: [],
      timestamp: new Date().toISOString(),
    };

    return new Response(JSON.stringify(response), {
      status: chatMessage ? 200 : 207,
      headers,
    });
  }

  if (!userId) {
    return respondWithCreditError(
      "You must be signed in to generate campaigns.",
      401,
    );
  }

  if (!supabaseAdmin) {
    logger.error(
      "openai-campaign-agent: missing service client for credit tracking",
    );
    return respondWithCreditError(
      "AI credits are not available right now. Please try again later.",
      503,
    );
  }

  const { data: connectedRows, error: connectedRowsError } = await supabaseAdmin
    .from("user_platform_connections")
    .select("platform, status")
    .eq("user_id", userId)
    .eq("status", "connected");

  if (connectedRowsError) {
    logger.error(
      "openai-campaign-agent: failed to verify social connections",
      connectedRowsError,
    );
    return respondWithCreditError(
      "We could not verify your social account connections. Please try again in a moment.",
      500,
      {
        detail: connectedRowsError.message,
      },
    );
  }

  if (!connectedRows || connectedRows.length === 0) {
    logger.info("openai-campaign-agent blocked: no connected platform", {
      userId,
    });
    return respondWithCreditError(
      "Connect at least one social account in Social Connections before using AI Generate.",
      403,
      {
        detail: "platform_connection_required",
      },
    );
  }

  let seedContext: SeedAdContext | null = null;
  if (seedAdId && seedAction === "recreate") {
    try {
      seedContext = await loadSeedAdContext({
        supabase: supabaseAdmin,
        userId,
        adId: seedAdId,
      });
    } catch (error) {
      logger.warn("openai-campaign-agent: failed to load seed ad context", {
        userId,
        adId: seedAdId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  try {
    creditSummary = await fetchAICreditSummary({
      supabase: supabaseAdmin,
      userId,
    });
  } catch (error) {
    if (error instanceof CreditError) {
      logger.warn("openai-campaign-agent: credit summary unavailable", {
        userId,
        code: error.code,
      });
      let userMessage = error.message ||
        "Unable to verify your AI credits right now.";
      if (error.code === "NO_ACTIVE_SUBSCRIPTION") {
        userMessage =
          "We could not find an active subscription connected to your account. Upgrade to a plan with AI credits to keep using Anabel.";
      } else if (error.code === "AI_DISABLED") {
        userMessage =
          "Your current subscription does not include AI generation credits. Upgrade your plan to unlock Anabel.";
      } else if (error.code === "NO_CREDITS_AVAILABLE") {
        userMessage =
          "Your plan has not been allocated AI credits yet. Visit the Credits page or upgrade your plan to continue.";
      }
      return respondWithCreditError(userMessage);
    }
    logger.error(
      "openai-campaign-agent: unexpected credit summary failure",
      error,
    );
    return respondWithCreditError(
      "Unable to verify your AI credits at this time. Please try again shortly.",
      500,
    );
  }

  if (!creditSummary) {
    return respondWithCreditError(
      "AI credits are not available right now. Please try again shortly.",
      500,
    );
  }

  const requestedTypes: AICreditType[] = [];
  if (!chatModeOnly || hasCampaignIntent) {
    requestedTypes.push("text");
  }
  if (wantsImageAsset) {
    requestedTypes.push("image");
  }
  if (wantsVideoAsset) {
    requestedTypes.push("video");
  }
  const bundleCost = requestedTypes.reduce(
    (sum, type) => sum + AI_CREDIT_COSTS[type],
    0,
  );
  if (requestedTypes.length > 0) {
    estimatedCreditTotal = bundleCost;
    requestedTypes.forEach((type) => {
      recordCreditEvent(
        type,
        AI_CREDIT_COSTS[type],
        CREDIT_LABELS[type],
        "estimated",
      );
    });
  }
  if (bundleCost > 0 && !(await ensureCreditCoverage(bundleCost))) {
    return respondWithBundleShortfall(
      creditSummary,
      bundleCost,
      requestedTypes,
    );
  }

  const copyStep = startStep(
    "copy",
    "Generate conversion‑focused copy",
  );
  let generatedCopy: GeneratedCopy | null = null;
  let pipelineRecord: PipelineRecord | null = null;
  if (!(await ensureCreditCoverage(AI_CREDIT_COSTS.text))) {
    finishStep(copyStep.id, "failed", "Insufficient text credits");
    return respondWithCreditShortfall(
      "text",
      creditSummary,
      AI_CREDIT_COSTS.text,
    );
  }
  try {
    const pipelineStartedAt = Date.now();
    const premium = supabaseAdmin && userId
      ? await isPremiumUser(supabaseAdmin, userId)
      : false;
    // Hard off-switch (server setting) AND the admin on/off switch.
    const planningOn = PIPELINE_ENABLED &&
      (supabaseAdmin ? await isPlanningSwitchOn(supabaseAdmin) : true);
    const pre = await runPreCopyStages({
      planningOn,
      message,
      historyText,
      seedText: seedContext ? formatSeedAdContext(seedContext) : null,
      platforms: selectedPlatforms,
      ctaUrl: campaignSettings.ctaUrl,
      startedAt: pipelineStartedAt,
      premium,
      // When this chat is correcting an ad it already made, reuse the website
      // facts from last time instead of fetching the site again.
      loadPriorWebsite: async (url) => {
        if (!supabaseAdmin || !activeAdId || !userId) return null;
        try {
          const { data } = await supabaseAdmin
            .from("ads")
            .select("compliance_flags")
            .eq("id", activeAdId)
            .eq("user_id", userId)
            .maybeSingle();
          const flags = data?.compliance_flags as
            | { pipeline?: { website?: WebsiteIntelligence | null } }
            | null
            | undefined;
          const site = flags?.pipeline?.website;
          if (
            site && site.url === url && site.inspection_status !== "failed"
          ) {
            return site;
          }
        } catch (_error) {
          // fall through to a fresh read
        }
        return null;
      },
      loadLessons: async () => {
        if (!supabaseAdmin || !userId) return [];
        const { data, error } = await supabaseAdmin
          .from("learning_lessons")
          .select("id, lesson")
          .eq("user_id", userId)
          .eq("is_active", true)
          .eq("use_in_ads", true)
          .order("updated_at", { ascending: false })
          .limit(10);
        if (error) return [];
        return (data ?? [])
          .filter((row: { id: string }) => !excludedLessonIds.has(row.id))
          .map((row: { lesson: string }) => row.lesson);
      },
    });
    generatedCopy = await generateAdCopy({
      message,
      historyText,
      seedContext,
      platforms: selectedPlatforms,
      groundingContext: pre.groundingContext,
    });
    generatedCopy = ensureVisualPrompts(generatedCopy, message);
    const review = await runPostCopyReview({
      planningOn,
      copy: generatedCopy,
      message,
      platforms: selectedPlatforms,
      groundingContext: pre.groundingContext,
      startedAt: pipelineStartedAt,
      premium,
    });
    generatedCopy = review.copy;
    const stagesSkipped = review.skipped
      ? [...pre.stagesSkipped, review.skipped]
      : pre.stagesSkipped;
    if (pre.intel || pre.plan || pre.strategy || review.evaluation) {
      pipelineRecord = createPipelineRecord({
        website: pre.intel,
        plan: pre.plan,
        strategy: pre.strategy,
        evaluation: review.evaluation,
        stagesSkipped,
        lessonsUsed: pre.lessons,
      });
      generatedCopy = { ...generatedCopy, pipeline: pipelineRecord };
    }
    await spendAICredit({
      supabase: supabaseAdmin,
      userId,
      summary: creditSummary,
      type: "text",
      amount: AI_CREDIT_COSTS.text,
      description: "Campaign copy generation",
    });
    recordCreditEvent(
      "text",
      AI_CREDIT_COSTS.text,
      "Campaign copy generation",
      "debited",
    );
    finishStep(
      copyStep.id,
      "completed",
      `Created "${generatedCopy.headline}" with CTA "${generatedCopy.cta}"`,
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    finishStep(copyStep.id, "failed", reason);
    if (error instanceof CreditError) {
      logger.warn("openai-campaign-agent: text credit deduction failed", {
        userId,
        code: error.code,
      });
      const refreshed = await refreshCreditSummary();
      if (
        error.code === "INSUFFICIENT_CREDITS" ||
        error.code === "NO_CREDITS_AVAILABLE"
      ) {
        return respondWithCreditShortfall(
          "text",
          refreshed ?? creditSummary,
          AI_CREDIT_COSTS.text,
          error.message,
        );
      }
      return respondWithCreditError(
        "Unable to deduct AI credits for text generation right now. Please retry in a moment.",
        500,
        {
          type: error.creditType ?? "text",
          remainingCredits: refreshed?.remaining ?? creditSummary?.remaining,
          planName: refreshed?.planName ?? creditSummary?.planName,
          detail: reason,
        },
      );
    }
    logger.error("openai-campaign-agent: copy generation failed", reason);
  }

  const imageStep = startStep(
    "image",
    // Updated label: reflect Imagen 4.0 as the default provider rather than Nano Banana
    "Design hero image",
    requestedAssets.image
      ? "Generating requested concept visuals for the ad"
      : "Generating concept visuals for the ad",
  );
  let generatedImage: ImageResult | null = null;
  const hasUserImages = userProvidedImages.length > 0;
  if (generatedCopy && wantsImageAsset && !generatedImage) {
    if (!(await ensureCreditCoverage(AI_CREDIT_COSTS.image))) {
      finishStep(imageStep.id, "failed", "Insufficient image credits");
      return respondWithCreditShortfall(
        "image",
        creditSummary,
        AI_CREDIT_COSTS.image,
      );
    }
    try {
      generatedImage = await generateImageAsset({
        prompt: generatedCopy.imagePrompt,
        referenceImageUrl: hasUserImages ? userProvidedImages[0] : undefined,
      });
      await spendAICredit({
        supabase: supabaseAdmin,
        userId,
        summary: creditSummary,
        type: "image",
        amount: AI_CREDIT_COSTS.image,
        description: "Hero image generation",
      });
      recordCreditEvent(
        "image",
        AI_CREDIT_COSTS.image,
        "Hero image generation",
        "debited",
      );
      finishStep(imageStep.id, "completed", "Hero image created");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      finishStep(imageStep.id, "failed", reason);
      if (error instanceof CreditError) {
        logger.warn("openai-campaign-agent: image credit deduction failed", {
          userId,
          code: error.code,
        });
        const refreshed = await refreshCreditSummary();
        if (
          error.code === "INSUFFICIENT_CREDITS" ||
          error.code === "NO_CREDITS_AVAILABLE"
        ) {
          return respondWithCreditShortfall(
            "image",
            refreshed ?? creditSummary,
            AI_CREDIT_COSTS.image,
            error.message,
          );
        }
        return respondWithCreditError(
          "Unable to deduct AI credits for image generation right now. Please retry in a moment.",
          500,
          {
            type: error.creditType ?? "image",
            remainingCredits: refreshed?.remaining ?? creditSummary?.remaining,
            planName: refreshed?.planName ?? creditSummary?.planName,
            detail: reason,
          },
        );
      }
      logger.error("openai-campaign-agent: image generation failed", reason);
    }
  } else if (!wantsImageAsset) {
    finishStep(
      imageStep.id,
      "completed",
      "Skipped image generation per request",
    );
  } else {
    finishStep(
      imageStep.id,
      "failed",
      "Skipped because copy generation was unsuccessful",
    );
  }

  const videoStep = startStep(
    "video",
    "Render 8s video",
    requestedAssets.video
      ? "Rendering requested cinematic ad sequence"
      : "Requesting cinematic ad sequence",
  );
  let generatedVideo: VideoResult | null = null;
  if (generatedCopy && wantsVideoAsset) {
    if (!(await ensureCreditCoverage(AI_CREDIT_COSTS.video))) {
      finishStep(videoStep.id, "failed", "Insufficient video credits");
      return respondWithCreditShortfall(
        "video",
        creditSummary,
        AI_CREDIT_COSTS.video,
      );
    }
    try {
      const referenceImageUrl = normalizeReferenceImage(
        hasUserImages ? userProvidedImages[0] : undefined,
      );
      // If a video job is already in progress and we already have an image,
      // skip regenerating the image. Just kick off or continue the video.
      generatedVideo = await generateVideoAsset({
        prompt: generatedCopy.videoPrompt,
        imageUrl: referenceImageUrl,
      });
      await spendAICredit({
        supabase: supabaseAdmin,
        userId,
        summary: creditSummary,
        type: "video",
        amount: AI_CREDIT_COSTS.video,
        description: "Cinematic video generation",
      });
      recordCreditEvent(
        "video",
        AI_CREDIT_COSTS.video,
        "Cinematic video generation",
        "debited",
      );

      if (generatedVideo.status === "ready") {
        finishStep(
          videoStep.id,
          "completed",
          "8‑second video ready to preview",
        );
      } else {
        finishStep(videoStep.id, "completed", "Video rendering in background");
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      finishStep(videoStep.id, "failed", reason);
      if (error instanceof CreditError) {
        logger.warn("openai-campaign-agent: video credit deduction failed", {
          userId,
          code: error.code,
        });
        const refreshed = await refreshCreditSummary();
        if (
          error.code === "INSUFFICIENT_CREDITS" ||
          error.code === "NO_CREDITS_AVAILABLE"
        ) {
          return respondWithCreditShortfall(
            "video",
            refreshed ?? creditSummary,
            AI_CREDIT_COSTS.video,
            error.message,
          );
        }
        return respondWithCreditError(
          "Unable to deduct AI credits for video generation right now. Please retry in a moment.",
          500,
          {
            type: error.creditType ?? "video",
            remainingCredits: refreshed?.remaining ?? creditSummary?.remaining,
            planName: refreshed?.planName ?? creditSummary?.planName,
            detail: reason,
          },
        );
      }
      logger.error("openai-campaign-agent: video generation failed", reason);
    }
  } else if (!wantsVideoAsset) {
    finishStep(
      videoStep.id,
      "completed",
      "Skipped video generation per request",
    );
  } else {
    finishStep(
      videoStep.id,
      "failed",
      "Skipped because copy generation was unsuccessful",
    );
  }

  const canFinalizeNow = !wantsVideoAsset || generatedVideo?.status === "ready";

  // Upload generated assets to Supabase Storage so downstream consumers have direct links.
  if (supabaseAdmin && generatedImage?.url) {
    const storedImageUrl = await persistUrlToSupabase({
      supabase: supabaseAdmin,
      url: generatedImage.url,
      filenameHint: "image",
      bucket: "ad-images",
    });
    if (storedImageUrl) {
      generatedImage.url = storedImageUrl;
    }
  }
  if (
    supabaseAdmin && generatedVideo?.url && generatedVideo.status === "ready"
  ) {
    const storedVideoUrl = await persistUrlToSupabase({
      supabase: supabaseAdmin,
      url: generatedVideo.url,
      filenameHint: "video",
      bucket: "ad-videos",
    });
    if (storedVideoUrl) {
      generatedVideo.url = storedVideoUrl;
    }
  }

  // Automatic check: is the image/video really there and the right kind of
  // file? A clearly bad file is dropped (image) or marked failed (video) so
  // the client can redo it instead of being shown something broken.
  if (generatedImage?.url) {
    const imageCheck = await checkMediaAsset(generatedImage.url, "image");
    if (!imageCheck.ok) {
      logger.warn("openai-campaign-agent: image failed automatic check", imageCheck.problem);
      generatedImage = null;
    }
  }
  if (generatedVideo?.status === "ready" && generatedVideo.url) {
    const videoCheck = await checkMediaAsset(generatedVideo.url, "video");
    if (!videoCheck.ok) {
      logger.warn("openai-campaign-agent: video failed automatic check", videoCheck.problem);
      generatedVideo = {
        ...generatedVideo,
        status: "failed",
        url: undefined,
        errorMessage: videoCheck.problem ?? "The video did not pass the automatic check.",
      };
    }
  }

  const assets: AgentAssets = {};
  const imageSources = generatedImage ? [generatedImage.url] : [];
  const videoUrlForStorage = generatedVideo?.status === "ready"
    ? generatedVideo.url ?? null
    : null;
  if (generatedCopy) {
    assets.adCopy = {
      headline: generatedCopy.headline,
      body: generatedCopy.body,
      cta: generatedCopy.cta,
      audience: generatedCopy.audience,
      audiencePlatforms: generatedCopy.audiencePlatforms,
      bullets: generatedCopy.bullets,
      tone: generatedCopy.tone,
      metrics: generatedCopy.metrics,
      adTitle: generatedCopy.adTitle,
      shortDescription: generatedCopy.shortDescription,
      category: generatedCopy.category,
      servicesProducts: generatedCopy.servicesProducts,
      pipeline: generatedCopy.pipeline,
    };
  }
  if (generatedImage) {
    assets.image = {
      url: generatedImage.url,
      prompt: generatedImage.prompt,
      provider: hasUserImages ? "user-uploaded" : VERTEX_IMAGE_MODEL,
    };
  }
  if (generatedVideo) {
    assets.video = {
      status: generatedVideo.status,
      url: videoUrlForStorage ?? undefined,
      prompt: generatedVideo.prompt,
      provider: VERTEX_VIDEO_MODEL,
      durationSeconds: generatedVideo.durationSeconds ?? 8,
      thumbnailUrl: generatedVideo.thumbnailUrl,
      jobId: generatedVideo.jobId,
      errorMessage: generatedVideo.errorMessage,
    };
  }

  const trainingStep = startStep(
    "training",
    "Update creative memory",
    "Saving learnings for future campaigns",
  );
  if (supabaseAdmin && payload?.userId && generatedCopy) {
    try {
      await persistTrainingMemory({
        supabase: supabaseAdmin,
        userId,
        copy: generatedCopy,
        image: generatedImage,
        video: generatedVideo,
      });
      finishStep(
        trainingStep.id,
        "completed",
        "Insights stored for future recommendations",
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      finishStep(trainingStep.id, "failed", reason);
      logger.error(
        "openai-campaign-agent: training persistence failed",
        reason,
      );
    }
  } else {
    finishStep(
      trainingStep.id,
      "failed",
      "Skipped because user context or storage is unavailable",
    );
  }

  let createdAdId: string | null = null;
  let createdAdFastLaneEligible = false;
  let createdAdComplianceNote: string | null = null;
  if (supabaseAdmin && payload?.userId && generatedCopy && canFinalizeNow) {
    const adStep = startStep(
      "ad_record",
      "Save campaign to Ads",
      "Capturing AI-generated draft so it is reviewable",
    );
    try {
      const { adId, fastLaneEligible, complianceCheck } = await createAdFromAssets({
        supabase: supabaseAdmin,
        userId,
        copy: generatedCopy,
        imageUrls: imageSources,
        video: videoUrlForStorage
          ? { ...generatedVideo, url: videoUrlForStorage }
          : null,
        platforms: selectedPlatforms,
        ctaUrl: campaignSettings.ctaUrl ?? null,
        dailyAdRate: campaignSettings.dailyAdRate,
        startDate: campaignSettings.startDate,
        endDate: campaignSettings.endDate,
        categoryName: generatedCopy.category ?? null,
        servicesProducts: generatedCopy.servicesProducts,
        shortDescription: generatedCopy.shortDescription ?? null,
        objective: campaignSettings.objective,
        existingAdId: activeAdId,
      });
      createdAdId = adId;
      createdAdFastLaneEligible = fastLaneEligible;
      createdAdComplianceNote = describeComplianceIssuesForClient(
        complianceCheck,
      );
      finishStep(adStep.id, "completed", "Ad draft saved to dashboard");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      finishStep(adStep.id, "failed", reason);
      logger.error("openai-campaign-agent: ad creation failed", reason);
    }
  }

  let createdAdFastLaneOfferNote: string | null = null;
  if (
    createdAdId &&
    selectedPlatforms.length > 0 &&
    supabaseAdmin &&
    payload?.userId &&
    canFinalizeNow &&
    (!wantsVideoAsset || generatedVideo?.status === "ready")
  ) {
    // The ad is always saved as pending_approval here — nothing publishes
    // automatically. A client/ad that qualifies for the trust-tier fast
    // lane is offered an explicit choice instead (publish now, or send to
    // admin anyway — see metadata.fastLaneDecision); everyone else simply
    // waits for admin, same as before.
    const publishStep = startStep(
      "publish",
      "Awaiting approval",
      `${selectedPlatforms.length} platform(s) selected — queued for admin review before publishing`,
    );
    finishStep(
      publishStep.id,
      "completed",
      createdAdFastLaneEligible
        ? "Ad passed every automatic check — client offered the fast-lane choice"
        : "Ad sent for admin approval; it will publish once approved",
    );
    if (createdAdFastLaneEligible) {
      createdAdFastLaneOfferNote = describeFastLaneOffer();
    }
  }
  if (
    !canFinalizeNow && wantsVideoAsset &&
    generatedVideo?.status === "processing"
  ) {
    steps.push({
      id: "await_video_publish",
      label: "Waiting for video to finish",
      status: "in_progress",
      detail: "Ad draft and publishing will start after the video is ready.",
    });
  }

  const assistantMessage = buildAssistantMessage({
    copy: generatedCopy,
    image: generatedImage,
    video: generatedVideo,
  });
  const trailingNotes = [
    createdAdComplianceNote,
    describePipelineForClient(pipelineRecord),
    createdAdFastLaneOfferNote,
  ]
    .filter(Boolean)
    .join(" ");
  const messageWithComplianceNote = trailingNotes
    ? `${assistantMessage}\n\n${trailingNotes}`
    : assistantMessage;

  const response: AgentResponse = {
    ok: Boolean(generatedCopy),
    message: messageWithComplianceNote,
    assets,
    steps,
    suggestions: buildFollowUpSuggestions(generatedCopy),
    timestamp: new Date().toISOString(),
    adId: createdAdId ?? undefined,
    ...(createdAdFastLaneEligible && createdAdId
      ? { fastLaneOffer: { adId: createdAdId } }
      : {}),
  };
  const creditBreakdown = buildCreditBreakdown();
  if (creditBreakdown) {
    response.creditBreakdown = creditBreakdown;
  }

  return new Response(JSON.stringify(response), {
    status: generatedCopy ? 200 : 207,
    headers,
  });
});

interface CreateAdPayload {
  supabase: SupabaseClient;
  userId: string;
  copy: GeneratedCopy;
  imageUrls: string[];
  video: VideoResult | null;
  platforms: PublishingPlatform[];
  ctaUrl?: string | null;
  dailyAdRate?: number;
  startDate?: string;
  endDate?: string;
  categoryName?: string | null;
  servicesProducts?: string[];
  shortDescription?: string | null;
  objective?: CampaignObjective;
  // When set, and that ad still belongs to this user and hasn't already
  // been approved/rejected by admin, this call updates that existing row
  // instead of inserting a new one — see the AgentMetadata.activeAdId
  // comment for why.
  existingAdId?: string | null;
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

const computeDurationDays = (
  startDate?: string | null,
  endDate?: string | null,
): number | null => {
  if (!startDate || !endDate) return null;
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diff = end.getTime() - start.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
  return days > 0 ? days : null;
};

const normalizePlatformConfigs = (
  platforms: PublishingPlatform[],
  platformConfigs?: Record<string, PlatformConfigInput>,
  fallback?: {
    startDate?: string;
    endDate?: string;
    budget?: number;
    ctaUrl?: string;
    locations?: string | string[];
  },
): Record<PublishingPlatform, PlatformConfigInput> => {
  const base: Record<PublishingPlatform, PlatformConfigInput> = {} as Record<
    PublishingPlatform,
    PlatformConfigInput
  >;
  platforms.forEach((platform) => {
    const config = platformConfigs?.[platform] ?? {};
    const budgetCandidate =
      typeof config.budget === "number" && Number.isFinite(config.budget)
        ? config.budget
        : typeof fallback?.budget === "number" &&
            Number.isFinite(fallback.budget)
        ? fallback.budget
        : undefined;
    const locationsValue = config.locations ?? fallback?.locations;
    const locations = Array.isArray(locationsValue) && locationsValue.length > 0
      ? locationsValue.join(", ")
      : typeof locationsValue === "string"
      ? locationsValue
      : undefined;
    base[platform] = {
      ...config,
      startDate: config.startDate ?? fallback?.startDate,
      endDate: config.endDate ?? fallback?.endDate,
      budget: budgetCandidate,
      ctaUrl: config.ctaUrl ?? fallback?.ctaUrl,
      locations,
    };
  });
  return base;
};

const normalizeReferenceImage = (url?: string | null): string | undefined => {
  if (!url || typeof url !== "string") return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  // Veo rejects empty or data URI placeholders; accept only http/https URLs.
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  return trimmed;
};

const guessImageMimeType = (url: string, fallback = "image/png"): string => {
  const lower = url.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".bmp")) return "image/bmp";
  if (lower.endsWith(".tif") || lower.endsWith(".tiff")) return "image/tiff";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".heic")) return "image/heic";
  return fallback;
};

const fetchReferenceImagePayload = async (
  url?: string | null,
): Promise<{ bytesBase64Encoded: string; mimeType: string } | undefined> => {
  if (!url) return undefined;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      logger.warn("openai-campaign-agent: failed to download reference image", {
        url,
        status: response.status,
      });
      return undefined;
    }
    const arrayBuffer = await response.arrayBuffer();
    if (!arrayBuffer.byteLength) {
      logger.warn("openai-campaign-agent: empty reference image response", {
        url,
      });
      return undefined;
    }
    const mimeTypeHeader = response.headers.get("content-type");
    const mimeType = mimeTypeHeader?.split(";")[0]?.trim() ||
      guessImageMimeType(url);
    const bytesBase64Encoded = encodeBase64(new Uint8Array(arrayBuffer));
    return { bytesBase64Encoded, mimeType };
  } catch (error) {
    logger.warn("openai-campaign-agent: reference image fetch failed", {
      url,
      error,
    });
    return undefined;
  }
};

async function resolveCategoryId({
  supabase,
  categoryName,
}: {
  supabase: SupabaseClient;
  categoryName?: string | null;
}): Promise<string | null> {
  if (!categoryName) return null;
  const normalized = categoryName.trim();
  if (!normalized) return null;

  const tryLookup = async (query: string) => {
    const { data, error } = await supabase
      .from("ad_categories")
      .select("id, name")
      .ilike("name", query)
      .limit(1)
      .maybeSingle();
    if (error) {
      logger.warn("openai-campaign-agent: category lookup failed", {
        error: error.message,
        query,
      });
      return null;
    }
    return data?.id ?? null;
  };

  const exact = await tryLookup(normalized);
  if (exact) return exact;

  const prefix = await tryLookup(`${normalized}%`);
  return prefix;
}

async function createAdFromAssets({
  supabase,
  userId,
  copy,
  imageUrls,
  video,
  platforms,
  ctaUrl,
  dailyAdRate,
  startDate,
  endDate,
  categoryName,
  servicesProducts,
  shortDescription,
  objective,
  existingAdId,
}: CreateAdPayload): Promise<{
  adId: string;
  status: "draft" | "pending_approval" | "approved";
  fastLaneEligible: boolean;
  complianceCheck: AdCopyCheckResult;
}> {
  const slugBase = copy.headline ? slugify(copy.headline) : "agentic-campaign";
  const uniqueSlug = `${slugBase || "agentic-campaign"}-${
    crypto.randomUUID().slice(0, 8)
  }`;
  const previewAssets: Array<{ type: "image" | "video"; url: string }> = [];
  imageUrls.forEach((url) => previewAssets.push({ type: "image", url }));
  if (video?.url) {
    previewAssets.push({ type: "video", url: video.url });
  }

  const resolvedCategoryId = await resolveCategoryId({
    supabase,
    categoryName,
  });
  const services =
    Array.isArray(servicesProducts) && servicesProducts.length > 0
      ? servicesProducts
        .map((service) => (typeof service === "string" ? service.trim() : ""))
        .filter(Boolean)
      : null;
  const durationDays = computeDurationDays(startDate ?? null, endDate ?? null);
  const expiresAt = endDate && !Number.isNaN(new Date(endDate).getTime())
    ? new Date(endDate).toISOString()
    : null;
  const budget = typeof dailyAdRate === "number" && Number.isFinite(dailyAdRate)
    ? Number(dailyAdRate)
    : null;
  const normalizedTitleSource = (copy.adTitle && copy.adTitle.trim()) ||
    (copy.headline && copy.headline.trim()) ||
    "AI Campaign";
  const normalizedTitle =
    truncateTextAtWordBoundary(normalizedTitleSource, AD_TITLE_MAX_LENGTH) ||
    "AI Campaign";
  const normalizedDescriptionSource =
    (shortDescription && shortDescription.trim()) ||
    (copy.shortDescription && copy.shortDescription.trim()) ||
    (copy.body && copy.body.trim()) ||
    "";
  const normalizedDescription = truncateTextAtWordBoundary(
    normalizedDescriptionSource,
    AD_DESCRIPTION_MAX_LENGTH,
  ) ||
    truncateTextAtWordBoundary(
      copy.body ?? "AI generated campaign",
      AD_DESCRIPTION_MAX_LENGTH,
    );

  // Run the deterministic checks (forbidden-claim scan + platform length
  // flags) against the text that is actually about to be saved/published.
  // This is informational only — it does not block the insert — so a human
  // reviewing the ad in admin-ads can see what, if anything, was flagged.
  const complianceCheck = checkAdCopy(
    {
      headline: normalizedTitle,
      body: copy.body ?? null,
      description: normalizedDescription,
    },
    platforms,
  );
  if (!complianceCheck.passed) {
    logger.warn("openai-campaign-agent: ad copy flagged by deterministic checks", {
      claimIssues: complianceCheck.claimIssues,
      lengthIssues: complianceCheck.lengthIssues,
    });
  }

  // Trust tier: a client with a clean history of approved ads (and zero
  // rejections) whose current ad also passes the checks clean is OFFERED
  // the fast lane. Anyone else — new clients, or any ad with a flag,
  // however established the client — goes to admin with no offer at all,
  // same as before. This is a rule-based decision against real approval
  // history, not an AI opinion.
  //
  // The fast lane is only ever offered on a client's own connected ad
  // account (billingMode "connected_account"). When Adverteese is
  // publishing through its own shared platform account instead
  // ("platform_wallet" — the enterprise/elite platform-managed publishing
  // feature), one client cannot consent to skip human review on behalf of
  // every other client whose ads may be running through that same shared
  // account, so that case always goes to admin, trust tier or not.
  const trust = platforms.length > 0
    ? await getClientTrust(supabase, userId)
    : { trusted: false, approvedCount: 0, rejectedCount: 0 };
  const billingMode = platforms.length > 0
    ? (await resolvePublishingBillingMode(supabase, userId)).mode
    : "connected_account";
  const fastLaneEligible = platforms.length > 0 &&
    complianceCheck.passed &&
    trust.trusted &&
    billingMode === "connected_account";

  // Note: fastLaneEligible never auto-publishes by itself. The ad is
  // always saved as pending_approval; the eligible client is then offered
  // an explicit choice (publish now, or send to admin anyway) by whatever
  // calls this function, and nothing is published until they answer.
  const adStatus: "draft" | "pending_approval" = platforms.length === 0
    ? "draft"
    : "pending_approval";

  const adRecordPayload = {
    user_id: userId,
    title: normalizedTitle,
    description: normalizedDescription,
    cta_text: copy.cta,
    cta_url: ctaUrl ?? null,
    target_audience: copy.audience,
    image_url: imageUrls[0] ?? null,
    video_url: video?.url ?? null,
    is_ai_generated: true,
    // "approved" here only happens via the trust-tier fast lane computed
    // above. Everything else goes to pending_approval so it enters the
    // human review queue (AdminAdApproval.tsx / admin-ads update_status)
    // instead of being auto-published from here.
    status: adStatus,
    template_media_preview: previewAssets,
    publishing_platforms: platforms.length > 0 ? platforms : null,
    objective: objective ?? "awareness",
    is_featured: false,
    services,
    duration_days: durationDays,
    budget,
    expires_at: expiresAt,
    category_id: resolvedCategoryId,
    compliance_flags: {
      ...complianceCheck,
      checkedAt: new Date().toISOString(),
      trustTier: {
        fastLaneEligible,
        billingMode,
        approvedCount: trust.approvedCount,
        rejectedCount: trust.rejectedCount,
      },
      // Planning / strategy / quality-review record, for admin review.
      // Deliberately NOT part of the fast-lane decision above.
      ...(copy.pipeline ? { pipeline: copy.pipeline } : {}),
    },
  };

  // Decide whether this is a correction of an ad already created earlier
  // in this same chat (update that row in place, matching how n8n kept one
  // row per campaign_id) or a brand-new campaign (insert a fresh row).
  // Only update in place when the existing ad still belongs to this user
  // AND hasn't already reached a terminal state — an ad that's already
  // been approved or rejected is a permanent record of what admin actually
  // decided on, and must never be silently rewritten underneath that
  // decision. Any other case (no existingAdId, ad not found, wrong user,
  // or already finalized) falls back to inserting a new row, same as
  // before this change.
  let reuseExistingRow = false;
  if (existingAdId) {
    const { data: existingAd, error: existingAdError } = await supabase
      .from("ads")
      .select("id, user_id, status")
      .eq("id", existingAdId)
      .maybeSingle();
    if (
      !existingAdError &&
      existingAd &&
      existingAd.user_id === userId &&
      (existingAd.status === "draft" || existingAd.status === "pending_approval")
    ) {
      reuseExistingRow = true;
    } else if (existingAdError) {
      logger.warn(
        "openai-campaign-agent: could not verify existingAdId, creating a new ad instead",
        existingAdError,
      );
    }
  }

  const { data, error } = reuseExistingRow
    ? await supabase
      .from("ads")
      .update(adRecordPayload)
      .eq("id", existingAdId as string)
      .select()
      .single()
    : await supabase
      .from("ads")
      .insert({ ...adRecordPayload, unique_slug: uniqueSlug, views_count: 0 })
      .select()
      .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to save ad record");
  }

  const adId = data.id;

  if (reuseExistingRow) {
    // Clear out the previous attempt's gallery/video rows before writing
    // the corrected ones below, so corrections don't pile up extra,
    // outdated images/videos against the same ad.
    const { error: clearMediaError } = await supabase
      .from("ad_images")
      .delete()
      .eq("ad_id", adId);
    if (clearMediaError) {
      logger.warn(
        "openai-campaign-agent: failed to clear previous media before update",
        clearMediaError,
      );
    }
  }

  if (imageUrls.length > 0) {
    const imagePayload = imageUrls.map((url, index) => ({
      ad_id: adId,
      image_url: url,
      display_order: index + 1,
      is_primary: index === 0,
      media_type: "image" as const,
      bucket: "ad-images" as const,
      metadata: { source: "ai" },
    }));
    const { error: imageError } = await supabase.from("ad_images").insert(
      imagePayload,
    );
    if (imageError) {
      logger.warn(
        "openai-campaign-agent: failed to persist image gallery",
        imageError,
      );
    }
  }

  if (video?.url) {
    const videoMetadata: Record<string, unknown> = {
      source: video.provider ?? "ai",
    };
    if (video.provider) {
      videoMetadata.provider = video.provider;
    }
    if (typeof video.durationSeconds === "number") {
      videoMetadata.durationSeconds = video.durationSeconds;
    }
    if (video.thumbnailUrl) {
      videoMetadata.thumbnailUrl = video.thumbnailUrl;
    }
    const { error: videoError } = await supabase.from("ad_images").insert([
      {
        ad_id: adId,
        image_url: video.url,
        display_order: (imageUrls.length || 0) + 1,
        is_primary: false,
        media_type: "video" as const,
        bucket: "ad-videos" as const,
        metadata: videoMetadata,
      },
    ]);
    if (videoError) {
      logger.warn(
        "openai-campaign-agent: failed to persist video asset",
        videoError,
      );
    }
  }

  return { adId, status: adStatus, fastLaneEligible, complianceCheck };
}

/**
 * Turn a compliance-check result into a short, plain-language note the
 * client actually sees in the chat, instead of the flags only ever being
 * visible to an admin. Returns null when there's nothing to say.
 */
function describeComplianceIssuesForClient(
  check: AdCopyCheckResult,
): string | null {
  const notes: string[] = [];
  for (const issue of check.claimIssues) {
    notes.push(
      `Your ${issue.field} includes wording that looks like "${issue.label}" ("${issue.matchedText}"). Please confirm this is accurate for your business, or ask me to remove/rephrase it.`,
    );
  }
  for (const issue of check.lengthIssues) {
    notes.push(
      `Your ${issue.field} is ${issue.actualLength} characters, longer than the ${issue.limit}-character limit for the platform(s) you selected. Ask me to shorten it, or it may be cut off automatically when published.`,
    );
  }
  if (notes.length === 0) return null;
  return notes.join(" ");
}

/**
 * The plain-language offer shown to a trust-tier-eligible client: their ad
 * passed every automatic check and their account has a clean track record,
 * so they get to choose between publishing right away or sending it to
 * admin anyway. The frontend renders this as two buttons tied to
 * AgentResponse.fastLaneOffer.adId; nothing publishes until they pick one.
 */
function describeFastLaneOffer(): string {
  return "Good news — this ad passed every automatic check, and your account has a clean enough track record to publish it immediately without waiting on admin. Would you like me to publish it now, or send it to the admin team for a final human check first? Either way is fine.";
}

function formatHistory(history: ConversationMessage[]): string {
  if (!Array.isArray(history) || history.length === 0) return "";
  return history
    .slice(-HISTORY_WINDOW)
    .map((entry) =>
      `${entry.role === "assistant" ? "Assistant" : "User"}: ${entry.content}`
    )
    .join("\n");
}

function isVeoCurlSampleRequest(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes("veo-3.1") &&
    (normalized.includes("curl") ||
      normalized.includes("sample") ||
      normalized.includes("predictlongrunning") ||
      normalized.includes("preview"))
  );
}

function buildVeoCurlSampleMessage(): string {
  return `Here is a minimal cURL template for the Veo 3.1 preview (predictLongRunning). Use this exact JSON shape (omit storageUri to receive video bytes inline):\n\`\`\`bash\ncurl -X POST \\\n  -H "Authorization: Bearer $(gcloud auth print-access-token)" \\\n  -H "Content-Type: application/json" \\\n  https://LOCATION-aiplatform.googleapis.com/v1/projects/PROJECT_ID/locations/LOCATION/publishers/google/models/veo-3.1-generate-preview:predictLongRunning \\\n  -d '{\n    "instances": [\n      {\n        "prompt": "TEXT_PROMPT",\n        "image": {\n          "bytesBase64Encoded": "INPUT_IMAGE",\n          "mimeType": "MIME_TYPE"\n        }\n      }\n    ],\n    "parameters": {\n      "sampleCount": RESPONSE_COUNT,\n      "resizeMode": "RESIZE_MODE"\n    }\n  }'\n\`\`\`\nSwap in your prompt, base64 image, mimeType, response count, and resize mode. Add storageUri if you want outputs written to GCS instead of inline bytes.`;
}

/**
 * Determine whether the incoming request looks like an advertising or marketing
 * campaign brief. Previously this function scanned for short substrings (e.g.
 * "ad") which led to false positives for unrelated words like "adopt" or
 * "bad". To avoid misclassifying general questions as campaigns, we now
 * match against more specific patterns with word boundaries. Only when one of
 * these patterns appears will the agent treat the message as a campaign.
 */
function detectCampaignIntent(
  message: string,
  history: ConversationMessage[],
): boolean {
  // We consider only user‑provided text when determining campaign intent. Using
  // assistant messages in this check can lead to false positives because
  // assistants often mention keywords like "copy" or "video" in their own
  // replies. Filter out any assistant entries and join the user messages with
  // the current user message.
  const userHistory = history
    .filter((item) => item && item.role === "user")
    .map((item) => item.content)
    .join("\n");
  const combined = [userHistory, message]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();

  // Patterns to identify marketing and advertising intents. Each regular
  // expression includes a word boundary (\b) to ensure that we match whole
  // words or phrases (e.g. " ad " or "marketing") rather than arbitrary
  // substrings. We cover plurals and common variants.
  const patterns: RegExp[] = [
    /\bad(s?)\b/, // ad, ads
    /\badvert(ising|isement|s)?\b/, // advert, advertising, advertisement
    /\bcampaigns?\b/, // campaign, campaigns
    /\bmarketing\b/,
    /\bpromo(tion)?s?\b/, // promo, promotion, promotions
    /\bcta\b/, // call to action acronym
    /\bheadline\b/,
    /\btarget audience\b/,
    /\bmedia buy\b/,
    /\bfacebook ads?\b/,
    /\bgoogle ads?\b/,
    /\btiktok ads?\b/,
    /\byoutube ads?\b/,
    /\bimage prompt\b/,
    /\bvideo prompt\b/,
    /\b(generate|create|make|produce|render|design|craft|build|need|want|show)\b[^.]*\b(video|image|visual|creative|asset)s?\b/,
    /\b(video|image|visual|creative|asset)s?\b[^.]*\b(generate|create|make|produce|render|design|craft|build|need|want|show)\b/,
  ];
  return patterns.some((pattern) => pattern.test(combined));
}

type AudienceSegmentType =
  | "interest"
  | "affinity"
  | "in_market"
  | "behavior"
  | "topic";
type AudiencePlatformSuggestion = {
  platform: PublishingPlatform;
  segments: { segment: string; type: AudienceSegmentType }[];
};

type AudienceSegmentDefinition = {
  platform: PublishingPlatform;
  segment: string;
  type: AudienceSegmentType;
  keywords: string[];
};

const PLATFORM_AUDIENCE_TAXONOMY: AudienceSegmentDefinition[] = [
  {
    platform: "facebook_ads",
    segment: "Fitness & Wellness",
    type: "interest",
    keywords: [
      "fitness",
      "gym",
      "workout",
      "health",
      "wellness",
      "weight",
      "nutrition",
    ],
  },
  {
    platform: "facebook_ads",
    segment: "Small Business Owners",
    type: "behavior",
    keywords: [
      "business",
      "startup",
      "entrepreneur",
      "owner",
      "company",
      "agency",
    ],
  },
  {
    platform: "facebook_ads",
    segment: "Online Shopping",
    type: "behavior",
    keywords: ["shop", "shopping", "ecommerce", "store", "buy", "purchase"],
  },
  {
    platform: "instagram_ads",
    segment: "Beauty & Skincare",
    type: "interest",
    keywords: ["beauty", "skincare", "makeup", "cosmetic", "glow", "skincare"],
  },
  {
    platform: "instagram_ads",
    segment: "Fashion & Accessories",
    type: "interest",
    keywords: [
      "fashion",
      "apparel",
      "clothing",
      "style",
      "shoes",
      "accessories",
    ],
  },
  {
    platform: "google_ads",
    segment: "In-Market: Business Services",
    type: "in_market",
    keywords: [
      "business",
      "agency",
      "software",
      "saas",
      "service",
      "consulting",
    ],
  },
  {
    platform: "google_ads",
    segment: "In-Market: Home Services",
    type: "in_market",
    keywords: [
      "home",
      "repair",
      "renovation",
      "cleaning",
      "maintenance",
      "plumbing",
    ],
  },
  {
    platform: "google_ads",
    segment: "Affinity: Travel Buffs",
    type: "affinity",
    keywords: ["travel", "vacation", "holiday", "trip", "tour", "adventure"],
  },
  {
    platform: "tiktok_ads",
    segment: "Tech Enthusiasts",
    type: "interest",
    keywords: ["tech", "gadgets", "apps", "software", "ai", "device"],
  },
  {
    platform: "tiktok_ads",
    segment: "Foodies",
    type: "interest",
    keywords: ["food", "restaurant", "meal", "cuisine", "snack", "chef"],
  },
  {
    platform: "youtube_ads",
    segment: "Topic: Personal Finance",
    type: "topic",
    keywords: ["finance", "invest", "budget", "money", "loan", "credit"],
  },
  {
    platform: "youtube_ads",
    segment: "Topic: Education & Learning",
    type: "topic",
    keywords: ["learn", "course", "education", "training", "tutorial", "study"],
  },
  {
    platform: "youtube_ads",
    segment: "Topic: Automotive",
    type: "topic",
    keywords: ["car", "vehicle", "auto", "garage", "dealer", "repair"],
  },
];

const AUDIENCE_STOPWORDS = new Set([
  "with",
  "that",
  "this",
  "from",
  "your",
  "have",
  "about",
  "into",
  "you",
  "our",
  "and",
  "for",
  "the",
  "their",
  "they",
  "them",
  "will",
  "can",
  "need",
  "want",
  "new",
  "get",
  "make",
  "create",
  "generate",
  "copy",
  "ad",
  "ads",
]);

const tokenizeAudience = (value: string): string[] =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !AUDIENCE_STOPWORDS.has(token));

const coerceAudiencePlatforms = (
  value: unknown,
  allowedPlatforms: Set<PublishingPlatform>,
): AudiencePlatformSuggestion[] => {
  if (!Array.isArray(value)) return [];
  const results: AudiencePlatformSuggestion[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const platform = record.platform;
    if (typeof platform !== "string") continue;
    if (!allowedPlatforms.has(platform as PublishingPlatform)) continue;
    const rawSegments = Array.isArray(record.segments) ? record.segments : [];
    const segments = rawSegments
      .map((segment) => {
        if (typeof segment === "string") {
          const def = PLATFORM_AUDIENCE_TAXONOMY.find(
            (item) =>
              item.platform === platform &&
              item.segment.toLowerCase() === segment.toLowerCase(),
          );
          return def ? { segment: def.segment, type: def.type } : null;
        }
        if (segment && typeof segment === "object") {
          const segmentRecord = segment as Record<string, unknown>;
          const segmentName = typeof segmentRecord.segment === "string"
            ? segmentRecord.segment
            : null;
          const segmentType = typeof segmentRecord.type === "string"
            ? segmentRecord.type
            : null;
          const def = PLATFORM_AUDIENCE_TAXONOMY.find((item) => {
            if (item.platform !== platform) return false;
            if (
              segmentName &&
              item.segment.toLowerCase() === segmentName.toLowerCase()
            ) {
              return true;
            }
            if (segmentType && item.type === segmentType) {
              return true;
            }
            return false;
          });
          return def ? { segment: def.segment, type: def.type } : null;
        }
        return null;
      })
      .filter((
        segment,
      ): segment is { segment: string; type: AudienceSegmentType } =>
        segment !== null
      );
    if (segments.length > 0) {
      results.push({ platform: platform as PublishingPlatform, segments });
    }
  }
  return results;
};

const buildAudiencePlatformSuggestions = ({
  message,
  copy,
  platforms,
  modelSuggestions,
}: {
  message: string;
  copy: GeneratedCopy;
  platforms?: PublishingPlatform[];
  modelSuggestions?: unknown;
}): AudiencePlatformSuggestion[] => {
  const allowedPlatforms = new Set(
    (platforms && platforms.length > 0
      ? platforms
      : SUPPORTED_PUBLISHING_PLATFORMS) as PublishingPlatform[],
  );
  const coerced = coerceAudiencePlatforms(modelSuggestions, allowedPlatforms);
  if (coerced.length > 0) {
    return coerced;
  }

  const tokenSources = [
    message,
    copy.headline,
    copy.body,
    copy.cta,
    copy.audience,
    copy.category ?? "",
    ...(copy.servicesProducts ?? []),
    ...(copy.bullets ?? []),
  ];
  const tokens = new Set(
    tokenSources.flatMap((value) => tokenizeAudience(value ?? "")),
  );

  const scored = PLATFORM_AUDIENCE_TAXONOMY.filter((segment) =>
    allowedPlatforms.has(segment.platform)
  )
    .map((segment) => {
      let score = 0;
      segment.keywords.forEach((keyword) => {
        if (tokens.has(keyword.toLowerCase())) {
          score += 2;
        }
      });
      return { segment, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  const grouped = new Map<
    PublishingPlatform,
    { segment: string; type: AudienceSegmentType }[]
  >();
  for (const entry of scored) {
    const existing = grouped.get(entry.segment.platform) ?? [];
    if (existing.length >= 2) continue;
    existing.push({ segment: entry.segment.segment, type: entry.segment.type });
    grouped.set(entry.segment.platform, existing);
  }

  return Array.from(grouped.entries()).map(([platform, segments]) => ({
    platform,
    segments,
  }));
};

const formatAudienceSummary = (
  audiences: AudiencePlatformSuggestion[],
): string => {
  if (!audiences.length) return "";
  const platformLabel = (platform: PublishingPlatform): string => {
    switch (platform) {
      case "facebook_ads":
        return "Facebook";
      case "instagram_ads":
        return "Instagram";
      case "google_ads":
        return "Google Ads";
      case "tiktok_ads":
        return "TikTok";
      case "youtube_ads":
        return "YouTube";
      default:
        return platform;
    }
  };
  return audiences
    .map((group) => {
      const segments = group.segments
        .map((segment) =>
          `${segment.type.replace("_", " ")}: ${segment.segment}`
        )
        .join(", ");
      return `${platformLabel(group.platform)} (${segments})`;
    })
    .join(" | ");
};

const buildAudienceGuidance = (
  platforms?: PublishingPlatform[],
): string | null => {
  const allowed = platforms && platforms.length > 0
    ? platforms
    : SUPPORTED_PUBLISHING_PLATFORMS;
  const entries = PLATFORM_AUDIENCE_TAXONOMY.filter((segment) =>
    allowed.includes(segment.platform)
  );
  if (entries.length === 0) return null;
  const grouped = new Map<PublishingPlatform, AudienceSegmentDefinition[]>();
  entries.forEach((entry) => {
    const existing = grouped.get(entry.platform) ?? [];
    existing.push(entry);
    grouped.set(entry.platform, existing);
  });
  const lines = Array.from(grouped.entries()).map(([platform, segments]) => {
    const list = segments.map((segment) =>
      `${segment.type}: ${segment.segment}`
    ).join("; ");
    return `${platform} -> ${list}`;
  });
  return [
    "Audience guidance: pick platform-native audiences from this list if you provide audiencePlatforms.",
    ...lines,
  ].join("\n");
};

type SeedAdContext = {
  ad: {
    id: string;
    title: string;
    description: string;
    cta_text: string | null;
    target_audience: string | null;
    audience_demographics: string | null;
    objective: CampaignObjective | null;
  };
  metrics: {
    impressions: number;
    clicks: number;
    conversions: number;
    spend: number;
    reach: number;
    ctr: number | null;
    cpc: number | null;
    locations: string[];
  } | null;
};

async function loadSeedAdContext({
  supabase,
  userId,
  adId,
}: {
  supabase: SupabaseClient;
  userId: string;
  adId: string;
}): Promise<SeedAdContext | null> {
  const { data: adRow, error: adError } = await supabase
    .from("ads")
    .select(
      "id, title, description, cta_text, target_audience, audience_demographics, objective",
    )
    .eq("id", adId)
    .eq("user_id", userId)
    .maybeSingle();

  if (adError || !adRow) {
    return null;
  }

  const { data: metricRows } = await supabase
    .from("ad_platform_metrics_latest")
    .select(
      "impressions, clicks, conversions, spend, reach, ctr, cpc, additional_metrics",
    )
    .eq("ad_id", adId);

  if (!metricRows || metricRows.length === 0) {
    return { ad: adRow, metrics: null };
  }

  let impressions = 0;
  let clicks = 0;
  let conversions = 0;
  let spend = 0;
  let reach = 0;
  let ctr: number | null = null;
  let cpc: number | null = null;
  const locations = new Set<string>();

  const collectLocations = (value: unknown) => {
    if (!value) return;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) locations.add(trimmed);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(collectLocations);
      return;
    }
    if (typeof value === "object") {
      Object.values(value as Record<string, unknown>).forEach(collectLocations);
    }
  };

  metricRows.forEach((row) => {
    impressions += row.impressions ?? 0;
    clicks += row.clicks ?? 0;
    conversions += row.conversions ?? 0;
    spend += row.spend ?? 0;
    reach += row.reach ?? 0;
    if (typeof row.cpc === "number") {
      cpc = cpc === null ? row.cpc : Math.min(cpc, row.cpc);
    }
    const additional = row.additional_metrics as Record<string, unknown> | null;
    if (additional) {
      collectLocations(additional.locations);
      collectLocations(additional.region);
      collectLocations(additional.targeting);
      if (additional.raw && typeof additional.raw === "object") {
        const raw = additional.raw as Record<string, unknown>;
        collectLocations(raw.locations);
        collectLocations(raw.region);
        collectLocations(raw.targeting);
      }
    }
  });

  if (impressions > 0) {
    ctr = (clicks / impressions) * 100;
  } else {
    const ctrValues = metricRows
      .map((row) => (typeof row.ctr === "number" ? row.ctr : null))
      .filter((value): value is number => value !== null);
    if (ctrValues.length > 0) {
      ctr = ctrValues.reduce((sum, value) => sum + value, 0) / ctrValues.length;
    }
  }

  return {
    ad: adRow,
    metrics: {
      impressions,
      clicks,
      conversions,
      spend,
      reach,
      ctr,
      cpc,
      locations: Array.from(locations),
    },
  };
}

function formatSeedAdContext(seed: SeedAdContext): string {
  const lines = [
    `Title: ${seed.ad.title}`,
    `Description: ${seed.ad.description}`,
    `CTA: ${seed.ad.cta_text ?? "n/a"}`,
  ];
  if (seed.ad.target_audience) {
    lines.push(`Audience: ${seed.ad.target_audience}`);
  }
  if (seed.ad.audience_demographics) {
    lines.push(`Audience demographics: ${seed.ad.audience_demographics}`);
  }
  if (seed.ad.objective) {
    lines.push(`Objective: ${seed.ad.objective}`);
  }
  if (seed.metrics) {
    lines.push(
      `Metrics: ${seed.metrics.impressions} impressions, ${seed.metrics.clicks} clicks, ${seed.metrics.conversions} conversions, $${
        seed.metrics.spend.toFixed(
          2,
        )
      } spend`,
    );
    if (typeof seed.metrics.ctr === "number") {
      lines.push(`CTR: ${seed.metrics.ctr.toFixed(2)}%`);
    }
    if (seed.metrics.locations.length > 0) {
      lines.push(`Locations: ${seed.metrics.locations.slice(0, 6).join(", ")}`);
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Campaign pipeline (website reader -> planner -> strategist -> copy ->
// quality review). Ported from the n8n build; see _shared/campaign-pipeline.ts.
// Every stage is fail-soft: if anything here fails or runs out of time, the ad
// is created exactly as it was before these stages existed.
// ---------------------------------------------------------------------------
// Learning from the business's own past ads. Own switch, so it can be turned
// off without touching the rest of the pipeline.
const LEARNING_ENABLED =
  (Deno.env.get("LEARNING_ENABLED") ?? "true").trim().toLowerCase() !== "false";
/** Admin on/off switch for the planning steps. No row, or any error, means on. */
async function isPlanningSwitchOn(client: any): Promise<boolean> {
  try {
    const { data, error } = await client
      .from("app_feature_switches")
      .select("enabled")
      .eq("key", "planning_steps")
      .maybeSingle();
    if (error || !data) return true;
    return data.enabled !== false;
  } catch (_error) {
    return true;
  }
}

const PIPELINE_ENABLED =
  (Deno.env.get("ADVERTEESE_PIPELINE_ENABLED") ?? "true").trim().toLowerCase() !==
    "false";
// Stop starting new optional stages after this long (edge functions have a
// hard wall-clock limit and image/video generation still has to run after).
const PIPELINE_BUDGET_MS = 70_000;

/** The only way pipeline stages reach an AI model: the same Vertex call as the copy step. */
const generateStageJson: GenerateJson = async (
  req: JsonGenerationRequest,
) => {
  const response = await callVertexModel({
    model: VERTEX_GEMINI_MODEL,
    body: {
      systemInstruction: {
        role: "system",
        parts: [{ text: req.systemPrompt }],
      },
      contents: [{ role: "user", parts: [{ text: req.userText }] }],
      generationConfig: {
        temperature: req.temperature ?? 0.2,
        topP: 0.95,
        maxOutputTokens: req.maxOutputTokens ?? 1800,
        responseMimeType: "application/json",
        responseSchema: req.schema,
      },
    },
  });
  const raw = extractVertexText(response);
  return raw ? safeParseJson(raw) : null;
};

// Premium plans (and admins) get the extra pipeline steps and learning.
// Any failure counts as "not premium", so a lookup problem can only withhold
// the extras, never break ad creation.
async function isPremiumUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();
    if (profile?.role === "admin" || profile?.role === "sub_admin") return true;
    const { data } = await supabase
      .from("user_subscriptions")
      .select("subscription_plans ( tier )")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const plan = data?.subscription_plans as { tier?: string } | null | undefined;
    return isPremiumTier(plan?.tier);
  } catch (_error) {
    return false;
  }
}

async function handleAskAboutCampaign(
  req: Request,
  payload: Record<string, unknown>,
  headers: Record<string, string>,
): Promise<Response> {
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
  const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const authHeader = req.headers.get("Authorization");
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return reply({ error: "Server is not configured" }, 500);
  }
  if (!authHeader) return reply({ error: "Please sign in to ask a question." }, 401);

  // Reads go through the person's own sign-in, so they can only ever see
  // their own ads (the database enforces this).
  const supabaseUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userRes, error: userErr } = await supabaseUser.auth.getUser();
  if (userErr || !userRes?.user) {
    return reply({ error: "Please sign in to ask a question." }, 401);
  }
  const user = userRes.user;

  if (!LEARNING_ENABLED) {
    return reply({ answer: "This feature is switched off right now." });
  }

  const question = typeof payload.question === "string" ? payload.question.trim() : "";
  if (!question || question.length > QA_MAX_QUESTION_CHARS) {
    return reply(
      { error: `Please type a question (up to ${QA_MAX_QUESTION_CHARS} characters).` },
      400,
    );
  }

  // Premium feature: checked before anything is read or the model is called.
  const premium = await isPremiumUser(supabaseUser, user.id);
  if (!premium) {
    return reply({ error: "Asking Anabel about your ads is part of the Premium plan." }, 403);
  }

  const limit = await checkRateLimit(req, `ask-campaign:${user.id}`, 20, 60 * 60 * 1000);
  if (!limit.allowed) {
    return reply({ error: "You've asked a lot of questions. Please try again a little later." }, 429);
  }

  try {
    const adId = typeof payload.adId === "string" && payload.adId ? payload.adId : null;
    let datasetQuery = supabaseUser
      .from("ad_impact_dataset")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(QA_MAX_ADS);
    if (adId) datasetQuery = datasetQuery.eq("ad_id", adId);
    const { data: rows, error: rowsError } = await datasetQuery;
    if (rowsError) throw new Error(rowsError.message);

    const adIds = (rows ?? []).map((row: { ad_id: string | null }) => row.ad_id)
      .filter((id: string | null): id is string => Boolean(id));
    const titles: Record<string, string> = {};
    if (adIds.length > 0) {
      const { data: ads } = await supabaseUser.from("ads").select("id, title").in("id", adIds);
      for (const ad of ads ?? []) titles[ad.id as string] = ad.title as string;
    }
    const { data: lessonRows } = await supabaseUser
      .from("learning_lessons")
      .select("lesson")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .limit(5);

    const answer = await answerCampaignQuestion(
      {
        question,
        rows: (rows ?? []) as QaDatasetRow[],
        titles,
        lessons: (lessonRows ?? []).map((row: { lesson: string }) => row.lesson),
      },
      generateStageJson,
    );
    if (!answer) {
      return reply({ error: "I couldn't work out an answer just now. Please try again." }, 502);
    }
    return reply({ answer });
  } catch (error) {
    logger.error(
      "openai-campaign-agent: ask_about_campaign failed",
      error instanceof Error ? error.message : String(error),
    );
    return reply({ error: "I couldn't read your ad results just now. Please try again." }, 500);
  }
}

interface PreCopyStageResult {
  intel: WebsiteIntelligence | null;
  plan: CampaignPlan | null;
  strategy: StrategyRecord | null;
  groundingContext: string | null;
  stagesSkipped: string[];
  lessons: string[];
}

async function runPreCopyStages({
  planningOn,
  message,
  historyText,
  seedText,
  platforms,
  ctaUrl,
  startedAt,
  premium,
  loadPriorWebsite,
  loadLessons,
}: {
  planningOn: boolean;
  message: string;
  historyText: string;
  seedText: string | null;
  platforms: string[];
  ctaUrl: unknown;
  startedAt: number;
  premium: boolean;
  loadPriorWebsite: (url: string) => Promise<WebsiteIntelligence | null>;
  loadLessons: () => Promise<string[]>;
}): Promise<PreCopyStageResult> {
  const stagesSkipped: string[] = [];
  const empty: PreCopyStageResult = {
    intel: null,
    plan: null,
    strategy: null,
    groundingContext: null,
    stagesSkipped,
    lessons: [],
  };
  if (!planningOn) {
    stagesSkipped.push("pipeline: turned off");
    return empty;
  }
  if (!premium) {
    stagesSkipped.push("pipeline: not included in this plan");
    return empty;
  }
  const withinBudget = () => Date.now() - startedAt < PIPELINE_BUDGET_MS;

  // 1. Website reader. URL from the message first, then the campaign's own
  // destination link, then earlier chat.
  let intel: WebsiteIntelligence | null = null;
  try {
    const url = extractFirstWebsiteUrl(message) ??
      (typeof ctaUrl === "string" ? extractFirstWebsiteUrl(ctaUrl) : null) ??
      extractFirstWebsiteUrl(historyText);
    if (url) {
      const prior = await loadPriorWebsite(url);
      if (prior) {
        intel = prior;
      } else if (withinBudget()) {
        intel = await inspectWebsite(url, generateStageJson);
      } else {
        stagesSkipped.push("website: skipped (time budget)");
      }
    }
  } catch (error) {
    logger.warn(
      "openai-campaign-agent: website stage failed",
      error instanceof Error ? error.message : String(error),
    );
    stagesSkipped.push("website: error");
  }

  // Lessons from this business's own past ads. Quick read; never blocks.
  let lessons: string[] = [];
  if (LEARNING_ENABLED) {
    try {
      lessons = (await loadLessons()).slice(0, 5);
    } catch (_error) {
      lessons = [];
    }
  }
  const lessonsText = formatLessonsForPrompt(lessons);

  const input = {
    briefText: message,
    historyText,
    platforms,
    intel,
    seedText,
    lessonsText,
  };

  // 2. Planner.
  let plan: CampaignPlan | null = null;
  if (withinBudget()) {
    try {
      plan = await runPlanner(input, generateStageJson);
    } catch (_error) {
      plan = null;
    }
    if (!plan) stagesSkipped.push("planner: no result");
  } else {
    stagesSkipped.push("planner: skipped (time budget)");
  }

  // 3. Strategist.
  let strategy: StrategyRecord | null = null;
  if (withinBudget()) {
    try {
      strategy = await runStrategist({ ...input, plan }, generateStageJson);
    } catch (_error) {
      strategy = null;
    }
    if (!strategy) stagesSkipped.push("strategist: no result");
  } else {
    stagesSkipped.push("strategist: skipped (time budget)");
  }

  return {
    intel,
    plan,
    strategy,
    groundingContext: buildGroundingContext({
      intel,
      plan,
      strategy,
      lessonsText,
    }),
    stagesSkipped,
    lessons,
  };
}

/**
 * Score the finished copy and make at most one targeted fix. Returns the
 * (possibly revised) copy and the evaluation record. Never throws.
 */
async function runPostCopyReview({
  planningOn,
  copy,
  message,
  platforms,
  groundingContext,
  startedAt,
  premium,
}: {
  planningOn: boolean;
  copy: GeneratedCopy;
  message: string;
  platforms: PublishingPlatform[];
  groundingContext: string | null;
  startedAt: number;
  premium: boolean;
}): Promise<{
  copy: GeneratedCopy;
  evaluation: EvaluationRecord | null;
  skipped: string | null;
}> {
  if (!planningOn) {
    return { copy, evaluation: null, skipped: "review: turned off" };
  }
  if (!premium) {
    return { copy, evaluation: null, skipped: "review: not included in this plan" };
  }
  if (Date.now() - startedAt >= PIPELINE_BUDGET_MS + 30_000) {
    return { copy, evaluation: null, skipped: "review: skipped (time budget)" };
  }
  try {
    const result = await evaluateAndReviseCopy({
      copy: {
        adTitle: copy.adTitle,
        headline: copy.headline,
        body: copy.body,
        bullets: copy.bullets ?? [],
        cta: copy.cta,
        shortDescription: copy.shortDescription,
      },
      platforms,
      groundingText: groundingContext,
      briefText: message,
      // Same normalisation createAdFromAssets applies to what gets saved.
      buildCheckInput: (c) => ({
        headline: truncateTextAtWordBoundary(
          (c.adTitle && c.adTitle.trim()) || (c.headline && c.headline.trim()) ||
            "AI Campaign",
          AD_TITLE_MAX_LENGTH,
        ) || "AI Campaign",
        body: c.body ?? null,
        description: truncateTextAtWordBoundary(
          (c.shortDescription && c.shortDescription.trim()) ||
            (c.body && c.body.trim()) || "",
          AD_DESCRIPTION_MAX_LENGTH,
        ),
      }),
    }, generateStageJson);
    return {
      copy: {
        ...copy,
        adTitle: result.copy.adTitle ?? copy.adTitle,
        headline: result.copy.headline,
        body: result.copy.body,
        bullets: result.copy.bullets,
        cta: result.copy.cta,
        shortDescription: result.copy.shortDescription ?? copy.shortDescription,
      },
      evaluation: result.evaluation,
      skipped: null,
    };
  } catch (error) {
    logger.warn(
      "openai-campaign-agent: quality review failed",
      error instanceof Error ? error.message : String(error),
    );
    return { copy, evaluation: null, skipped: "review: error" };
  }
}

async function generateAdCopy({
  message,
  historyText,
  seedContext,
  platforms,
  groundingContext,
}: {
  message: string;
  historyText: string;
  seedContext?: SeedAdContext | null;
  platforms?: PublishingPlatform[];
  groundingContext?: string | null;
}): Promise<GeneratedCopy> {
  const jsonContract = [
    "ALWAYS return a single JSON object with these keys and descriptions:",
    "- adTitle: short ad title no longer than 35 characters",
    "- shortDescription: concise 125-character max description for the ad card",
    "- headline: short hook optimized for paid media",
    "- body: persuasive body copy (1-2 paragraphs)",
    "- cta: direct call-to-action label",
    "- audience: description of the intended audience (align with audiencePlatforms if provided)",
    "- audiencePlatforms: array of platform-specific audience segments with platform + segments (optional)",
    "- bullets: array of 3-5 benefit statements",
    "- category: single category label for the ad (e.g. Retail, SaaS, Fitness, Healthcare)",
    "- servicesProducts: array of 2-4 products or services featured",
    "- tone: short phrase summarizing the tone",
    "- metrics: object of any performance indicators (optional)",
    "- imagePrompt: single-sentence photorealistic hero image description that mentions the product or business",
    "- videoPrompt: single-sentence 8-second cinematic video description (include camera motion) that mentions the product or business",
    "- trainingNotes: insights or reminders for future training (optional).",
    "Do NOT include markdown, code fences, or commentary outside of the JSON object.",
  ].join("\n");
  const systemPrompt =
    `${NAME_DIRECTIVE} You are ${ASSISTANT_NAME}, an elite ad strategist for digital campaigns.\n${jsonContract}`;

  const promptSections: string[] = [
    "Create conversion-optimized advertising assets based on the following advertising brief. Stay within advertising, media, and creative topics only.",
    `Brief:\n${message}`,
    "Make visuals realistic and grounded—avoid cartoons or abstract art. Include concrete subjects, lighting, and setting details for both imagePrompt and videoPrompt, and ensure each mentions the product or business being promoted.",
  ];

  const audienceGuidance = buildAudienceGuidance(platforms);
  if (audienceGuidance) {
    promptSections.push(audienceGuidance);
  }

  if (seedContext) {
    promptSections.push(
      "Reference campaign to recreate. Use this as inspiration for tone, angle, and audience fit, but do not copy text verbatim:",
    );
    promptSections.push(formatSeedAdContext(seedContext));
  }

  if (historyText) {
    promptSections.push("Relevant conversation context:");
    promptSections.push(historyText);
  }

  if (groundingContext) {
    promptSections.push(groundingContext);
  }

  const response = await callVertexModel({
    model: VERTEX_GEMINI_MODEL,
    body: {
      systemInstruction: {
        role: "system",
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: promptSections.join("\n\n") }],
        },
      ],
      generationConfig: {
        temperature: 0.35,
        topP: 0.95,
        maxOutputTokens: 3600,
        responseMimeType: "application/json",
        responseSchema: AD_COPY_RESPONSE_SCHEMA,
      },
    },
  });

  const candidateMetadata = extractPrimaryCandidateMetadata(response);
  const rawText = extractVertexText(response);
  if (!rawText) {
    throw new Error("Gemini copy generation response missing text output");
  }

  const parsed = safeParseJson(rawText);
  const normalized = parsed ?? parseNoisyAdJson(rawText) ??
    parseLooseAdPayload(rawText);
  if (!normalized) {
    const fallback = buildFallbackAdPayload(rawText);
    if (fallback) {
      logger.warn("openai-campaign-agent: using fallback ad payload parsing", {
        finishReason: candidateMetadata?.finishReason ?? null,
        safetyRatings: candidateMetadata?.safetyRatings ?? null,
        parsedPayload: Boolean(parsed),
      });
      return fallback;
    }
    throw new Error(
      "Failed to parse Gemini response as JSON: malformed payload",
    );
  }

  const pickString = (...values: unknown[]): string => {
    for (const value of values) {
      if (typeof value === "string" && value.trim().length > 0) {
        return value.trim();
      }
    }
    return "";
  };
  const limitLength = (value: string, max: number): string =>
    truncateTextAtWordBoundary(value, max);
  const rawServices =
    (normalized as { servicesProducts?: unknown }).servicesProducts;
  const servicesProducts: string[] = Array.isArray(rawServices)
    ? rawServices.map((
      entry,
    ) => (typeof entry === "string" ? entry.trim() : "")).filter(Boolean)
    : typeof rawServices === "string"
    ? rawServices
      .split(/[\n,]/)
      .map((value) => value.trim())
      .filter(Boolean)
    : [];

  const deriveServicesFromCopy = (): string[] => {
    const candidates: string[] = [];
    const appendTokens = (source?: string) => {
      if (!source) return;
      source
        .split(/[,.;\n]/)
        .map((token) => token.trim())
        .filter(Boolean)
        .forEach((token) => candidates.push(token));
    };
    appendTokens(pickString(normalized.services, normalized.products));
    (Array.isArray(normalized.bullets) ? normalized.bullets : []).forEach(
      (item) => {
        if (typeof item === "string") {
          appendTokens(item);
        }
      },
    );
    appendTokens(pickString(normalized.body, normalized.description));
    return candidates.map((value) => value.replace(/^[-*]/, "").trim()).filter(
      Boolean,
    );
  };

  const enforcedServices = servicesProducts.length > 0
    ? servicesProducts
    : deriveServicesFromCopy().slice(0, 4);
  const rawAudiencePlatforms = (
    normalized as { audiencePlatforms?: unknown; audience_platforms?: unknown }
  ).audiencePlatforms ??
    (normalized as { audience_platforms?: unknown }).audience_platforms;

  const baseCopy = {
    headline: pickString(normalized.headline),
    body: pickString(normalized.body),
    cta: pickString(normalized.cta) || "Learn More",
    audience: pickString(normalized.audience),
    bullets: Array.isArray(normalized.bullets)
      ? (normalized.bullets as unknown[]).map((entry) => String(entry)).filter(
        Boolean,
      )
      : [],
    tone: pickString(normalized.tone) || undefined,
    metrics: normalized.metrics && typeof normalized.metrics === "object"
      ? (normalized.metrics as Record<string, unknown>)
      : undefined,
    imagePrompt: pickString(normalized.imagePrompt, normalized.image_prompt),
    videoPrompt: pickString(normalized.videoPrompt, normalized.video_prompt),
    trainingNotes:
      pickString(normalized.trainingNotes, normalized.training_notes) ||
      undefined,
    adTitle: limitLength(
      pickString(normalized.adTitle, normalized.title, normalized.headline),
      AD_TITLE_MAX_LENGTH,
    ) ||
      undefined,
    shortDescription: limitLength(
      pickString(
        normalized.shortDescription,
        normalized.description,
        normalized.body,
      ),
      AD_DESCRIPTION_MAX_LENGTH,
    ) || undefined,
    category: pickString((normalized as { category?: unknown }).category) ||
      undefined,
    servicesProducts: enforcedServices.length ? enforcedServices : undefined,
  };

  const audiencePlatforms = buildAudiencePlatformSuggestions({
    message,
    copy: baseCopy,
    platforms,
    modelSuggestions: rawAudiencePlatforms,
  });
  const normalizedAudience = audiencePlatforms.length > 0
    ? formatAudienceSummary(audiencePlatforms)
    : baseCopy.audience;

  return {
    ...baseCopy,
    audience: normalizedAudience || baseCopy.audience,
    audiencePlatforms: audiencePlatforms.length > 0
      ? audiencePlatforms
      : undefined,
  };
}

function ensureVisualPrompts(
  copy: GeneratedCopy,
  fallbackBrief: string,
): GeneratedCopy {
  const concept = copy.headline?.trim() ||
    copy.body?.split(/[.?!]/)[0]?.trim() ||
    fallbackBrief?.trim() ||
    "the product or service";
  const productPhrase = concept.toLowerCase().includes("product") ||
      concept.toLowerCase().includes("business")
    ? concept
    : `${concept} product or business`;

  const ensureSentence = (
    value: string | undefined,
    defaultBuilder: () => string,
  ) => {
    const trimmed = value?.trim();
    const sentence = trimmed && trimmed.length > 0 ? trimmed : defaultBuilder();
    // Ensure we don't end up with empty prompts; never allow blank strings.
    return sentence.trim().length > 0 ? sentence : defaultBuilder();
  };

  const enforceProductMention = (value: string): string => {
    const lowered = value.toLowerCase();
    if (
      lowered.includes("product") || lowered.includes("business") ||
      lowered.includes(productPhrase.toLowerCase())
    ) {
      return value;
    }
    return `${value} Featuring the ${productPhrase}.`;
  };

  return {
    ...copy,
    imagePrompt: ensureSentence(
      copy.imagePrompt,
      () =>
        `Photorealistic hero image of ${productPhrase} in a real setting, professional lighting, sharp focus.`,
    ),
    videoPrompt: enforceProductMention(
      ensureSentence(
        copy.videoPrompt,
        () =>
          `Cinematic 8-second video showcasing ${productPhrase} with gentle camera movement, natural lighting, and on-brand colors.`,
      ),
    ),
  };
}

async function generateImageAsset(
  { prompt, referenceImageUrl }: { prompt: string; referenceImageUrl?: string },
): Promise<ImageResult> {
  if (!prompt) {
    throw new Error("Image prompt was empty");
  }

  /**
   * Imagen 4.0's GA endpoint mirrors the sample cURL flow from the Vertex docs:
   * invoke the :predict method with `instances` + `parameters`. Responses
   * contain base64-encoded image bytes instead of inline data parts, so we
   * convert them into data URIs for downstream use.
   */
  const referenceImagePayload = referenceImageUrl
    ? await fetchReferenceImagePayload(referenceImageUrl)
    : undefined;

  const response = await callVertexModel({
    model: VERTEX_IMAGE_MODEL,
    method: "predict",
    body: {
      instances: [
        {
          prompt,
        },
      ],
      parameters: {
        aspectRatio: "1:1",
        sampleCount: 1,
        negativePrompt: "",
        enhancePrompt: true,
        personGeneration: "allow_all",
        safetySetting: "block_few",
        addWatermark: true,
        includeRaiReason: true,
        language: "auto",
        ...(referenceImagePayload
          ? {
            referenceImages: [
              {
                image: referenceImagePayload,
                subjectType: "SUBJECT_TYPE_DEFAULT",
                subjectDescription: "",
              },
            ],
          }
          : {}),
      },
    },
  });

  const base64Prediction = extractBase64ImagePrediction(response);
  if (base64Prediction) {
    return {
      url: base64Prediction,
      prompt,
    };
  }

  const parts = collectVertexParts(response);
  for (const part of parts) {
    const inlineUrl = extractInlineDataUri(part, "image/png");
    if (inlineUrl) {
      return {
        url: inlineUrl,
        prompt,
      };
    }

    const fileUri = extractFileUri(part);
    if (fileUri) {
      return {
        url: fileUri,
        prompt,
      };
    }
  }

  throw new Error("Vertex AI image generation response missing asset payload");
}

async function generateVideoAsset({
  prompt,
  imageUrl,
}: {
  prompt: string;
  imageUrl?: string;
}): Promise<VideoResult> {
  if (!prompt) {
    throw new Error("Video prompt was empty");
  }

  const trimmedReference = typeof imageUrl === "string" ? imageUrl.trim() : "";
  const inlineReferenceImage = trimmedReference
    ? await fetchReferenceImagePayload(trimmedReference)
    : undefined;
  let gcsReferenceImage: { gcsUri: string; mimeType: string } | undefined;
  if (
    !inlineReferenceImage && trimmedReference &&
    !trimmedReference.startsWith("data:")
  ) {
    const maybeGcsUri = trimmedReference.replace(
      "https://storage.googleapis.com/",
      "gs://",
    );
    if (maybeGcsUri.startsWith("gs://")) {
      gcsReferenceImage = {
        gcsUri: maybeGcsUri,
        mimeType: guessImageMimeType(trimmedReference, "image/png"),
      };
    }
  }
  const primaryImagePayload = inlineReferenceImage ?? gcsReferenceImage;
  const baseParameters = {
    aspectRatio: "16:9",
    durationSeconds: 8,
    resolution: "1080p",
    sampleCount: 1,
    generateAudio: true,
    personGeneration: "allow",
    negativePrompt: "",
  };

  // Shape the request to match the Vertex Veo image-to-video REST sample.
  const instances: Record<string, unknown>[] = [
    {
      prompt,
      ...(primaryImagePayload
        ? {
          image: primaryImagePayload,
        }
        : {}),
    },
  ];

  const response = await callVertexModel({
    model: VERTEX_VIDEO_MODEL,
    method: "predictLongRunning",
    body: {
      instances,
      parameters: baseParameters,
    },
  });

  const jobId =
    typeof response?.name === "string" && response.name.trim().length > 0
      ? response.name
      : undefined;
  const readyVideo = extractVertexVideoAsset(response, { prompt, jobId });
  if (readyVideo) {
    return readyVideo;
  }

  return {
    status: "processing",
    prompt,
    provider: VERTEX_VIDEO_MODEL,
    durationSeconds: 8,
    jobId,
  };
}

async function persistTrainingMemory({
  supabase,
  userId,
  copy,
  image,
  video,
}: {
  supabase: SupabaseClient;
  userId: string;
  copy: GeneratedCopy;
  image: ImageResult | null;
  video: VideoResult | null;
}) {
  const summary = `${copy.headline} → ${copy.cta}`;
  const detailParts = [
    `Body: ${copy.body}`,
    `Audience: ${copy.audience}`,
  ];

  if (copy.bullets.length > 0) {
    detailParts.push(`Benefits:\n- ${copy.bullets.join("\n- ")}`);
  }

  if (image) {
    detailParts.push(`Image prompt: ${image.prompt}`);
  }
  if (video) {
    detailParts.push(`Video prompt: ${video.prompt}`);
    if (video.url) {
      detailParts.push(`Video URL: ${video.url}`);
    }
  }
  if (copy.trainingNotes) {
    detailParts.push(`Model notes: ${copy.trainingNotes}`);
  }

  const embedding = await generateEmbedding(detailParts.join("\n\n"));
  if (!embedding) return;

  const nowIso = new Date().toISOString();
  const payloadData = {
    user_id: userId,
    topic: "campaign_asset",
    summary,
    detail: detailParts.join("\n\n"),
    source: "vertex_campaign_agent",
    tags: ["ad", "asset", "gemini"],
    importance: 7,
    embedding: vectorToSql(embedding),
    last_used_at: nowIso,
    updated_at: nowIso,
  };

  // Refresh the user's creative memory entry. Some deployments do not enforce
  // a UNIQUE constraint on (user_id, topic), so an `onConflict` upsert raises
  // the "no unique or exclusion constraint" error. Instead, fetch the existing
  // row (if any) and update it; otherwise insert a new record.
  const { data: existing, error: selectError } = await supabase
    .from("ai_user_knowledge")
    .select("id")
    .eq("user_id", userId)
    .eq("topic", "campaign_asset")
    .maybeSingle();

  if (selectError && selectError.code !== "PGRST116") {
    throw new Error(selectError.message);
  }

  if (existing?.id) {
    const { error: updateError } = await supabase
      .from("ai_user_knowledge")
      .update(payloadData)
      .eq("id", existing.id);
    if (updateError) {
      throw new Error(updateError.message);
    }
  } else {
    const insertPayload = {
      ...payloadData,
      created_at: nowIso,
    };
    const { error: insertError } = await supabase
      .from("ai_user_knowledge")
      .insert(insertPayload);
    if (insertError) {
      throw new Error(insertError.message);
    }
  }
}

// Poll the status of an existing video generation job. The Vertex AI Veo API
// returns a `video` payload only when rendering is complete. When called with
// a jobId, this helper fetches the current state of the job using the project
// service account. If a URL is returned the video is considered ready and
// returned with status 'ready'. If the job is still in progress, the
// function returns an object with status 'processing' and the original jobId
// so the client can continue polling. Any failure on the API results in an
// exception that callers must catch.
async function pollVideoStatus(
  { jobId, prompt }: { jobId: string; prompt?: string },
): Promise<VideoResult> {
  if (!jobId) {
    throw new Error("No jobId provided for video polling");
  }

  const failResult = (message?: string): VideoResult => ({
    status: "failed",
    prompt: prompt ?? "",
    provider: VERTEX_VIDEO_MODEL,
    durationSeconds: 8,
    jobId,
    errorMessage: message,
  });

  const fetchUrl =
    `https://${VERTEX_LOCATION}-aiplatform.googleapis.com/v1/projects/${VERTEX_PROJECT_ID}/locations/${VERTEX_LOCATION}/publishers/google/models/${VERTEX_VIDEO_MODEL}:fetchPredictOperation`;
  const response = await vertexAuthorizedFetch(fetchUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      operationName: jobId,
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    logger.warn("openai-campaign-agent: video polling failed", {
      jobId,
      status: response.status,
      body: bodyText.slice(0, 400),
    });
    // Try the operations endpoint as a fallback to capture richer error details.
    try {
      const operationUrl = buildVertexOperationUrl(jobId);
      const opRes = await vertexAuthorizedFetch(operationUrl, {
        method: "GET",
      });
      const opBody = await opRes.json().catch(() => null);
      if (opRes.ok && opBody) {
        const opError =
          (opBody as { error?: { message?: string; code?: number } }).error;
        if (opError) {
          return failResult(
            opError.message ??
              `operation error code ${(opError.code ?? "").toString()}`,
          );
        }
        // If the operation is done and includes response, reuse the normal parsing below.
        if ((opBody as { done?: boolean }).done) {
          const predictionAsset = extractBase64VideoPrediction(
            opBody,
            prompt ?? "",
          );
          if (predictionAsset) return predictionAsset;
          const readyVideo = extractVertexVideoAsset(opBody, {
            prompt: prompt ?? "",
            jobId,
          });
          if (readyVideo) return readyVideo;
        }
      }
    } catch (opErr) {
      logger.warn("openai-campaign-agent: video operations fallback failed", {
        jobId,
        error: opErr instanceof Error ? opErr.message : String(opErr),
      });
    }
    return failResult(
      bodyText ? bodyText.slice(0, 400) : "Polling request failed",
    );
  }

  const statusBody = await response.json();
  if (!statusBody?.done) {
    return {
      status: "processing",
      prompt: prompt ?? "",
      provider: VERTEX_VIDEO_MODEL,
      durationSeconds: 8,
      jobId,
    };
  }

  if (statusBody.error) {
    logger.warn("openai-campaign-agent: video polling returned error", {
      jobId,
      error: statusBody.error,
    });
    const errMsg = (statusBody.error as { message?: string })?.message ||
      (typeof statusBody.error === "string" ? statusBody.error : undefined);
    return failResult(errMsg);
  }

  const predictionAsset = extractBase64VideoPrediction(
    statusBody,
    prompt ?? "",
  );
  if (predictionAsset) {
    return predictionAsset;
  }

  const responsePayload = statusBody.response ?? statusBody.result ??
    statusBody;
  const payloadError = (responsePayload as { error?: { message?: string } })
    ?.error;
  if (payloadError) {
    const errMsg = typeof payloadError === "string"
      ? payloadError
      : (payloadError as { message?: string }).message ??
        "Unknown error in video response";
    logger.warn("openai-campaign-agent: video polling response error", {
      jobId,
      error: errMsg,
    });
    return failResult(errMsg);
  }

  const videosArray = (responsePayload as { videos?: unknown })?.videos;
  if (Array.isArray(videosArray)) {
    const videoFromVideos =
      extractBase64VideoPrediction(responsePayload, prompt ?? "") ||
      extractVertexVideoAsset(responsePayload, { prompt: prompt ?? "", jobId });
    if (videoFromVideos) {
      return videoFromVideos;
    }
    return failResult("Video asset missing from completed Veo response");
  }

  // Veo can return predictions under `response.predictions` or directly under `response`.
  const responsePrediction = extractBase64VideoPrediction(
    responsePayload,
    prompt ?? "",
  );
  if (responsePrediction) {
    return responsePrediction;
  }
  const nestedPredictionVideo = extractBase64VideoPrediction(
    responsePayload,
    prompt ?? "",
  );
  if (nestedPredictionVideo) {
    return nestedPredictionVideo;
  }

  const readyVideo = extractVertexVideoAsset(responsePayload, {
    prompt: prompt ?? "",
    jobId,
  });

  if (readyVideo && readyVideo.url) {
    return {
      status: "ready",
      url: readyVideo.url,
      prompt: readyVideo.prompt ?? "",
      provider: VERTEX_VIDEO_MODEL,
      durationSeconds: readyVideo.durationSeconds ?? 8,
      thumbnailUrl: readyVideo.thumbnailUrl,
      jobId: readyVideo.jobId ?? jobId,
    };
  }

  logger.warn("openai-campaign-agent: video polling missing asset payload", {
    jobId,
    responseKeys: statusBody ? Object.keys(statusBody) : [],
    payloadKeys: responsePayload && typeof responsePayload === "object"
      ? Object.keys(responsePayload)
      : [],
  });
  return failResult("Video asset not returned from Veo response");
}

type VertexGenerativePart = {
  text?: string;
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
  fileData?: {
    fileUri?: string;
    mimeType?: string;
  };
  fileUri?: string;
  uri?: string;
  videoMetadata?: {
    durationSeconds?: number;
    duration?: number;
    thumbnailUri?: string;
  };
  thumbnailUri?: string;
  posterImageUri?: string;
  [key: string]: unknown;
};

function collectVertexParts(payload: unknown): VertexGenerativePart[] {
  const parts: VertexGenerativePart[] = [];
  const seen = new Set<unknown>();

  const visit = (value: unknown) => {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    const candidate = (value as { parts?: unknown }).parts;
    if (Array.isArray(candidate)) {
      for (const part of candidate) {
        if (part && typeof part === "object") {
          parts.push(part as VertexGenerativePart);
        }
      }
    }
    for (
      const [key, child] of Object.entries(value as Record<string, unknown>)
    ) {
      if (key === "parts") continue;
      visit(child);
    }
  };

  visit(payload);
  return parts;
}

function extractBase64ImagePrediction(
  payload: unknown,
  fallbackMime = "image/png",
): string | null {
  const predictions = (payload as { predictions?: unknown })?.predictions;
  if (!Array.isArray(predictions)) return null;

  for (const entry of predictions) {
    if (!entry || typeof entry !== "object") continue;
    const candidate =
      typeof (entry as { bytesBase64Encoded?: string }).bytesBase64Encoded ===
          "string"
        ? (entry as { bytesBase64Encoded: string }).bytesBase64Encoded.trim()
        : typeof (entry as { imageBytes?: string }).imageBytes === "string"
        ? (entry as { imageBytes: string }).imageBytes.trim()
        : null;

    if (!candidate) continue;
    const mime =
      typeof (entry as { mimeType?: string }).mimeType === "string" &&
        (entry as { mimeType?: string }).mimeType?.trim()
        ? (entry as { mimeType: string }).mimeType.trim()
        : fallbackMime;

    return `data:${mime};base64,${candidate}`;
  }

  return null;
}

function extractInlineDataUri(
  part: VertexGenerativePart,
  fallbackMime = "application/octet-stream",
): string | null {
  if (
    part.inlineData && typeof part.inlineData.data === "string" &&
    part.inlineData.data.trim().length > 0
  ) {
    const mime =
      (part.inlineData.mimeType && part.inlineData.mimeType.trim()) ||
      fallbackMime;
    return `data:${mime};base64,${part.inlineData.data}`;
  }
  return null;
}

function extractFileUri(part: VertexGenerativePart): string | null {
  const direct =
    typeof part.fileUri === "string" && part.fileUri.trim().length > 0
      ? part.fileUri
      : null;
  if (direct) return direct;
  if (
    part.fileData && typeof part.fileData.fileUri === "string" &&
    part.fileData.fileUri.trim().length > 0
  ) {
    return part.fileData.fileUri;
  }
  if (typeof part.uri === "string" && part.uri.trim().length > 0) {
    return part.uri;
  }
  return null;
}

function extractThumbnailFromPart(
  part: VertexGenerativePart,
): string | undefined {
  const metadataThumb = part.videoMetadata?.thumbnailUri;
  if (metadataThumb && metadataThumb.trim().length > 0) {
    return metadataThumb;
  }
  if (
    typeof part.thumbnailUri === "string" && part.thumbnailUri.trim().length > 0
  ) {
    return part.thumbnailUri;
  }
  if (
    typeof part.posterImageUri === "string" &&
    part.posterImageUri.trim().length > 0
  ) {
    return part.posterImageUri;
  }
  return undefined;
}

function extractDurationFromPart(
  part: VertexGenerativePart,
): number | undefined {
  const candidates: Array<string | number | undefined> = [
    part.videoMetadata?.durationSeconds,
    part.videoMetadata?.duration,
    (part as { durationSeconds?: number }).durationSeconds,
    (part as { duration?: number }).duration,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return candidate;
    }
    if (typeof candidate === "string") {
      const parsed = Number(candidate);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function extractVertexVideoAsset(
  payload: unknown,
  options: { prompt: string; jobId?: string },
): VideoResult | null {
  const parts = collectVertexParts(payload);
  for (const part of parts) {
    const uri = extractFileUri(part) ?? extractInlineDataUri(part, "video/mp4");
    if (!uri) continue;
    const thumbnailUrl = extractThumbnailFromPart(part);
    const durationSeconds = extractDurationFromPart(part) ?? 8;
    return {
      status: "ready",
      url: uri,
      prompt: options.prompt,
      provider: VERTEX_VIDEO_MODEL,
      durationSeconds,
      thumbnailUrl,
      jobId: options.jobId,
    };
  }

  const predictions = (payload as { predictions?: unknown })?.predictions;
  const videos = (payload as { videos?: unknown })?.videos;
  if (Array.isArray(predictions)) {
    for (const entry of predictions) {
      if (!entry || typeof entry !== "object") continue;
      const uri = typeof (entry as { videoUri?: string }).videoUri === "string"
        ? (entry as { videoUri: string }).videoUri
        : typeof (entry as { uri?: string }).uri === "string"
        ? (entry as { uri: string }).uri
        : null;
      if (!uri) continue;
      const durationSeconds =
        typeof (entry as { videoMetadata?: { durationSeconds?: number } })
            .videoMetadata?.durationSeconds === "number"
          ? (entry as { videoMetadata: { durationSeconds: number } })
            .videoMetadata.durationSeconds
          : durationFromPrediction(entry) ?? 8;
      const thumbnailUrl =
        typeof (entry as { videoMetadata?: { thumbnailUri?: string } })
            .videoMetadata?.thumbnailUri === "string"
          ? (entry as { videoMetadata: { thumbnailUri: string } }).videoMetadata
            .thumbnailUri
          : undefined;
      return {
        status: "ready",
        url: uri,
        prompt: options.prompt,
        provider: VERTEX_VIDEO_MODEL,
        durationSeconds,
        thumbnailUrl,
        jobId: options.jobId,
      };
    }
  }

  if (Array.isArray(videos)) {
    for (const entry of videos) {
      if (!entry || typeof entry !== "object") continue;
      const uri = typeof (entry as { videoUri?: string }).videoUri === "string"
        ? (entry as { videoUri: string }).videoUri
        : typeof (entry as { uri?: string }).uri === "string"
        ? (entry as { uri: string }).uri
        : null;
      if (!uri) continue;
      const durationSeconds =
        typeof (entry as { videoMetadata?: { durationSeconds?: number } })
            .videoMetadata?.durationSeconds === "number"
          ? (entry as { videoMetadata: { durationSeconds: number } })
            .videoMetadata.durationSeconds
          : durationFromPrediction(entry) ?? 8;
      const thumbnailUrl =
        typeof (entry as { videoMetadata?: { thumbnailUri?: string } })
            .videoMetadata?.thumbnailUri === "string"
          ? (entry as { videoMetadata: { thumbnailUri: string } }).videoMetadata
            .thumbnailUri
          : undefined;
      return {
        status: "ready",
        url: uri,
        prompt: options.prompt,
        provider: VERTEX_VIDEO_MODEL,
        durationSeconds,
        thumbnailUrl,
        jobId: options.jobId,
      };
    }
  }

  const status = typeof (payload as { status?: string }).status === "string"
    ? ((payload as { status?: string }).status as string).toLowerCase()
    : null;
  if (status === "failed") {
    return {
      status: "failed",
      prompt: options.prompt,
      provider: VERTEX_VIDEO_MODEL,
      durationSeconds: 8,
      jobId: options.jobId,
    };
  }

  return null;
}

function extractVertexText(payload: unknown): string | null {
  const parts = collectVertexParts(payload);
  for (const part of parts) {
    if (typeof part.text === "string" && part.text.trim().length > 0) {
      return part.text.trim();
    }
  }

  if (payload && typeof payload === "object") {
    const summary = (payload as { output?: string }).output;
    if (typeof summary === "string" && summary.trim().length > 0) {
      return summary.trim();
    }
  }

  return null;
}

function extractPrimaryCandidateMetadata(
  payload: unknown,
): { finishReason?: string; safetyRatings?: unknown } | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = (payload as { candidates?: unknown[] }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const first = candidates[0];
  if (!first || typeof first !== "object") return null;
  const finishReason =
    typeof (first as { finishReason?: string }).finishReason === "string"
      ? (first as { finishReason: string }).finishReason
      : undefined;
  const safetyRatings = (first as { safetyRatings?: unknown }).safetyRatings;
  return {
    finishReason,
    safetyRatings,
  };
}

function durationFromPrediction(entry: unknown): number | undefined {
  if (!entry || typeof entry !== "object") return undefined;
  const durationSeconds =
    (entry as { durationSeconds?: number | string }).durationSeconds;
  if (typeof durationSeconds === "number" && Number.isFinite(durationSeconds)) {
    return durationSeconds;
  }
  if (typeof durationSeconds === "string") {
    const parsed = Number(durationSeconds);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function extractBase64VideoPrediction(
  payload: unknown,
  prompt: string,
): VideoResult | null {
  const predictions = (payload as { predictions?: unknown })?.predictions;
  const videos = (payload as { videos?: unknown })?.videos;
  const candidates = [predictions, videos].filter(Array.isArray) as Array<
    unknown[]
  >;
  if (candidates.length === 0) return null;

  for (const list of candidates) {
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const candidate =
        typeof (entry as { bytesBase64Encoded?: string }).bytesBase64Encoded ===
            "string"
          ? (entry as { bytesBase64Encoded: string }).bytesBase64Encoded.trim()
          : typeof (entry as { videoBytes?: string }).videoBytes === "string"
          ? (entry as { videoBytes: string }).videoBytes.trim()
          : null;
      if (!candidate) continue;

      const mime =
        typeof (entry as { mimeType?: string }).mimeType === "string" &&
          (entry as { mimeType?: string }).mimeType?.trim()
          ? (entry as { mimeType: string }).mimeType.trim()
          : "video/mp4";

      const durationSeconds =
        typeof (entry as { videoMetadata?: { durationSeconds?: number } })
            .videoMetadata?.durationSeconds === "number"
          ? (entry as { videoMetadata: { durationSeconds: number } })
            .videoMetadata.durationSeconds
          : 8;

      const thumbnailUrl =
        typeof (entry as { videoMetadata?: { thumbnailUri?: string } })
            .videoMetadata?.thumbnailUri === "string"
          ? (entry as { videoMetadata: { thumbnailUri: string } }).videoMetadata
            .thumbnailUri
          : undefined;

      return {
        status: "ready",
        url: `data:${mime};base64,${candidate}`,
        prompt,
        provider: VERTEX_VIDEO_MODEL,
        durationSeconds,
        thumbnailUrl,
      };
    }
  }

  return null;
}

function safeParseJson(raw: string): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const stripFence = (value: string): string => {
    if (!value.startsWith("```")) return value;
    const withoutFence = value.replace(/^```[\w-]*\s*/, "");
    return withoutFence.endsWith("```")
      ? withoutFence.slice(0, -3).trim()
      : withoutFence.trim();
  };

  const attemptParse = (value: string): Record<string, unknown> | null => {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  };

  const cleaned = stripFence(trimmed);
  const candidates: string[] = [cleaned];

  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first >= 0 && last > first) {
    candidates.push(cleaned.slice(first, last + 1));
  }

  for (const candidate of candidates) {
    const direct = attemptParse(candidate);
    if (direct) return direct;

    // Retry after removing trailing commas that sometimes appear in model output.
    const withoutTrailingCommas = candidate.replace(/,\s*([}\]])/g, "$1");
    const parsedNoTrailing = attemptParse(withoutTrailingCommas);
    if (parsedNoTrailing) return parsedNoTrailing;

    // As a last resort, normalize single quotes to double quotes for JSON-like payloads.
    const singleToDouble = withoutTrailingCommas.replace(/'/g, '"');
    const parsedLoose = attemptParse(singleToDouble);
    if (parsedLoose) return parsedLoose;
  }

  return null;
}

function parseLooseAdPayload(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== "string") return null;
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const result: Record<string, unknown> = {};
  const keyMap: Record<string, string> = {
    headline: "headline",
    title: "headline",
    body: "body",
    copy: "body",
    cta: "cta",
    "call to action": "cta",
    audience: "audience",
    "image prompt": "imagePrompt",
    imageprompt: "imagePrompt",
    "video prompt": "videoPrompt",
    videoprompt: "videoPrompt",
    tone: "tone",
    metrics: "metrics",
    "training notes": "trainingNotes",
  };

  const bullets: string[] = [];
  for (const line of lines) {
    const bulletMatch = /^[-*]\s*(.+)$/i.exec(line);
    if (bulletMatch) {
      bullets.push(bulletMatch[1].trim());
      continue;
    }

    const kvMatch = /^([\w\s]+)[:-]\s*(.+)$/i.exec(line);
    if (!kvMatch) continue;
    const key = kvMatch[1].toLowerCase().trim();
    const value = kvMatch[2].trim();
    const normalizedKey = keyMap[key];
    if (!normalizedKey) continue;
    result[normalizedKey] = value;
  }

  if (bullets.length > 0) {
    result.bullets = bullets;
  }

  const hasCoreFields = result.headline || result.body || result.imagePrompt ||
    result.videoPrompt;
  return hasCoreFields ? result : null;
}

function parseNoisyAdJson(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== "string") return null;
  const stripFences = (value: string) => value.replace(/```[\s\S]*?```/g, "\n");
  const cleaned = stripFences(raw);

  const extractField = (label: string): string => {
    const jsonLike = new RegExp(`["']?${label}["']?\\s*:\\s*["']([^"']+)`, "i");
    const headingLike = new RegExp(`${label}\\s*[\\r\\n]+([^\\r\\n]+)`, "i");
    const jsonMatch = cleaned.match(jsonLike);
    if (jsonMatch?.[1]) return jsonMatch[1].trim();
    const headingMatch = cleaned.match(headingLike);
    if (headingMatch?.[1]) return headingMatch[1].trim();
    return "";
  };

  const headline = extractField("headline");
  const body = extractField("body");
  const cta = extractField("cta") || extractField("call to action");
  const audience = extractField("audience");
  const imagePrompt = extractField("imagePrompt") ||
    extractField("image prompt");
  const videoPrompt = extractField("videoPrompt") ||
    extractField("video prompt");
  const tone = extractField("tone");
  const trainingNotes = extractField("trainingNotes") ||
    extractField("training notes");

  const bulletsMatch = cleaned.match(/["']?bullets["']?\s*:\s*\[([^\]]*)\]/i);
  const bullets = bulletsMatch?.[1]
    ? bulletsMatch[1]
      .split(",")
      .map((entry) => entry.replace(/["']/g, "").trim())
      .filter(Boolean)
    : [];

  const hasCore = headline || body || imagePrompt || videoPrompt;
  if (!hasCore) return null;

  const result: Record<string, unknown> = {
    headline,
    body,
    cta,
    audience,
    imagePrompt,
    videoPrompt,
    tone,
    trainingNotes,
  };
  if (bullets.length) result.bullets = bullets;

  return result;
}

function truncateTextAtWordBoundary(
  value: string | null | undefined,
  maxLength: number,
): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  const clipped = trimmed.slice(0, maxLength);
  for (let i = clipped.length - 1; i >= 0; i -= 1) {
    if (WORD_BOUNDARY_REGEX.test(clipped[i] ?? "")) {
      const candidate = clipped.slice(0, i).trimEnd();
      if (candidate.length > 0) {
        return candidate;
      }
    }
  }
  return clipped.trimEnd();
}

function buildFallbackAdPayload(raw: string): GeneratedCopy | null {
  const text = typeof raw === "string"
    ? raw.replace(/```[\s\S]*?```/g, " ").replace(/\bAd Copy\b[:\s]*/gi, "")
      .trim()
    : "";
  if (!text) return null;

  const sentences = text
    .split(/[\n.]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  const headline = sentences[0]?.slice(0, 120) || "Campaign concept";
  const body = text;
  const basePrompt = headline.length > 0 ? headline : "the campaign concept";

  return {
    headline,
    body,
    cta: "Learn More",
    audience: "Target customers",
    bullets: [],
    tone: undefined,
    metrics: undefined,
    imagePrompt: `Photorealistic hero image illustrating: ${basePrompt}`,
    videoPrompt:
      `Cinematic 8-second shot illustrating: ${basePrompt} with subtle camera motion`,
    trainingNotes: "Fallback constructed from unstructured Gemini output",
  };
}

async function persistDataUriToSupabase({
  supabase,
  dataUri,
  filenameHint,
  bucket,
}: {
  supabase: SupabaseClient;
  dataUri: string;
  filenameHint: string;
  bucket?: string;
}): Promise<string | null> {
  if (!dataUri.startsWith("data:")) return dataUri;
  const match = /^data:([^;]+);base64,(.*)$/i.exec(dataUri);
  if (!match) return dataUri;
  const mimeType = match[1] || "application/octet-stream";
  const base64 = match[2];

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return await uploadBytesToSupabase({
    supabase,
    bytes,
    mimeType,
    filenameHint,
    bucket,
    original: dataUri,
  });
}

async function persistUrlToSupabase({
  supabase,
  url,
  filenameHint,
  bucket,
}: {
  supabase: SupabaseClient;
  url: string;
  filenameHint: string;
  bucket?: string;
}): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:")) {
    return persistDataUriToSupabase({
      supabase,
      dataUri: url,
      filenameHint,
      bucket,
    });
  }

  // Already in Supabase public storage
  if (/supabase\.co\/storage\/v1\/object\/public\//i.test(url)) {
    return url;
  }

  try {
    const response = await fetch(url);
    if (!response.ok) {
      logger.warn(
        "openai-campaign-agent: failed to fetch asset for Supabase upload",
        {
          url,
          status: response.status,
          statusText: response.statusText,
        },
      );
      return url;
    }
    const contentType = response.headers.get("content-type") ??
      "application/octet-stream";
    const arrayBuffer = await response.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    return uploadBytesToSupabase({
      supabase,
      bytes,
      mimeType: contentType.split(";")[0] || "application/octet-stream",
      filenameHint,
      bucket,
      original: url,
    });
  } catch (error) {
    logger.warn(
      "openai-campaign-agent: error copying asset to Supabase Storage",
      {
        url,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    return url;
  }
}

async function uploadBytesToSupabase({
  supabase,
  bytes,
  mimeType,
  filenameHint,
  bucket,
  original,
}: {
  supabase: SupabaseClient;
  bytes: Uint8Array;
  mimeType: string;
  filenameHint: string;
  bucket?: string;
  original: string;
}): Promise<string | null> {
  const ext = (mimeType.split("/")[1] || "bin").split("+")[0];
  const objectName =
    `agent-assets/${Date.now()}-${filenameHint}-${crypto.randomUUID()}.${ext}`;
  const targetBucket = bucket ??
    (mimeType.startsWith("video/") ? "ad-videos" : "ad-images");

  const { error: uploadError } = await supabase.storage
    .from(targetBucket)
    .upload(objectName, bytes.buffer, {
      contentType: mimeType,
      cacheControl: "3600",
      upsert: false,
    });
  if (uploadError) {
    logger.warn(
      "openai-campaign-agent: failed to upload asset to Supabase Storage",
      {
        bucket: targetBucket,
        error: uploadError,
      },
    );
    return original;
  }

  const { data } = supabase.storage.from(targetBucket).getPublicUrl(objectName);
  return data?.publicUrl ?? original;
}
interface VertexModelRequestOptions {
  model: string;
  body: Record<string, unknown>;
  method?: string;
}

async function callVertexModel<TResponse = Record<string, unknown>>({
  model,
  body,
  method = "generateContent",
}: VertexModelRequestOptions): Promise<TResponse> {
  if (!vertexCredentials) {
    throw new Error("Vertex AI credentials are not configured.");
  }
  if (!VERTEX_PROJECT_ID) {
    throw new Error("VERTEX_PROJECT_ID is not set.");
  }
  const baseUrl =
    `https://${VERTEX_LOCATION}-aiplatform.googleapis.com/v1/projects/${VERTEX_PROJECT_ID}/locations/${VERTEX_LOCATION}/publishers/google/models`;
  const response = await vertexAuthorizedFetch(
    `${baseUrl}/${model}:${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Vertex AI request failed (${response.status}) for ${model}:${method} → ${
        errorText.slice(0, 400)
      }`,
    );
  }

  return (await response.json()) as TResponse;
}

async function vertexAuthorizedFetch(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  if (!vertexCredentials) {
    throw new Error("Vertex AI credentials are not configured.");
  }
  const token = await getVertexAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

function buildVertexOperationUrl(jobId: string): string {
  if (jobId.startsWith("projects/")) {
    return `https://${VERTEX_LOCATION}-aiplatform.googleapis.com/v1/${jobId}`;
  }
  return `https://${VERTEX_LOCATION}-aiplatform.googleapis.com/v1/projects/${VERTEX_PROJECT_ID}/locations/${VERTEX_LOCATION}/operations/${jobId}`;
}

async function getVertexAccessToken(): Promise<string> {
  if (cachedVertexToken && cachedVertexToken.expiresAt > Date.now()) {
    return cachedVertexToken.token;
  }
  if (!vertexCredentials) {
    throw new Error("Vertex AI credentials are not configured.");
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = base64UrlEncodeFromString(
    JSON.stringify({ alg: "RS256", typ: "JWT" }),
  );
  const payload = base64UrlEncodeFromString(
    JSON.stringify({
      iss: vertexCredentials.client_email,
      sub: vertexCredentials.client_email,
      aud: GOOGLE_OAUTH_AUD,
      scope: VERTEX_SCOPE,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const unsignedJwt = `${header}.${payload}`;

  const keyData = pemToArrayBuffer(vertexCredentials.private_key);
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    keyData,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signatureBuffer = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    TEXT_ENCODER.encode(unsignedJwt),
  );
  const jwt = `${unsignedJwt}.${base64UrlEncodeFromBuffer(signatureBuffer)}`;

  const tokenResponse = await fetch(GOOGLE_OAUTH_AUD, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text();
    throw new Error(
      `Failed to obtain Vertex AI token (${tokenResponse.status}): ${errorText}`,
    );
  }

  const tokenBody = await tokenResponse.json();
  const accessToken = tokenBody.access_token;
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    throw new Error("Vertex AI token response missing access_token");
  }
  const expiresIn = typeof tokenBody.expires_in === "number"
    ? tokenBody.expires_in
    : 3600;
  cachedVertexToken = {
    token: accessToken,
    expiresAt: Date.now() + Math.max(1000, (expiresIn - 30) * 1000),
  };
  return accessToken;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64UrlEncodeFromString(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/g,
    "",
  );
}

function base64UrlEncodeFromBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/g,
    "",
  );
}

function buildAssistantMessage({
  copy,
  image,
  video,
}: {
  copy: GeneratedCopy | null;
  image: ImageResult | null;
  video: VideoResult | null;
}): string {
  if (!copy) {
    return "I wasn't able to generate a complete campaign just yet. Please try again in a moment.";
  }

  const lines = [
    `**${copy.headline}**`,
    "",
    copy.body,
    "",
    `**Call to Action:** ${copy.cta}`,
    `**Audience Focus:** ${copy.audience}`,
  ];

  if (copy.bullets.length > 0) {
    lines.push("", "**Key Value Props**");
    for (const bullet of copy.bullets) {
      lines.push(`- ${bullet}`);
    }
  }

  if (copy.metrics && Object.keys(copy.metrics).length > 0) {
    lines.push("", "**Performance Signals**");
    for (const [key, value] of Object.entries(copy.metrics)) {
      lines.push(
        `- ${key}: ${
          typeof value === "number" ? value.toFixed(2) : String(value)
        }`,
      );
    }
  }

  if (image) {
    lines.push("", `**Hero Image Prompt:** ${image.prompt}`);
  }

  if (video) {
    const statusMessage = video.status === "ready"
      ? "Video render ready to preview."
      : video.status === "processing"
      ? "Video render is in progress."
      : "Video render failed.";
    lines.push("", `**Video Status:** ${statusMessage}`);
  }

  lines.push(
    "",
    "Let me know if you want alternative angles or platform‑specific variations.",
  );
  return lines.join("\n");
}

function buildFollowUpSuggestions(copy: GeneratedCopy | null): string[] {
  if (!copy) {
    return [
      "Try again with more campaign context",
      "Switch the tone or audience focus",
    ];
  }
  return [
    "Generate variations for another platform",
    "Expand this into an email nurture sequence",
    "Suggest A/B test ideas for this concept",
    "Recommend budget splits for paid channels",
  ];
}

async function generateEmbedding(text: string): Promise<number[] | null> {
  const content = text?.trim();
  if (!content) return null;
  if (!vertexCredentials || !VERTEX_PROJECT_ID) return null;

  const truncated = content.length > 6000 ? content.slice(0, 6000) : content;
  const modelsToTry = [VERTEX_EMBEDDING_MODEL];
  const fallbackModel = "textembedding-gecko@003";
  if (!modelsToTry.includes(fallbackModel)) {
    modelsToTry.push(fallbackModel);
  }

  const maxAttempts = 3;
  for (const model of modelsToTry) {
    const isGeminiEmbedding = model.startsWith("gemini-");
    const endpoint = "predict";
    const url =
      `https://${VERTEX_LOCATION}-aiplatform.googleapis.com/v1/projects/${VERTEX_PROJECT_ID}/locations/${VERTEX_LOCATION}/publishers/google/models/${model}:${endpoint}`;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const body = {
          instances: [
            isGeminiEmbedding ? { content: truncated } : {
              content: truncated,
            },
          ],
          parameters: isGeminiEmbedding ? undefined : {
            task_type: "SEMANTIC_SIMILARITY",
          },
        };
        const response = await vertexAuthorizedFetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });

        if (response.ok) {
          const payload = await response.json();
          // Vertex embeddings can return their vector under a variety of keys
          // depending on the model version. Try the most common options in order.
          const prediction = (payload?.predictions?.[0] ?? {}) as Record<
            string,
            unknown
          >;
          const candidates: unknown[] = [];
          const pushIfArray = (value: unknown) => {
            if (Array.isArray(value)) candidates.push(value);
          };
          pushIfArray(prediction.values);
          pushIfArray(prediction.embedding);
          pushIfArray(prediction.embeddingValues);
          if (Array.isArray(prediction.embeddings)) {
            // Some models nest the vector inside an `embeddings` array of objects
            // with a `values` field.
            for (const entry of prediction.embeddings as unknown[]) {
              if (!entry || typeof entry !== "object") continue;
              const values = (entry as Record<string, unknown>).values;
              if (Array.isArray(values)) {
                candidates.push(values);
              }
            }
          }
          if (Array.isArray(payload?.embedding?.values)) {
            candidates.push(payload.embedding.values);
          }
          if (Array.isArray(payload?.data?.[0]?.embedding?.values)) {
            candidates.push(payload.data[0].embedding.values);
          }
          for (const candidate of candidates) {
            if (Array.isArray(candidate)) {
              return (candidate as unknown[])
                .map((
                  value,
                ) => (typeof value === "number" ? value : Number(value)))
                .filter((value) => Number.isFinite(value)) as number[];
            }
          }
          // If no vector was found, silently return null. This prevents downstream
          // failures in creative memory updates without surfacing an error to
          // end-users. The warning is suppressed because repeated logs are noisy.
          return null;
        }

        const errorText = await response.text();
        logger.warn("openai-campaign-agent: embedding request failed", {
          model,
          attempt,
          status: response.status,
          error: errorText.slice(0, 200),
        });

        if (response.status >= 500) {
          await delay(400 * (attempt + 1));
          continue;
        }

        // On client errors, try the next model.
        break;
      } catch (error) {
        logger.warn("openai-campaign-agent: embedding request error", {
          model,
          attempt,
          error: error instanceof Error ? error.message : String(error),
        });
        await delay(300 * (attempt + 1));
      }
    }
  }

  return null;
}

function vectorToSql(values: number[]): string {
  return `[${
    values
      .map((value) => (Number.isFinite(value) ? Number(value).toFixed(6) : "0"))
      .join(",")
  }]`;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
