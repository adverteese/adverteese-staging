import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import logger from "../_shared/logger.ts";
import { analyzeInternalInvocation } from "../_shared/internal-call.ts";

const CRON_AUTH_HEADER = "x-cron-key";
const CRON_QUERY_PARAM = "cron_secret";
const DEFAULT_BATCH_LIMIT = 50;

function readHeader(headers: Headers, name: string): string | null {
  const lower = name.toLowerCase();
  for (const [key, value] of headers.entries()) {
    if (key.toLowerCase() === lower) return value;
  }
  return null;
}

function jsonResponse(body: unknown, status: number, headers: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  if (!supabaseUrl || !serviceRoleKey) {
    logger.error("publish-scheduled-posts missing Supabase configuration");
    return jsonResponse({ error: "Service misconfigured" }, 500, corsHeaders);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  const { isServiceRoleToken } = analyzeInternalInvocation({
    headers: req.headers,
    token,
    serviceRoleKey,
  });

  const cronSecret = Deno.env.get("PUBLISH_SCHEDULED_POSTS_CRON_SECRET") ?? "";
  const cronHeaderValue = readHeader(req.headers, CRON_AUTH_HEADER);
  const cronQueryValue = new URL(req.url).searchParams.get(CRON_QUERY_PARAM);
  const isCronAuthorized = Boolean(cronSecret) &&
    (cronHeaderValue === cronSecret || cronQueryValue === cronSecret);

  if (!isServiceRoleToken && !isCronAuthorized) {
    logger.warn("publish-scheduled-posts unauthorized invocation attempt", {
      hasCronSecret: Boolean(cronSecret),
      providedCronHeader: Boolean(cronHeaderValue),
      providedCronQuery: Boolean(cronQueryValue),
    });
    return jsonResponse({ error: "Unauthorized" }, 401, corsHeaders);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const limitParam = new URL(req.url).searchParams.get("limit");
  const limit = Math.min(
    DEFAULT_BATCH_LIMIT,
    Math.max(Number(limitParam) || DEFAULT_BATCH_LIMIT, 1),
  );
  const nowIso = new Date().toISOString();

  const { data: posts, error: fetchError } = await supabaseAdmin
    .from("blog_posts")
    .select("id, scheduled_for")
    .eq("is_published", false)
    .not("scheduled_for", "is", null)
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(limit);

  if (fetchError) {
    logger.error(
      "publish-scheduled-posts failed to load scheduled posts",
      fetchError,
    );
    return jsonResponse({ error: "Failed to load posts" }, 500, corsHeaders);
  }

  if (!posts || posts.length === 0) {
    return jsonResponse({ processed: 0, updated: 0 }, 200, corsHeaders);
  }

  const publishResults = await Promise.all(
    posts.map(async (post) => {
      const publishedAt = post.scheduled_for ?? nowIso;
      const { error } = await supabaseAdmin
        .from("blog_posts")
        .update({
          is_published: true,
          published_at: publishedAt,
          scheduled_for: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", post.id);

      if (error) {
        logger.error("publish-scheduled-posts failed to publish post", {
          postId: post.id,
          error,
        });
        return { postId: post.id, success: false, error: error.message };
      }

      logger.info("publish-scheduled-posts published post", {
        postId: post.id,
      });
      return { postId: post.id, success: true };
    }),
  );

  const updated = publishResults.filter((result) => result.success).length;
  const failed = publishResults.filter((result) => !result.success);

  return jsonResponse(
    {
      processed: posts.length,
      updated,
      failed: failed.length,
      errors: failed,
    },
    200,
    corsHeaders,
  );
});
