// Updated enhanced-ai-generation edge function
// This version changes the health check to report the Imagen model instead
// of the deprecated Gemini image model.

// Deno runtime (Supabase Edge Functions)
// Routes: GET health, POST generate (delegates to handleEnhancedAIGeneration)

import { handleEnhancedAIGeneration } from "./handler.ts";

function corsHeaders(origin: string | null) {
  // Loosen for development; lock down in production
  const allowOrigin = origin ?? "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
}

// Use IMAGEN_MODEL instead of the deprecated GEMINI_IMAGE_MODEL. If not
// configured the default is set to Imagen 4.0 (generate-001).
const DEFAULT_IMAGEN_MODEL = "imagen-4.0-generate-001";

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);

  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers });
  }

  // Health check
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({
        ok: true,
        // Expose the currently configured image model so clients can verify
        model: Deno.env.get("IMAGEN_MODEL") ?? DEFAULT_IMAGEN_MODEL,
      }),
      { headers: { ...headers, "Content-Type": "application/json" } },
    );
  }

  // Generate
  if (req.method === "POST") {
    try {
      const res = await handleEnhancedAIGeneration(req);
      const outHeaders = new Headers(res.headers);
      // merge CORS
      for (const [k, v] of Object.entries(headers)) outHeaders.set(k, v);
      return new Response(res.body, {
        status: res.status,
        headers: outHeaders,
      });
    } catch (err) {
      console.error("[EdgeFunction] Uncaught error:", err);
      return new Response(
        JSON.stringify({ error: "Unhandled error", details: String(err) }),
        {
          status: 500,
          headers: { ...headers, "Content-Type": "application/json" },
        },
      );
    }
  }

  return new Response(JSON.stringify({ error: "Method not allowed" }), {
    status: 405,
    headers: { ...headers, "Content-Type": "application/json" },
  });
});
