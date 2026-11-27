/**
 * How it works: Supabase edge function that orchestrates AI-powered ad generation and
 * template fallbacks. How to run: deploy as a Supabase function or invoke locally with the
 * Supabase CLI. Assumptions: environment variables for OpenAI and Gemini exist when AI copy
 * or imagery is required; template metadata is sourced from the shared catalog. Limits: this
 * handler focuses on copy, template metadata, and optional image generation; it does not yet
 * stream large media files directly.
 */

import { Image } from "https://deno.land/x/imagescript@1.2.15/mod.ts";
import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  applyTemplate,
  getTemplate,
  type TemplateEntry,
} from "../../../utils/templateCatalogData.ts";

/** ===================== Platform text limits ===================== */
const PLATFORM_LIMITS: Record<
  string,
  { title: number; description: number; cta: number }
> = {
  google_ads: { title: 30, description: 90, cta: 20 },
  facebook_ads: { title: 40, description: 125, cta: 20 },
  instagram_ads: { title: 30, description: 125, cta: 20 },
  tiktok_ads: { title: 35, description: 80, cta: 20 },
  youtube_ads: { title: 100, description: 5000, cta: 20 },
  general: { title: 100, description: 300, cta: 20 },
};

/** ===================== Key extraction helpers ===================== */
const BUSINESS_KEYS = [
  "name",
  "businessName",
  "brand",
  "company",
  "companyName",
  "title",
  "headline",
];
const GOAL_KEYS = [
  "primaryGoal",
  "goal",
  "objective",
  "description",
  "summary",
  "focus",
  "outcome",
];
const TARGET_KEYS = ["audience", "target", "demographic", "customers"];
const BRAND_KEYS = ["brand_name", "brand", "name", "business", "company"];
const OFFER_KEYS = [
  "offer",
  "promotion",
  "value",
  "proposition",
  "deal",
  "benefit",
];
const CTA_KEYS = ["cta", "callToAction", "call_to_action", "cta_text"];
const OBJECTIVE_KEYS = ["objective", "goal", "campaignObjective"];
const PLACEMENT_KEYS = ["placement", "inventory", "position"];
const FORMAT_KEYS = ["format", "creativeFormat", "adFormat"];

/** ===================== Text utilities ===================== */
function enforceLimits(
  platform: string,
  content: { title: string; description: string; cta: string },
) {
  const limits = PLATFORM_LIMITS[platform] || PLATFORM_LIMITS.general;
  const truncate = (
    text: string,
    max: number,
  ) => (text.length > max ? text.slice(0, max) : text);
  return {
    title: truncate(content.title, limits.title),
    description: truncate(content.description, limits.description),
    cta: truncate(content.cta, limits.cta),
  };
}

function extractString(value: unknown, fallback = "", keys?: string[]): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || fallback;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const candidate = extractString(item, "", keys);
      if (candidate) return candidate;
    }
    return fallback;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (keys && keys.length > 0) {
      for (const key of keys) {
        if (key in record) {
          const candidate = extractString(record[key], "", keys);
          if (candidate) return candidate;
        }
      }
    } else {
      for (const key of Object.keys(record)) {
        const candidate = extractString(record[key]);
        if (candidate) return candidate;
      }
    }
  }
  return fallback;
}

/** ===================== Inference helpers ===================== */
function inferObjectiveFromGoals(goal: string): string | undefined {
  const normalized = goal.toLowerCase();
  if (/(sale|revenue|purchase|conversion|shop|buy)/.test(normalized)) {
    return "sales";
  }
  if (/(lead|signup|sign-up|enquiry|quote|subscribe)/.test(normalized)) {
    return "lead_generation";
  }
  if (/(traffic|visit|click|website)/.test(normalized)) return "traffic";
  if (/(awareness|reach|exposure|brand)/.test(normalized)) return "awareness";
  return undefined;
}
function inferPlacementFromPlatform(platform: string): string | undefined {
  switch (platform) {
    case "facebook_ads":
    case "instagram_ads":
    case "tiktok_ads":
      return "feed";
    case "google_ads":
      return "search";
    case "youtube_ads":
      return "video";
    default:
      return undefined;
  }
}
function inferFormatFromPlatform(platform: string): string | undefined {
  switch (platform) {
    case "google_ads":
      return "text";
    case "youtube_ads":
      return "video";
    default:
      return "image";
  }
}
function inferCtaFromGoals(goal: string): string {
  const normalized = goal.toLowerCase();
  if (/(sale|purchase|shop|buy)/.test(normalized)) return "Shop Now";
  if (/(lead|quote|consult|demo)/.test(normalized)) return "Get a Quote";
  if (/(sign|subscribe|join)/.test(normalized)) return "Sign Up Today";
  if (/(book|appointment|reserve)/.test(normalized)) return "Book Now";
  if (/(download|guide|report)/.test(normalized)) return "Download Now";
  return "Learn More";
}

/** ===================== Request types ===================== */
interface EnhancedGenerationRequest {
  businessInfo: unknown;
  targetAudience: unknown;
  campaignGoals: unknown;
  impactLevel?: string;
  generateImage?: boolean;
  adVariants?: number;
  platform?: string;
  brandKit?: {
    palette?: string[];
    styleAdjectives?: string[];
  };
  objective?: unknown;
  placement?: unknown;
  format?: unknown;
  brand_name?: unknown;
  offer?: unknown;
  cta?: unknown;
}

interface OpenAIChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  model?: string;
}

/** ===================== Entry point ===================== */
export async function handleEnhancedAIGeneration(
  req: Request,
): Promise<Response> {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  let body: EnhancedGenerationRequest | undefined;
  try {
    body = await req.json();
  } catch (parseError) {
    logger.error("Failed to parse enhanced AI generation payload", parseError);
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!body) {
    return new Response(JSON.stringify({ error: "Missing request body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let businessInfoText = "";
  let targetAudienceText = "";
  let campaignGoalsText = "";
  let impactLevelUiValue = "medium";
  let impactLevelNormalizedValue = "moderate";
  let platformValue = "general";

  try {
    const {
      businessInfo,
      targetAudience,
      campaignGoals,
      impactLevel = "medium",
      generateImage = false,
      adVariants = 1,
      platform = "general",
      brandKit,
      objective,
      placement,
      format,
      brand_name,
      offer,
      cta,
    } = body;

    businessInfoText = extractString(businessInfo, "", BUSINESS_KEYS) ||
      extractString(businessInfo);
    targetAudienceText = extractString(targetAudience, "", TARGET_KEYS) ||
      extractString(targetAudience);
    campaignGoalsText = extractString(campaignGoals, "", GOAL_KEYS) ||
      extractString(campaignGoals);

    if (!businessInfoText || !targetAudienceText || !campaignGoalsText) {
      return new Response(
        JSON.stringify({
          error:
            "Missing required fields: businessInfo, targetAudience, and campaignGoals are required",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const impactLevelKey = typeof impactLevel === "string"
      ? impactLevel.toLowerCase()
      : "medium";
    const impactLevelMapping = {
      low: { ui: "low", normalized: "low" },
      medium: { ui: "medium", normalized: "moderate" },
      high: { ui: "high", normalized: "high" },
      ultra: { ui: "ultra", normalized: "maximum" },
    } as const;

    const resolvedImpactLevel =
      impactLevelMapping[impactLevelKey as keyof typeof impactLevelMapping] ??
        impactLevelMapping.medium;

    impactLevelUiValue = resolvedImpactLevel.ui;
    impactLevelNormalizedValue = resolvedImpactLevel.normalized;
    platformValue = platform;

    const fallbackBrandName = businessInfoText || "Your Brand";
    const fallbackOffer = campaignGoalsText ||
      `Exclusive offer from ${fallbackBrandName}`;
    const fallbackCta = inferCtaFromGoals(campaignGoalsText);

    const resolvedBrandName =
      extractString(brand_name, fallbackBrandName, BRAND_KEYS) ||
      fallbackBrandName;
    const resolvedOffer = extractString(offer, fallbackOffer, OFFER_KEYS) ||
      fallbackOffer;
    const resolvedCta = extractString(cta, fallbackCta, CTA_KEYS) ||
      fallbackCta;

    const objectiveHint = extractString(objective, "", OBJECTIVE_KEYS) ||
      (campaignGoalsText
        ? inferObjectiveFromGoals(campaignGoalsText)
        : undefined);
    const placementHint = extractString(placement, "", PLACEMENT_KEYS) ||
      inferPlacementFromPlatform(platformValue);
    const formatHint = extractString(format, "", FORMAT_KEYS) ||
      inferFormatFromPlatform(platformValue);

    const textLimits = PLATFORM_LIMITS[platformValue] ||
      PLATFORM_LIMITS.general;

    /** ===================== Content generation ===================== */
    let parsedResult: Record<string, unknown> | undefined;
    let templateUsed = false;
    let generationModel = "fallback";

    let templateMetadata:
      | Pick<
        TemplateEntry,
        | "mediaType"
        | "videoUrl"
        | "thumbnailUrl"
        | "durationSeconds"
        | "aspectRatio"
        | "storageObjectPath"
      >
      | null = null;

    if (objectiveHint && placementHint && formatHint) {
      const template = getTemplate({
        platform: platformValue,
        objective: objectiveHint,
        placement: placementHint,
        format: formatHint,
      });
      if (template) {
        const filled = applyTemplate(template, {
          brand_name: resolvedBrandName,
          offer: resolvedOffer,
          cta: resolvedCta,
        });
        if (filled.mediaType === "video" && !filled.videoUrl) {
          throw new Error(
            "Video template is missing required videoUrl asset in template catalog",
          );
        }
        parsedResult = { ...filled };
        templateUsed = true;
        generationModel = "template_catalog";
        templateMetadata = {
          mediaType: filled.mediaType,
          videoUrl: filled.videoUrl,
          thumbnailUrl: filled.thumbnailUrl,
          durationSeconds: filled.durationSeconds,
          aspectRatio: filled.aspectRatio,
          storageObjectPath: filled.storageObjectPath,
        };
      }
    }

    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");

    if (!templateUsed) {
      if (!OPENAI_API_KEY) {
        throw new Error("OpenAI API key not configured");
      }

      const systemPrompt =
        `You are an expert advertising copywriter and marketing strategist. Create compelling, conversion-focused advertisements that drive action.

Platform-specific guidelines:
- UK: Professional, understated, trust-building language
- Nigeria: Community-focused, value-driven, aspirational messaging
- General: Universal appeal with clear value propositions

Impact levels (UI labels → internal tone):
- Low: Informative, educational approach
- Medium (moderate intensity): Balanced persuasion with social proof
- High: Urgent, action-oriented with strong CTAs
- Ultra (maximum intensity): Highly persuasive with scarcity and exclusivity

Always include:
1. Attention-grabbing headline
2. Clear value proposition
3. Emotional trigger
4. Strong call-to-action
5. Trust indicators when appropriate

Return ONLY a JSON object with this exact structure:
{
  "title": "Compelling headline",
  "description": "Persuasive body text",
  "cta": "Action-oriented CTA",
  "performance_prediction": {
    "click_rate": "estimated_percentage",
    "engagement_score": "1-10_rating",
    "target_match": "1-10_rating"
  },
  "optimization_tips": ["tip1", "tip2", "tip3"]
}`;

      const variantsCount = typeof adVariants === "number"
        ? adVariants
        : Number(adVariants) || 1;

      const userPrompt =
        `Create a ${impactLevelUiValue} impact advertisement for:

Business: ${businessInfoText}
Target Audience: ${targetAudienceText}
Campaign Goals: ${campaignGoalsText}
Platform: ${platformValue}

Generate ${variantsCount} variant${
          variantsCount > 1 ? "s" : ""
        } optimized for maximum conversion.`;

      // Try GPT-4o then 4o-mini
      const models = ["gpt-4o", "gpt-4o-mini"];
      let response;
      let generatedContent: OpenAIChatCompletionResponse | undefined;

      for (const model of models) {
        try {
          logger.info(`Attempting generation with ${model}`);
          response = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${OPENAI_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt },
              ],
              temperature: 0.8,
              max_tokens: 1000,
            }),
          });

          if (response.ok) {
            generatedContent = await response.json();
            break;
          }
        } catch (error) {
          logger.info(
            `Failed with ${model}, trying next model:`,
            (error as Error)?.message,
          );
          continue;
        }
      }

      if (!generatedContent?.choices?.[0]?.message?.content) {
        throw new Error("Failed to generate content with available models");
      }

      try {
        parsedResult = JSON.parse(generatedContent.choices[0].message.content);
      } catch {
        parsedResult = generateEnhancedFallback(
          businessInfoText,
          targetAudienceText,
          campaignGoalsText,
          impactLevelNormalizedValue,
          impactLevelUiValue,
          platformValue,
        );
      }

      generationModel = generatedContent.model || "fallback";
    }

    if (!parsedResult) {
      parsedResult = generateEnhancedFallback(
        businessInfoText,
        targetAudienceText,
        campaignGoalsText,
        impactLevelNormalizedValue,
        impactLevelUiValue,
        platformValue,
      );
    }

    /** ===================== Image generation (Gemini + fallback) ===================== */
    type GeneratedImageVariant = {
      url: string;
      targetRatio: string;
      requestedSize: string;
      fallback?: boolean;
    };

    const images: Record<string, GeneratedImageVariant> = {};
    let imageGenerationFailed = false;

    if (generateImage) {
      const geminiConfigured = Boolean(GEMINI_API_KEY);
      const openAIConfigured = Boolean(OPENAI_API_KEY); // currently unused for images, but kept

      if (!geminiConfigured && !openAIConfigured) {
        logger.warn(
          "No image generation API keys configured; using gradient fallbacks for generated images",
        );
      }

      const variants = [
        { key: "1:1", targetRatio: "1:1", requestedSize: "1024x1024" },
        { key: "4:5", targetRatio: "4:5", requestedSize: "1024x1792" },
        { key: "9:16", targetRatio: "9:16", requestedSize: "1024x1792" },
        { key: "16:9", targetRatio: "16:9", requestedSize: "1792x1024" },
      ];

      const paletteList =
        Array.isArray(brandKit?.palette) && brandKit.palette.length > 0
          ? brandKit.palette
          : undefined;

      let successfulImages = 0;
      let attemptedVariants = 0;

      for (const { key, targetRatio, requestedSize } of variants) {
        const logContext = { key, targetRatio, requestedSize };
        let resolvedUrl: string | undefined;
        let pipelineLabel = "";

        attemptedVariants += 1;

        const style = Array.isArray(brandKit?.styleAdjectives)
          ? brandKit.styleAdjectives.join(", ")
          : "modern";
        const palette = paletteList ? paletteList.join(", ") : "";
        const paletteInstruction = palette ? ` Colors: ${palette}.` : "";
        const ratioInstruction = targetRatio
          ? ` Target aspect ratio: ${targetRatio}.`
          : "";

        const rawImagePrompt =
          `Advertisement image for ${businessInfoText}, targeting ${targetAudienceText}. ` +
          `Style: ${style}.${paletteInstruction}${ratioInstruction} Produce a polished marketing visual.`;
        const imagePrompt = rawImagePrompt.length > 6000
          ? rawImagePrompt.slice(0, 6000) + "\n\n[TRIMMED]"
          : rawImagePrompt;

        if (!resolvedUrl && geminiConfigured && GEMINI_API_KEY) {
          try {
            const model = Deno.env.get("GEMINI_IMAGE_MODEL")?.trim() ||
              "gemini-2.5-flash-image-preview";

            const url =
              `https://generativelanguage.googleapis.com/v1beta/models/${
                encodeURIComponent(model)
              }:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

            const payload = {
              contents: [{ role: "user", parts: [{ text: imagePrompt }] }],
              // generationConfig: { temperature: 0.9 }, // optional; no imageGenerationConfig here
            };

            const { ok, status, errText, data } = await postWith429Retry(
              url,
              payload,
              {
                headers: { "x-goog-api-key": GEMINI_API_KEY },
              },
            );

            if (ok) {
              const foundUrl =
                extractFirstImageUrlFromResponse(data?.candidates) ??
                  extractFirstImageUrlFromResponse(data?.generatedImages) ??
                  extractFirstImageUrlFromResponse(data);

              if (foundUrl) {
                resolvedUrl = await autoCropImage(
                  foundUrl,
                  targetRatio,
                  requestedSize,
                );
                pipelineLabel = `gemini:${model}`;
                logger.info("Generated image using Gemini image pipeline", {
                  ...logContext,
                });
              } else {
                logger.warn(
                  "Gemini image generation response did not include an image asset",
                  {
                    ...logContext,
                    output: data?.generatedImages ?? data,
                  },
                );
              }
            } else {
              logger.error("Gemini image generation request failed", {
                ...logContext,
                status,
                statusText: "Gemini error",
                body: errText,
              });
            }
          } catch (imageError) {
            logger.error("Gemini image generation failed", {
              ...logContext,
              error: imageError instanceof Error
                ? imageError.message
                : String(imageError),
            });
          }
        }

        // Fallback gradient if Gemini failed or not configured
        if (!resolvedUrl) {
          const gradientUrl = generateGradientFallback(
            paletteList ?? ["#888", "#ccc"],
            requestedSize,
          );
          resolvedUrl = gradientUrl;
          pipelineLabel = "gradient";
          logger.warn("Using gradient image fallback", { ...logContext });
        }

        if (resolvedUrl) {
          images[key] = {
            url: resolvedUrl,
            targetRatio,
            requestedSize,
            fallback: pipelineLabel === "gradient",
          };
          if (pipelineLabel !== "gradient") successfulImages += 1;
        }

        if (pipelineLabel && pipelineLabel !== "gradient") {
          logger.debug("Image generation pipeline completed", {
            ...logContext,
            pipeline: pipelineLabel,
          });
        }
      }

      imageGenerationFailed = attemptedVariants > 0 && successfulImages === 0;
    }

    /** ===================== Final assembly ===================== */
    const limitedText = enforceLimits(platformValue, {
      title: typeof parsedResult?.["title"] === "string"
        ? (parsedResult["title"] as string)
        : "",
      description: typeof parsedResult?.["description"] === "string"
        ? (parsedResult["description"] as string)
        : "",
      cta: typeof parsedResult?.["cta"] === "string"
        ? (parsedResult["cta"] as string)
        : "",
    });

    const result = {
      ...(parsedResult ?? {}),
      ...limitedText,
      textLimits,
      images,
      image_generation_failed: imageGenerationFailed,
      impactLevel: impactLevelUiValue,
      platform: platformValue,
      generatedAt: new Date().toISOString(),
      model: generationModel,
      template_metadata: templateUsed ? templateMetadata : null,
    };

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("Error in enhanced AI generation:", error);

    // Enhanced fallback with predictive analytics
    const fallbackRaw = generateEnhancedFallback(
      businessInfoText || "Your Business",
      targetAudienceText || "Target Customers",
      campaignGoalsText || "Increase Sales",
      impactLevelNormalizedValue || "moderate",
      impactLevelUiValue || "medium",
      platformValue || "general",
    );

    const fallbackLimits = PLATFORM_LIMITS[fallbackRaw.platform] ||
      PLATFORM_LIMITS.general;

    const fallbackResult = {
      ...fallbackRaw,
      ...enforceLimits(fallbackRaw.platform, {
        title: fallbackRaw.title,
        description: fallbackRaw.description,
        cta: fallbackRaw.cta,
      }),
      textLimits: fallbackLimits,
      images: {},
      image_generation_failed: true,
      template_metadata: null,
    };

    return new Response(JSON.stringify(fallbackResult), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}

/** ===================== Fallback content ===================== */
function generateEnhancedFallback(
  businessInfo: string,
  targetAudience: string,
  _campaignGoals: string,
  impactLevelNormalized: string,
  impactLevelUi: string,
  platform: string,
) {
  const templates = {
    uk: {
      title: `Discover Excellence with ${businessInfo}`,
      description:
        `Trusted by discerning customers across the UK. Experience the difference quality makes.`,
      cta: `Learn More Today`,
    },
    nigeria: {
      title: `Transform Your Life with ${businessInfo}`,
      description:
        `Discover what ${businessInfo} can do for you. Quality you can trust.`,
      cta: `Get Started Now`,
    },
    general: {
      title: `Unlock Your Potential with ${businessInfo}`,
      description:
        `Proven solutions for ${targetAudience}. Join the success story today.`,
      cta: `Discover More`,
    },
  } as const;

  const template = templates[platform as keyof typeof templates] ??
    templates.general;

  const performanceBands = {
    low: { click_rate: "3-5%", engagement_score: "5", target_match: "6" },
    moderate: { click_rate: "5-8%", engagement_score: "6", target_match: "7" },
    high: { click_rate: "7-11%", engagement_score: "8", target_match: "8" },
    maximum: { click_rate: "9-14%", engagement_score: "9", target_match: "9" },
  } as const;

  const normalizedKey = impactLevelNormalized in performanceBands
    ? (impactLevelNormalized as keyof typeof performanceBands)
    : "moderate";

  const performance_prediction = performanceBands[normalizedKey];

  return {
    title: template.title,
    description: template.description,
    cta: template.cta,
    performance_prediction,
    optimization_tips: [
      "Add social proof testimonials",
      "Include specific benefits",
      "Test different CTAs",
      "Add urgency elements",
    ],
    impactLevel: impactLevelUi,
    platform,
    generatedAt: new Date().toISOString(),
    model: "enhanced_fallback",
  };
}

/** ===================== Image post-processing (crop/resize) ===================== */
async function autoCropImage(
  url: string,
  targetRatio: string,
  generatedSize: string,
): Promise<string> {
  try {
    const ratio = parseRatio(targetRatio);
    const { width: requestedWidth, height: requestedHeight } = parseSize(
      generatedSize,
    );

    if (url.startsWith("data:")) {
      const parsed = parseDataUrl(url);
      if (!parsed) return url;
      if (parsed.mime?.toLowerCase() === "image/svg+xml") return url;
      if (!parsed.isBase64) return url;

      const bytes = base64ToUint8Array(parsed.data);
      const processed = await processImageBytes(
        bytes,
        ratio,
        requestedWidth,
        requestedHeight,
        true,
        url,
      );
      return processed ?? url;
    }

    const response = await fetch(url);
    if (!response.ok) {
      logger.info(
        "Auto-crop failed",
        `Failed to download image: ${response.status}`,
      );
      return url;
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) return url;

    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const processed = await processImageBytes(
      bytes,
      ratio,
      requestedWidth,
      requestedHeight,
      false,
    );
    return processed ?? url;
  } catch (err) {
    logger.info(
      "Auto-crop failed",
      err instanceof Error ? err.message : String(err),
    );
    return url;
  }
}

function parseRatio(value: string): number | undefined {
  const parts = value.split(":").map((part) => Number(part.trim()));
  if (parts.length !== 2) return undefined;
  const [width, height] = parts;
  if (!Number.isFinite(width) || !Number.isFinite(height) || height === 0) {
    return undefined;
  }
  if (width <= 0 || height <= 0) return undefined;
  return width / height;
}

function parseSize(value: string): { width?: number; height?: number } {
  const match = value.match(/^(\s*(\d+))x(\s*(\d+))$/i);
  if (!match) return {};
  const width = Number(match[2]);
  const height = Number(match[4]);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return {};
  if (width <= 0 || height <= 0) return {};
  return { width, height };
}

function parseDataUrl(
  url: string,
): { mime?: string; isBase64: boolean; data: string } | undefined {
  if (!url.startsWith("data:")) return undefined;
  const commaIndex = url.indexOf(",");
  if (commaIndex === -1) return undefined;
  const meta = url.slice(5, commaIndex);
  const data = url.slice(commaIndex + 1);
  const parts = meta.split(";").map((part) => part.trim());
  const mime = parts[0];
  const isBase64 = parts.some((part) => part.toLowerCase() === "base64");
  return { mime, isBase64, data };
}

function base64ToUint8Array(base64: string): Uint8Array {
  const BufferCtor = (
    globalThis as {
      Buffer?: { from: (input: string, encoding: string) => Uint8Array };
    }
  ).Buffer;
  if (BufferCtor) return new Uint8Array(BufferCtor.from(base64, "base64"));
  if (typeof atob === "function") {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  throw new Error("Base64 decoding not available");
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const BufferCtor = (
    globalThis as {
      Buffer?: {
        from: (input: Uint8Array) => { toString: (encoding: string) => string };
      };
    }
  ).Buffer;
  if (BufferCtor) return BufferCtor.from(bytes).toString("base64");
  if (typeof btoa === "function") {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      const slice = bytes.subarray(i, i + chunk);
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  throw new Error("Base64 encoding not available");
}

async function processImageBytes(
  bytes: Uint8Array,
  ratio: number | undefined,
  requestedWidth: number | undefined,
  requestedHeight: number | undefined,
  skipIfUnchanged: boolean,
  originalUrl?: string,
): Promise<string | undefined> {
  try {
    let image = await Image.decode(bytes);
    const originalWidth = image.width;
    const originalHeight = image.height;
    const originalRatio = originalWidth / originalHeight;

    const desiredRatio = ratio && ratio > 0 ? ratio : originalRatio;
    let changed = false;

    // Center-crop to target ratio
    if (Math.abs(originalRatio - desiredRatio) > 0.01) {
      if (originalRatio > desiredRatio) {
        const newWidth = Math.max(
          1,
          Math.min(originalWidth, Math.round(originalHeight * desiredRatio)),
        );
        const offsetX = Math.max(0, Math.floor((originalWidth - newWidth) / 2));
        image = image.crop(offsetX, 0, newWidth, originalHeight);
      } else {
        const newHeight = Math.max(
          1,
          Math.min(originalHeight, Math.round(originalWidth / desiredRatio)),
        );
        const offsetY = Math.max(
          0,
          Math.floor((originalHeight - newHeight) / 2),
        );
        image = image.crop(0, offsetY, originalWidth, newHeight);
      }
      changed = true;
    }

    // Resize to requested size (preserving ratio)
    const target = determineTargetDimensions(
      requestedWidth,
      requestedHeight,
      desiredRatio,
      image.width,
      image.height,
    );

    if (
      target.width > 0 &&
      target.height > 0 &&
      (target.width !== image.width || target.height !== image.height)
    ) {
      image = image.resize(target.width, target.height);
      changed = true;
    }

    if (!changed && skipIfUnchanged && originalUrl) {
      return originalUrl;
    }

    const encoded = await image.encode();
    const base64 = uint8ArrayToBase64(encoded);
    return `data:image/png;base64,${base64}`;
  } catch (error) {
    logger.info(
      "Auto-crop failed",
      error instanceof Error ? error.message : String(error),
    );
    return undefined;
  }
}

function determineTargetDimensions(
  requestedWidth: number | undefined,
  requestedHeight: number | undefined,
  ratio: number,
  currentWidth: number,
  currentHeight: number,
): { width: number; height: number } {
  let width = requestedWidth;
  let height = requestedHeight;

  if (ratio > 0) {
    if (width && height) {
      const heightFromWidth = Math.round(width / ratio);
      if (heightFromWidth <= height) {
        height = heightFromWidth;
      } else {
        width = Math.round(height * ratio);
      }
    } else if (width) {
      height = Math.round(width / ratio);
    } else if (height) {
      width = Math.round(height * ratio);
    }
  }

  const finalWidth = Math.max(1, width ?? currentWidth);
  const finalHeight = Math.max(1, height ?? currentHeight);
  return { width: finalWidth, height: finalHeight };
}

/** ===================== Response parsing for image URLs/base64 ===================== */
function extractFirstImageUrlFromResponse(
  payload: unknown,
): string | undefined {
  const coerceBase64 = (value: string | undefined): string | undefined => {
    if (!value) return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith("data:")) return trimmed;
    const normalized = trimmed.replace(/\s+/g, "");
    if (!normalized) return undefined;
    return `data:image/png;base64,${normalized}`;
  };

  const visit = (node: unknown): string | undefined => {
    if (!node) return undefined;

    if (typeof node === "string") {
      const trimmed = node.trim();
      if (!trimmed) return undefined;
      if (
        trimmed.startsWith("http://") ||
        trimmed.startsWith("https://") ||
        trimmed.startsWith("data:")
      ) {
        return trimmed;
      }
      const normalized = trimmed.replace(/\s+/g, "");
      if (normalized && /^[A-Za-z0-9+/=]+$/.test(normalized)) {
        return `data:image/png;base64,${normalized}`;
      }
      return undefined;
    }

    if (Array.isArray(node)) {
      for (const item of node) {
        const found = visit(item);
        if (found) return found;
      }
      return undefined;
    }

    if (typeof node !== "object") return undefined;
    const record = node as Record<string, unknown>;

    // Gemini inline data (snake_case or camelCase)
    if (record.inlineData && typeof record.inlineData === "object") {
      const inline = record.inlineData as {
        data?: unknown;
        mimeType?: unknown;
      };
      if (typeof inline.data === "string" && inline.data.trim()) {
        const normalized = inline.data.replace(/\s+/g, "");
        const mime =
          typeof inline.mimeType === "string" && inline.mimeType.trim()
            ? inline.mimeType.trim()
            : "image/png";
        return `data:${mime};base64,${normalized}`;
      }
    }

    // Common URL keys
    const urlKeys = [
      "asset_url",
      "image_url",
      "url",
      "download_url",
      "signed_url",
    ];
    for (const key of urlKeys) {
      const candidate = record[key];
      if (typeof candidate === "string") {
        const trimmed = candidate.trim();
        if (trimmed) {
          if (trimmed.startsWith("data:")) return trimmed;
          return trimmed;
        }
      }
    }

    // Common base64 keys
    const base64Keys = ["b64_json", "base64", "image_base64", "b64"];
    for (const key of base64Keys) {
      const candidate = record[key];
      if (typeof candidate === "string") {
        const coerced = coerceBase64(candidate);
        if (coerced) return coerced;
      }
    }

    const nestedKeys = [
      "content",
      "data",
      "image",
      "images",
      "output",
      "asset",
      "parts",
      "inlineData",
      "inline_data",
      "parts",
    ];
    for (const key of nestedKeys) {
      const found = visit(record[key]);
      if (found) return found;
    }

    if (record.type === "output_image") {
      const fromType = visit(record.value);
      if (fromType) return fromType;
    }

    return undefined;
  };

  return visit(payload);
}

/** ===================== Gradient fallback generator ===================== */
function generateGradientFallback(palette: string[], size: string): string {
  const [start, end] = [palette[0] || "#888", palette[1] || "#ccc"];
  const [w, h] = size.split("x");
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>` +
    `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
    `<stop offset='0%' stop-color='${start}'/><stop offset='100%' stop-color='${end}'/></linearGradient></defs>` +
    `<rect width='100%' height='100%' fill='url(#g)'/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

/** ===================== 429-aware POST helper for Gemini ===================== */
async function postWith429Retry(
  url: string,
  body: unknown,
  options?: { maxRetries?: number; headers?: Record<string, string> },
): Promise<{ ok: boolean; data?: unknown; status: number; errText?: string }> {
  const maxRetries = options?.maxRetries ?? 2;
  const headers = {
    "Content-Type": "application/json",
    ...(options?.headers ?? {}),
  };

  let attempt = 0;
  while (attempt <= maxRetries) {
    const resp = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const status = resp.status;

    if (resp.ok) {
      return { ok: true, data: await resp.json(), status };
    }

    // read once for diagnostics & RetryInfo parsing
    const text = await resp.text().catch(() => "");
    if (status !== 429) {
      return { ok: false, status, errText: text || "Non-429 error" };
    }

    // 429: honor Retry-After or google.rpc.RetryInfo
    const retryMs = parseRetryDelay(resp.headers, text) ?? backoffMs(attempt);
    if (attempt === maxRetries) {
      return {
        ok: false,
        status,
        errText: text ||
          `Rate limited and max retries (${maxRetries}) exhausted`,
      };
    }
    await sleep(retryMs);
    attempt++;
  }
  return { ok: false, status: 502, errText: "Unknown error (exhausted)" };
}

function parseRetryDelay(headers: Headers, errText: string): number | null {
  // Retry-After: seconds or HTTP-date
  const retryAfter = headers.get("retry-after");
  if (retryAfter) {
    const secs = Number(retryAfter);
    if (!Number.isNaN(secs)) return Math.max(0, Math.round(secs * 1000));
    const dt = Date.parse(retryAfter);
    if (!Number.isNaN(dt)) {
      const delta = dt - Date.now();
      if (delta > 0) return delta;
    }
  }
  // google.rpc.RetryInfo { retryDelay: "47s" }
  try {
    const j = JSON.parse(errText);
    const details = j?.error?.details || [];
    for (const d of details) {
      if (
        d?.["@type"]?.includes("type.googleapis.com/google.rpc.RetryInfo") &&
        typeof d?.retryDelay === "string"
      ) {
        const ms = parseGoogleDuration(d.retryDelay);
        if (ms != null) return ms;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function parseGoogleDuration(dur: string): number | null {
  // e.g. "47s", "1.234s"
  const m = dur.match(/^(\d+)(?:\.(\d+))?s$/);
  if (!m) return null;
  const whole = Number(m[1]);
  const frac = m[2] ? Number("0." + m[2]) : 0;
  return Math.round((whole + frac) * 1000);
}

function backoffMs(attempt: number) {
  // 1s, 2s, 4s ± 25% jitter
  const base = Math.pow(2, attempt) * 1000;
  const jitter = base * (Math.random() * 0.5 - 0.25);
  return Math.max(500, Math.round(base + jitter));
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
