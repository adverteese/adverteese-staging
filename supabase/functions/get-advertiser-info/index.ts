import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import logger from "../_shared/logger.ts";

interface AdvertiserResponse {
  profile: {
    first_name: string | null;
    last_name: string | null;
    avatar_url: string | null;
  } | null;
  subscription: {
    status: string | null;
    tier: string | null;
    name: string | null;
  } | null;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const { user_id } = await req.json();
    if (!user_id) {
      return new Response(JSON.stringify({ error: "user_id is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const { data: profile, error: profileError } = await supabase
      .from("advertiser_profiles")
      .select("first_name, last_name, avatar_url")
      .eq("user_id", user_id)
      .single();

    if (profileError) throw profileError;

    const { data: subscription } = await supabase
      .from("user_subscriptions")
      .select("status, expires_at, subscription_plans(tier, name)")
      .eq("user_id", user_id)
      .eq("status", "active")
      .maybeSingle();

    const now = Date.now();
    const normalizedSubscription = (() => {
      if (!subscription) {
        return null;
      }

      const expiresAt = subscription.expires_at
        ? new Date(subscription.expires_at).getTime()
        : null;
      const isExpired = subscription.status === "expired" ||
        (expiresAt !== null && expiresAt <= now);

      if (isExpired) {
        return {
          status: "expired",
          tier: "free",
          name: "Free Plan",
        };
      }

      return {
        status: subscription.status,
        tier: subscription.subscription_plans?.tier || null,
        name: subscription.subscription_plans?.name || null,
      };
    })();

    const response: AdvertiserResponse = {
      profile: profile || null,
      subscription: normalizedSubscription,
    };

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    logger.error("Error in get-advertiser-info", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
