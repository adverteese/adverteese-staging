import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import Decimal from "https://esm.sh/decimal.js@10.4.3";
import { resolvePlanCharge } from "../_shared/plan-pricing.ts";

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// URL validation helper
function validateAndSanitizeUrl(req: Request, path: string): string {
  const origin = req.headers.get("origin");
  if (!origin) {
    throw new Error("Origin header missing");
  }
  const url = `${origin}${path}`;
  try {
    const parsedUrl = new URL(url);
    // Only allow specific domains and protocols
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      throw new Error("Invalid protocol");
    }
    // For production, restrict domains further with explicit checks
    const productionHost = Deno.env.get("PRODUCTION_HOST");
    const hostname = parsedUrl.hostname;
    const isAllowed = hostname === "localhost" ||
      hostname === "adverteese.com" ||
      hostname.endsWith(".adverteese.com") ||
      (productionHost &&
        (hostname === productionHost ||
          hostname.endsWith(`.${productionHost}`)));
    if (!isAllowed) {
      throw new Error(`Domain not allowed: ${hostname}`);
    }
    return url;
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("Invalid URL");
  }
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    // Create Supabase client using the anon key for user authentication
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    );

    // Authenticate user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      throw new HttpError(
        401,
        "User not authenticated. Please sign in and try again.",
      );
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      throw new HttpError(
        401,
        "User not authenticated. Please sign in and try again.",
      );
    }

    const { data, error: authError } = await supabaseClient.auth.getUser(token);
    if (authError) {
      logger.warn("Stripe payment auth lookup failed", {
        error: authError.message,
      });
    }

    const user = data.user;

    if (!user?.id || !user.email) {
      throw new HttpError(
        401,
        "User not authenticated or email not available",
      );
    }

    const supabaseService = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const body = await req.json();
    const paymentTypeRaw = body?.paymentType ?? body?.payment_type ??
      "plan_purchase";
    const paymentType =
      typeof paymentTypeRaw === "string" && paymentTypeRaw.length
        ? paymentTypeRaw
        : "plan_purchase";

    if (
      !["plan_purchase", "featured_ad", "wallet_topup"].includes(paymentType)
    ) {
      throw new Error("Unsupported payment type");
    }

    const billingIntervalRaw = body?.billingInterval ??
      body?.billing_interval ?? "monthly";
    const billingInterval =
      billingIntervalRaw === "yearly" || billingIntervalRaw === "monthly"
        ? billingIntervalRaw
        : "monthly";

    // Plans can be charged in pounds (UK visitors); everything else is dollars.
    let currency: "USD" | "GBP" = "USD";

    let resolvedAmount = 0;
    let sessionProductName = "Adverteese Subscription Plan";
    let sessionProductDescription = "One-time payment for subscription plan";
    const sessionMetadata: Record<string, string> = {
      user_id: user.id,
      payment_type: paymentType,
    };
    const paymentMetadata: Record<string, unknown> = {
      payment_type: paymentType,
    };

    if (paymentType === "plan_purchase") {
      const planId = body?.planId;
      if (!planId || typeof planId !== "string" || planId.trim().length === 0) {
        throw new Error("Valid Plan ID is required");
      }
      // The price always comes from the saved plan. An amount sent by the
      // browser is ignored, so it cannot be used to pay less.
      const { data: planRow, error: planError } = await supabaseService
        .from("subscription_plans")
        .select(
          "name, tier, is_active, price, price_yearly, supports_yearly, price_gbp, price_yearly_gbp",
        )
        .eq("id", planId)
        .maybeSingle();
      if (planError || !planRow) {
        throw new HttpError(404, "That plan could not be found.");
      }
      const viewerCountry = typeof body?.viewerCountry === "string"
        ? body.viewerCountry.trim().slice(0, 2)
        : null;
      const charge = resolvePlanCharge(planRow, billingInterval, viewerCountry);
      if (!charge.ok) {
        const messages: Record<string, string> = {
          inactive: "That plan is not available right now.",
          free: "The free plan does not need a payment.",
          contact_us: "Enterprise plans are arranged with our team. Please contact us.",
          yearly_unavailable: "That plan is only available monthly.",
          no_price: "That plan does not have a price yet. Please contact support.",
        };
        throw new HttpError(400, messages[charge.reason] ?? "That plan cannot be bought online.");
      }
      resolvedAmount = charge.amount;
      currency = charge.currency;
      sessionProductName = typeof planRow.name === "string" && planRow.name
        ? `Adverteese ${planRow.name} plan`
        : sessionProductName;
      sessionMetadata.plan_id = planId;
      sessionMetadata.billing_interval = billingInterval;
      paymentMetadata.plan_id = planId;
      paymentMetadata.billing_interval = billingInterval;
    } else if (paymentType === "featured_ad") {
      const adId = body?.adId;
      const rawDays = body?.days;
      const days = Number(rawDays);
      if (!adId || typeof adId !== "string" || adId.trim().length === 0) {
        throw new Error("Ad ID is required to purchase featured placement");
      }
      if (!Number.isInteger(days) || days <= 0 || days > 30) {
        throw new Error("Feature days must be a whole number between 1 and 30");
      }

      const { data: adRecord, error: adError } = await supabaseService
        .from("ads")
        .select("id")
        .eq("id", adId)
        .eq("user_id", user.id)
        .single();

      if (adError || !adRecord) {
        throw new Error("Ad not found or you do not have access to it");
      }

      const { data: settingsRow, error: settingsError } = await supabaseService
        .from("system_settings")
        .select("settings")
        .eq("id", 1)
        .single();

      if (settingsError) {
        throw settingsError;
      }

      const rawDailyFee = settingsRow?.settings?.featuredAdDailyFee ??
        settingsRow?.settings?.featured_ad_daily_fee;
      const dailyFee = Number(rawDailyFee ?? 0);
      if (!Number.isFinite(dailyFee) || dailyFee <= 0) {
        throw new Error(
          "Featured ad pricing has not been configured. Please contact support.",
        );
      }

      resolvedAmount = Number(new Decimal(dailyFee).mul(days).toFixed(2));
      if (
        !Number.isFinite(resolvedAmount) || resolvedAmount <= 0 ||
        resolvedAmount > 1000000
      ) {
        throw new Error("Calculated featured ad amount is invalid.");
      }

      sessionProductName = "Featured Ad Placement";
      sessionProductDescription = `Featured placement for ${days} day(s)`;
      sessionMetadata.featured_ad_id = adId;
      sessionMetadata.featured_days = String(days);
      paymentMetadata.featured_ad_id = adId;
      paymentMetadata.featured_days = days;
    } else {
      const amount = body?.amount;
      if (
        !amount || typeof amount !== "number" || amount <= 0 || amount > 1000000
      ) {
        throw new Error("Valid amount between 0 and 1,000,000 is required");
      }
      resolvedAmount = amount;
      sessionProductName = "Ad Credits Top Up";
      sessionProductDescription = `Wallet top up`;
      sessionMetadata.wallet_topup = "1";
      sessionMetadata.wallet_topup_amount = String(resolvedAmount);
      paymentMetadata.wallet_topup = true;
      paymentMetadata.wallet_topup_amount = resolvedAmount;
    }

    if (!resolvedAmount || resolvedAmount <= 0 || resolvedAmount > 1000000) {
      throw new Error("Valid amount between 0 and 1,000,000 is required");
    }

    // Initialize Stripe
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2023-10-16",
    });

    // Check if a Stripe customer record exists for this user
    const customers = await stripe.customers.list({
      email: user.email,
      limit: 1,
    });
    let customerId;

    if (customers.data.length > 0) {
      customerId = customers.data[0].id;
    } else {
      // Create new customer
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: {
          user_id: user.id,
        },
      });
      customerId = customer.id;
    }

    // Create a one-time payment session
    const successPath = paymentType === "featured_ad"
      ? "/ads/manage?session_id={CHECKOUT_SESSION_ID}"
      : paymentType === "wallet_topup"
      ? "/balance?session_id={CHECKOUT_SESSION_ID}"
      : "/payment-success?session_id={CHECKOUT_SESSION_ID}";
    const cancelPath = paymentType === "featured_ad"
      ? "/ads/manage"
      : paymentType === "wallet_topup"
      ? "/balance"
      : "/pricing";

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      line_items: [
        {
          price_data: {
            currency: currency.toLowerCase(),
            product_data: {
              name: sessionProductName,
              description: sessionProductDescription,
            },
            unit_amount: Math.round(resolvedAmount * 100),
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      success_url: validateAndSanitizeUrl(req, successPath),
      cancel_url: validateAndSanitizeUrl(req, cancelPath),
      metadata: sessionMetadata,
    });

    await supabaseService.from("payments").insert({
      user_id: user.id,
      payment_gateway: "stripe",
      gateway_payment_id: session.id,
      amount: resolvedAmount,
      currency: currency,
      status: "pending",
      metadata: { ...paymentMetadata, stripe_session_id: session.id },
    });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    logger.error("Error creating Stripe payment:", error);
    const status = error instanceof HttpError ? error.status : 500;
    const message = error instanceof Error
      ? error.message
      : "Failed to create Stripe payment";
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status,
    });
  }
});
