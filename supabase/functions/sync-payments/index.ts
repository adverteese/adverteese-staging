import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      throw new Error("No authorization header");
    }

    // Create Supabase client with service role key
    const supabaseService = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseService.auth
      .getUser(token);
    if (userError) throw userError;
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated");

    // Get all completed payments for this user that don't have active subscriptions
    const { data: completedPayments, error: paymentsError } =
      await supabaseService
        .from("payments")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "completed");

    if (paymentsError) throw paymentsError;

    let synced = 0;
    for (const payment of completedPayments || []) {
      const planId = payment.metadata?.plan_id;
      if (planId) {
        const billingIntervalRaw = payment.metadata?.billing_interval;
        const billingInterval =
          billingIntervalRaw === "yearly" || billingIntervalRaw === "monthly"
            ? billingIntervalRaw
            : "monthly";

        // Get plan details
        const { data: planData } = await supabaseService
          .from("subscription_plans")
          .select("*")
          .eq("id", planId)
          .single();

        if (planData) {
          // The plan runs from the day the payment was made, not from today,
          // so pressing "sync" can never extend or bring back a plan that has
          // already run out. Only a new payment can do that.
          const paidAt = new Date(String(payment.created_at ?? ""));
          if (Number.isNaN(paidAt.getTime())) continue;
          const expiresAt = new Date(paidAt);
          if (billingInterval === "yearly") {
            expiresAt.setFullYear(expiresAt.getFullYear() + 1);
          } else {
            expiresAt.setMonth(expiresAt.getMonth() + 1);
          }
          if (expiresAt.getTime() <= Date.now()) continue;

          const { error: activateError } = await supabaseService.rpc(
            "activate_subscription",
            {
              p_user_id: user.id,
              p_plan_id: planData.id,
              p_billing_interval: billingInterval,
              p_expires_at: expiresAt.toISOString(),
            },
          );
          if (!activateError) {
            synced++;
            break; // Only activate one plan
          }
        }
      }
    }

    return new Response(
      JSON.stringify({
        message: `Synced ${synced} subscription(s) from ${
          completedPayments?.length || 0
        } completed payments`,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error("Error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
