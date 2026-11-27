import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const openAIApiKey = Deno.env.get("OPENAI_API_KEY");

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    if (!openAIApiKey) {
      throw new Error("OpenAI API key not configured");
    }

    const {
      businessInfo,
      targetAudience: targetAudienceInput,
      campaignGoals,
      impactLevel = "medium",
    } = await req.json();

    if (!businessInfo || !targetAudienceInput || !campaignGoals) {
      return new Response(
        JSON.stringify({
          error:
            "Missing required fields: businessInfo, targetAudience, campaignGoals",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const normalizedTargetAudience = Array.isArray(targetAudienceInput)
      ? targetAudienceInput.join(", ")
      : typeof targetAudienceInput === "string"
      ? targetAudienceInput
      : targetAudienceInput
      ? JSON.stringify(targetAudienceInput)
      : "";

    // Create prompts based on impact level
    const impactPrompts = {
      low: "Create a simple and straightforward ad",
      medium: "Create an engaging and persuasive ad",
      high: "Create a compelling and high-impact ad",
      ultra: "Create an extremely powerful and conversion-focused ad",
    };

    const systemPrompt =
      `You are an expert advertising strategist and copywriter. ${
        impactPrompts[impactLevel] || impactPrompts.medium
      } Focus on clear benefits, emotional appeal, and strong calls-to-action. Keep the title under 60 characters and the description under 300 characters.

    Respond with ONLY a minified JSON object using the following schema:
    {
      "title": "Compelling ad title here",
      "description": "Engaging ad description here",
      "cta_text": "Action-oriented CTA text",
      "suggested_budget": 750,
      "audience_demographics": "Key demographic insights (max 50 words)",
      "target_audience": "Refined targeting guidance"
    }

    Rules:
    - suggested_budget MUST be a number (no currency symbols) that represents a realistic total campaign budget in USD.
    - Provide concise, human-readable strings for audience_demographics and target_audience.
    - Do not include any additional keys, arrays, prose, code fences, or commentary.`;

    const userPrompt = `Business: ${businessInfo}
    Target Audience: ${normalizedTargetAudience || "Not specified"}
    Campaign Goals: ${campaignGoals}
    Impact Level: ${impactLevel}

    Generate an effective advertisement with title, description, call-to-action, suggested budget, and audience insights.`;

    logger.info("Generating AI ad with OpenAI...");

    // Try models in order of preference with fallback
    const models = ["gpt-4o-mini", "gpt-3.5-turbo"];
    let response;
    let lastError;

    for (const model of models) {
      try {
        logger.info(`Attempting to use model: ${model}`);

        response = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAIApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            temperature: 0.8,
            max_tokens: 300,
          }),
        });

        if (response.ok) {
          logger.info(`Successfully using model: ${model}`);
          break;
        } else {
          const errorData = await response.text();
          logger.info(`Model ${model} failed:`, response.status, errorData);
          lastError = { status: response.status, data: errorData };
        }
      } catch (error) {
        logger.info(`Model ${model} error:`, error.message);
        lastError = { status: 500, data: error.message };
      }
    }

    if (!response || !response.ok) {
      logger.error("All OpenAI models failed. Last error:", lastError);
      return new Response(
        JSON.stringify({
          error: "All OpenAI models failed to respond",
          status: lastError?.status || 500,
          details: lastError?.data || "No models available",
        }),
        {
          status: lastError?.status || 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const data = await response.json();
    const generatedContent = data.choices[0].message.content;

    logger.info("Generated content:", generatedContent);

    // Parse the JSON response from OpenAI
    let parsedContent: Record<string, unknown> = {};
    try {
      const candidate = JSON.parse(generatedContent);
      if (
        candidate && typeof candidate === "object" && !Array.isArray(candidate)
      ) {
        parsedContent = candidate as Record<string, unknown>;
      } else {
        throw new Error("Invalid JSON structure from OpenAI");
      }
    } catch {
      logger.error("Failed to parse OpenAI response:", generatedContent);
      parsedContent = {};
    }

    const fallbackContent = {
      title: "Discover Amazing Solutions",
      description:
        "Transform your business with our innovative approach. Discover what we can do for you.",
      cta_text: "Get Started Today",
    };

    const getStringValue = (...keys: string[]): string => {
      for (const key of keys) {
        const value = parsedContent[key];
        if (typeof value === "string") {
          const trimmed = value.trim();
          if (trimmed) return trimmed;
        }
      }
      return "";
    };

    const parseBudgetValue = (value: unknown): number | undefined => {
      if (typeof value === "number" && Number.isFinite(value)) {
        return Math.max(0, Number(value));
      }

      if (typeof value === "string") {
        const cleaned = value.replace(/[^0-9.]/g, "");
        if (cleaned) {
          const numeric = Number(cleaned);
          if (Number.isFinite(numeric)) {
            return Math.max(0, numeric);
          }
        }
      }

      return undefined;
    };

    const suggestedBudget =
      parseBudgetValue(parsedContent["suggested_budget"]) ??
        parseBudgetValue(parsedContent["suggestedBudget"]) ??
        parseBudgetValue(parsedContent["budget"]) ??
        parseBudgetValue(parsedContent["campaign_budget"]);

    const audienceDemographics = getStringValue(
      "audience_demographics",
      "audienceDemographics",
      "audience",
      "targeting",
    );

    const refinedTargetAudience =
      getStringValue("target_audience", "targetAudience") ||
      normalizedTargetAudience;

    // Calculate impact percentage based on level
    const impactPercentages = {
      low: 65,
      medium: 78,
      high: 87,
      ultra: 95,
    };

    const result = {
      title: getStringValue("title") || fallbackContent.title,
      description: getStringValue("description") || fallbackContent.description,
      cta_text: getStringValue("cta_text", "ctaText", "cta") ||
        fallbackContent.cta_text,
      suggested_budget: suggestedBudget,
      audience_demographics: audienceDemographics || undefined,
      target_audience: refinedTargetAudience,
      impactLevel,
      impactPercentage: impactPercentages[impactLevel] || 78,
      generatedAt: new Date().toISOString(),
    };

    logger.info("Final result:", result);

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("Error in generate-ai-ad function:", error);
    return new Response(
      JSON.stringify({
        error: "Failed to generate ad content",
        details: error.message,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
