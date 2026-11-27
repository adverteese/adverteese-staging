import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  evaluateBillingReadiness,
  persistBillingReadiness,
  type PlatformConnectionRecord,
} from "../_shared/platform-billing.ts";
import { isPublishingPlatform } from "../_shared/social-connections.ts";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "Service misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabaseUser = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const {
    data: { user },
    error: userError,
  } = await supabaseUser.auth.getUser();
  if (userError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const body = await req.json().catch(() => ({} as Record<string, unknown>));
  const connectionId = typeof body.connectionId === "string"
    ? body.connectionId
    : "";
  const platform = typeof body.platform === "string" ? body.platform : "";
  if (!connectionId || !isPublishingPlatform(platform)) {
    return new Response(
      JSON.stringify({ error: "platform and connectionId are required" }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const { data: connection, error: connectionError } = await supabaseAdmin
    .from("user_platform_connections")
    .select("id,user_id,platform,account_id,access_token,status")
    .eq("id", connectionId)
    .eq("user_id", user.id)
    .maybeSingle<PlatformConnectionRecord>();

  if (connectionError || !connection) {
    return new Response(JSON.stringify({ error: "Connection not found" }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (connection.platform !== platform) {
    return new Response(JSON.stringify({ error: "Connection/platform mismatch" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const result = await evaluateBillingReadiness(connection, supabaseAdmin);
  await persistBillingReadiness(supabaseAdmin, connection.id, result);

  return new Response(
    JSON.stringify({
      success: true,
      billingStatus: result.billingStatus,
      billingCheckedAt: result.billingCheckedAt,
      billingMessage: result.billingMessage,
      billingEvidence: result.billingEvidence,
    }),
    {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
