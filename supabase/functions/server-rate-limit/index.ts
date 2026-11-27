import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { checkRateLimit, resetRateLimit } from "../_shared/rate-limit.ts";

interface RateLimitRequest {
  action: "check" | "reset";
  key: string;
  limit?: number;
  windowMs?: number;
}

const DEFAULT_LIMITS = {
  auth: { requests: 5, windowMs: 15 * 60 * 1000 }, // 5 attempts per 15 minutes
  api: { requests: 60, windowMs: 60 * 1000 }, // 60 requests per minute
  upload: { requests: 10, windowMs: 60 * 1000 }, // 10 uploads per minute
  contact: { requests: 3, windowMs: 60 * 1000 }, // 3 contact forms per minute
};

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const { action, key, limit, windowMs }: RateLimitRequest = await req.json();

    if (!key) {
      throw new Error("Key is required");
    }

    const defaultConfig = DEFAULT_LIMITS[key as keyof typeof DEFAULT_LIMITS] ||
      {
        requests: 60,
        windowMs: 60 * 1000,
      };
    const finalLimit = limit || defaultConfig.requests;
    const finalWindow = windowMs || defaultConfig.windowMs;

    switch (action) {
      case "check": {
        const result = await checkRateLimit(req, key, finalLimit, finalWindow);
        return new Response(JSON.stringify(result), {
          status: result.allowed ? 200 : 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      case "reset": {
        await resetRateLimit(req, key);
        return new Response(
          JSON.stringify({ success: true, message: "Rate limit reset" }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      default:
        throw new Error("Invalid action");
    }
  } catch (error) {
    logger.error("Rate limit error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : "Internal server error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
};

serve(handler);
