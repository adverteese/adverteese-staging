import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import logger from "../_shared/logger.ts";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const { userIds } = await req.json();

    if (!userIds || !Array.isArray(userIds)) {
      return new Response(JSON.stringify({ error: "userIds is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const { data: subscriptions, error } = await supabase
      .from("user_subscriptions")
      .select(
        `
        user_id,
        status,
        expires_at,
        subscription_plans (tier, name)
      `,
      )
      .in("user_id", userIds)
      .eq("status", "active");

    if (error) throw error;

    const now = Date.now();
    const normalizedSubscriptions = (subscriptions || []).map(
      (subscription) => {
        const expiresAt = subscription.expires_at
          ? new Date(subscription.expires_at).getTime()
          : null;
        const isExpired = subscription.status === "expired" ||
          (expiresAt !== null && expiresAt <= now);

        if (isExpired) {
          return {
            user_id: subscription.user_id,
            status: "expired",
            subscription_plans: {
              tier: "free",
              name: "Free Plan",
            },
          };
        }

        return {
          user_id: subscription.user_id,
          status: subscription.status,
          subscription_plans: subscription.subscription_plans,
        };
      },
    );

    return new Response(
      JSON.stringify({ subscriptions: normalizedSubscriptions }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error("Error in get-public-ads", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
