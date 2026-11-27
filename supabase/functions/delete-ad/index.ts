import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import { validateCsrf } from "../_shared/csrf.ts";
import logger from "../_shared/logger.ts";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  const csrfError = await validateCsrf(req, corsHeaders);
  if (csrfError) return csrfError;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: "Missing Supabase configuration on the server" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return new Response(
      JSON.stringify({ error: "Missing Authorization header" }),
      {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  let adId = "";
  try {
    const body = await req.json();
    adId = (body?.adId || body?.ad_id || body?.id || "").toString().trim();
  } catch {
    // fall through to validation error
  }

  if (!adId) {
    return new Response(JSON.stringify({ error: "adId is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const supabaseUser = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

  const { data: userRes, error: userErr } = await supabaseUser.auth.getUser();
  if (userErr || !userRes?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const userId = userRes.user.id;

  // Fetch the ad with service role so we can perform an ownership check even if RLS is strict
  const { data: ad, error: adError } = await supabaseAdmin
    .from("ads")
    .select("id, user_id")
    .eq("id", adId)
    .maybeSingle();

  if (adError || !ad) {
    logger.error("delete-ad: failed to load ad", adError || { adId });
    return new Response(JSON.stringify({ error: "Ad not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  let isAdmin = false;
  try {
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();
    isAdmin = profile?.role === "admin" || profile?.role === "sub_admin";
  } catch (roleError) {
    logger.warn("delete-ad: role lookup failed", roleError);
  }

  if (!isAdmin && ad.user_id !== userId) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const { error: deleteError } = await supabaseAdmin.from("ads").delete().eq(
    "id",
    adId,
  );
  if (deleteError) {
    logger.error("delete-ad: delete failed", deleteError);
    return new Response(JSON.stringify({ error: "Failed to delete ad" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  // Best-effort audit log; do not block the response on errors here
  try {
    await supabaseAdmin.from("security_audit_log").insert({
      user_id: userId,
      action: "delete_ad",
      resource_type: "ads",
      metadata: { adId, isAdmin, source: "delete-ad" },
    });
  } catch {
    // ignore audit failures
  }

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
});
