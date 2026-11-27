import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";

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

  if (!supabaseUrl || !anonKey) {
    return new Response(JSON.stringify({ error: "Service misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body: { connectionId?: string } = {};
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!body.connectionId || body.connectionId.trim().length === 0) {
    return new Response(JSON.stringify({ error: "connectionId is required" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { data: existingConnection, error: existingConnectionError } =
    await supabase
      .from("user_platform_connections")
      .select("id, platform, status, is_default")
      .eq("id", body.connectionId)
      .eq("user_id", user.id)
      .maybeSingle();

  if (existingConnectionError) {
    return new Response(
      JSON.stringify({ error: "Unable to load connection" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  if (!existingConnection) {
    return new Response(JSON.stringify({ error: "Connection not found" }), {
      status: 404,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { error } = await supabase
    .from("user_platform_connections")
    .delete()
    .eq("id", body.connectionId)
    .eq("user_id", user.id);

  if (error) {
    return new Response(
      JSON.stringify({ error: "Unable to delete connection" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  if (existingConnection.is_default === true && existingConnection.status === "connected") {
    const { data: fallbackConnection } = await supabase
      .from("user_platform_connections")
      .select("id")
      .eq("user_id", user.id)
      .eq("platform", existingConnection.platform)
      .eq("status", "connected")
      .order("last_validated_at", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fallbackConnection?.id) {
      await supabase
        .from("user_platform_connections")
        .update({ is_default: true })
        .eq("id", fallbackConnection.id)
        .eq("user_id", user.id);
    }
  }

  return new Response(
    JSON.stringify({
      success: true,
      platform: existingConnection.platform,
      connectionId: existingConnection.id,
    }),
    {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
