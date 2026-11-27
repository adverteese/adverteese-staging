import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const { adId, platform, objective, angle, variant } = await req.json();
    if (!adId || !platform || !objective || !angle || !variant) {
      return new Response(
        JSON.stringify({
          error:
            "Missing required fields: adId, platform, objective, angle, variant",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const audienceClusters = {
      interests: [`${angle} enthusiasts`, `${objective} researchers`],
      lookalike: [`${platform} ${objective} converters`],
      demoGeo: ["Ages 25-44", "United States & Canada"],
    };

    const keywordClusters = [
      { keyword: `${angle} ${objective}`, matchType: "broad" },
      { keyword: `${variant} ${angle}`, matchType: "phrase" },
      { keyword: `${platform} ${angle}`, matchType: "exact" },
    ];

    const placements = {
      include: [`${platform} feed`, `${platform} stories`],
      exclude: ["audience network", "mobile apps"],
    };

    const utm = {
      source: platform,
      medium: "cpc",
      campaign: `${platform}-${objective}-${angle}-${variant}`,
      content: variant,
    };

    const pixelChecklist = [
      { event: "ViewContent", params: ["content_ids", "value", "currency"] },
      { event: "AddToCart", params: ["content_ids", "value", "currency"] },
      { event: "Purchase", params: ["content_ids", "value", "currency"] },
    ];

    const scaffold = {
      audienceClusters,
      keywordClusters,
      placements,
      utm,
      pixelChecklist,
    };

    const { error } = await supabase
      .from("ad_targeting_scaffolds")
      .insert({ ad_id: adId, scaffold });

    if (error) {
      logger.error("Failed to save targeting scaffold:", error);
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify(scaffold), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("Error generating targeting:", error);
    return new Response(
      JSON.stringify({ error: "Failed to generate targeting" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
