import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { CopyPackResponse, parseCopyPackResponse } from "./response.ts";

function createFallbackCopyPack(): CopyPackResponse {
  return {
    locale: "en-US",
    rsa: {
      headlines: [
        "Inspire customers with standout ads",
        "Showcase your offer with confidence",
      ],
      descriptions: [
        "Craft compelling messaging that highlights your value.",
        "Engage ready-to-buy audiences with clear calls to action.",
      ],
      paths: ["discover", "offers"],
    },
    hashtags: {
      core: ["#MarketingTips", "#AdStrategy"],
      niche: ["#BrandGrowth"],
      seasonal: ["#TrendingNow"],
    },
  };
}

function isCopyPackEmpty(response: CopyPackResponse): boolean {
  const collections = [
    response.rsa.headlines,
    response.rsa.descriptions,
    response.rsa.paths,
    response.hashtags.core,
    response.hashtags.niche,
    response.hashtags.seasonal,
  ];

  return collections.every((items) => items.length === 0);
}

const openAIApiKey = Deno.env.get("OPENAI_API_KEY");

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    if (!openAIApiKey) throw new Error("OpenAI API key not configured");

    const {
      description,
      tone = "neutral",
      reading_level = "general",
      budget,
      currency = "USD",
    } = await req.json();

    if (!description) {
      return new Response(
        JSON.stringify({ error: "Missing required field: description" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const systemPrompt =
      `You are an expert digital marketer. Detect the language of the user brief and respond using that locale. Tone should be ${tone} and reading level should be ${reading_level}. Generate a Google Responsive Search Ad copy pack with 10-15 headlines, 4 descriptions and 2 path segments. Also provide hashtag groups: core, niche and seasonal. Return ONLY valid JSON.`;

    const userPrompt = `Brief: ${description}`;

    const models = ["gpt-4o-mini", "gpt-3.5-turbo"];
    let response;
    let lastError;

    for (const model of models) {
      try {
        response = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAIApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            temperature: 0.7,
            max_tokens: 800,
          }),
        });
        if (response.ok) break;
        lastError = { status: response.status, data: await response.text() };
      } catch (err) {
        lastError = { status: 500, data: err.message };
      }
    }

    if (!response || !response.ok) {
      logger.error("All OpenAI models failed", lastError);
      return new Response(
        JSON.stringify({
          error: "OpenAI request failed",
          details: lastError,
        }),
        {
          status: lastError?.status || 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const data = await response.json();
    const content = data.choices[0].message.content as string;

    const parsedResult = parseCopyPackResponse(content);

    let result: CopyPackResponse | null = null;

    if (!parsedResult) {
      logger.error("Failed to parse sanitized OpenAI response", content);
    } else if (!isCopyPackEmpty(parsedResult)) {
      result = parsedResult;
    }

    if (!result) {
      const fallback = createFallbackCopyPack();
      if (parsedResult?.locale) {
        fallback.locale = parsedResult.locale;
      }
      result = fallback;
    }

    const locale = result.locale || "en-US";
    if (typeof budget === "number") {
      result.budget = new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
      }).format(budget);
    }

    logger.info("Generated copy pack", result);

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("Error in generate-copy-pack function", error);
    return new Response(
      JSON.stringify({
        error: "Failed to generate copy pack",
        details: error.message,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
