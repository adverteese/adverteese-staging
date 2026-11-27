import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0";
import { pickPaidSubscription } from "../_shared/subscription-renewal.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

serve(async (req) => {
  // Stripe calls this from its servers and never sends a browser "Origin", so
  // the browser-origin check must not block it. Stripe's signature (checked
  // below) is what proves the call is genuine. Only browser preflight
  // (OPTIONS) is answered by the origin helper.
  const originCheck = getCorsHeaders(req);
  if (originCheck instanceof Response && req.method === "OPTIONS") {
    return originCheck;
  }
  const corsHeaders: Record<string, string> = originCheck instanceof Response
    ? {}
    : originCheck;

  try {
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2023-10-16",
    });

    const supabaseService = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const signature = req.headers.get("stripe-signature");
    const body = await req.text();

    if (!signature) {
      throw new Error("No Stripe signature found");
    }

    // Verify webhook signature
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    if (!webhookSecret) {
      throw new Error("Stripe webhook secret not configured");
    }

    const event = stripe.webhooks.constructEvent(
      body,
      signature,
      webhookSecret,
    );
    logger.info("Webhook event received:", event.type);

    const extendFeaturedPlacement = async (
      adId: string,
      days: number,
      reference: string,
    ) => {
      if (!adId || !Number.isInteger(days) || days <= 0) {
        return;
      }

      const { data: adRecord, error: adError } = await supabaseService
        .from("ads")
        .select("featured_until")
        .eq("id", adId)
        .single();

      if (adError || !adRecord) {
        logger.error("Unable to locate ad for featured upgrade", {
          adId,
          error: adError,
        });
        return;
      }

      const now = new Date();
      let baseDate = now;
      if (adRecord.featured_until) {
        const currentExpiry = new Date(adRecord.featured_until);
        if (!Number.isNaN(currentExpiry.getTime()) && currentExpiry > now) {
          baseDate = currentExpiry;
        }
      }

      const newExpiry = new Date(baseDate);
      newExpiry.setDate(newExpiry.getDate() + days);

      const updatePayload = {
        is_featured: true,
        featured_until: newExpiry.toISOString(),
        featured_days: days,
        featured_payment_status: "completed",
        featured_payment_reference: reference,
        featured_purchased_at: new Date().toISOString(),
      } as const;

      await supabaseService.from("ads").update(updatePayload).eq("id", adId);
    };

    const ensureWalletRecord = async (userId: string) => {
      const { data: existing } = await supabaseService
        .from("ad_wallets")
        .select("id, balance, currency")
        .eq("user_id", userId)
        .maybeSingle();

      if (existing) {
        return existing;
      }

      const { data: created } = await supabaseService
        .from("ad_wallets")
        .insert({
          user_id: userId,
          balance: 0,
          currency: "USD",
        })
        .select("id, balance, currency")
        .single();

      return created;
    };

    const applyWalletTopUp = async (
      userId: string,
      amount: number,
      reference: string,
    ) => {
      if (!Number.isFinite(amount) || amount <= 0) {
        return;
      }

      const wallet = await ensureWalletRecord(userId);
      const currentBalance = Number(wallet?.balance ?? 0);
      const { data: updatedWallet } = await supabaseService
        .from("ad_wallets")
        .update({
          balance: currentBalance + amount,
          currency: "USD",
        })
        .eq("id", wallet.id)
        .select("id")
        .single();

      const walletId = updatedWallet?.id ?? wallet.id;

      await supabaseService.from("ad_wallet_transactions").insert({
        wallet_id: walletId,
        user_id: userId,
        type: "topup",
        amount,
        currency: "USD",
        description: "Stripe wallet top up",
        metadata: { reference },
      });

      await supabaseService.from("notifications").insert({
        user_id: userId,
        title: "Balance Updated",
        content: `Stripe payment successful. Added $${
          amount.toFixed(2)
        } to your balance.`,
        type: "billing",
      });
    };

    const normalizeBillingInterval = (value: unknown) =>
      value === "yearly" || value === "monthly" ? value : "monthly";

    const computeExpiryDate = (interval: "monthly" | "yearly") => {
      const expiresAt = new Date();
      if (interval === "yearly") {
        expiresAt.setFullYear(expiresAt.getFullYear() + 1);
      } else {
        expiresAt.setMonth(expiresAt.getMonth() + 1);
      }
      return expiresAt;
    };

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        logger.info("Processing checkout session:", session.id);

        // Find the payment record
        const { data: payment } = await supabaseService
          .from("payments")
          .select("*")
          .eq("gateway_payment_id", session.id)
          .single();

        if (payment && session.payment_status === "paid") {
          // Update payment status
          await supabaseService
            .from("payments")
            .update({ status: "completed" })
            .eq("id", payment.id);

          // Create or update user subscription
          const paymentType = payment.metadata?.payment_type ?? "plan_purchase";
          if (paymentType === "featured_ad") {
            const featuredAdId = payment.metadata?.featured_ad_id as
              | string
              | undefined;
            const featuredDaysRaw = payment.metadata?.featured_days;
            const featuredDays = typeof featuredDaysRaw === "number"
              ? featuredDaysRaw
              : Number.parseInt(String(featuredDaysRaw ?? "0"), 10);
            if (
              featuredAdId && Number.isInteger(featuredDays) && featuredDays > 0
            ) {
              await extendFeaturedPlacement(
                featuredAdId,
                featuredDays,
                session.id,
              );
            }
          } else if (paymentType === "wallet_topup") {
            const amount = typeof payment.amount === "number"
              ? payment.amount
              : Number(payment.metadata?.wallet_topup_amount ?? 0);
            await applyWalletTopUp(
              payment.user_id,
              Number.isFinite(amount) ? amount : 0,
              session.id,
            );
          } else {
            const planId = payment.metadata?.plan_id;
            if (planId) {
              const { data: planData } = await supabaseService
                .from("subscription_plans")
                .select("*")
                .eq("id", planId)
                .single();

              if (planData) {
                const billingInterval = normalizeBillingInterval(
                  payment.metadata?.billing_interval,
                );
                const expiresAt = computeExpiryDate(billingInterval);

                // Starts, upgrades or renews the plan in one safe database step.
                const { error: activateError } = await supabaseService.rpc(
                  "activate_subscription",
                  {
                    p_user_id: payment.user_id,
                    p_plan_id: planData.id,
                    p_billing_interval: billingInterval,
                    p_expires_at: expiresAt.toISOString(),
                  },
                );
                if (activateError) {
                  throw new Error(activateError.message);
                }

                // Create notification for user
                await supabaseService.from("notifications").insert({
                  user_id: payment.user_id,
                  title: "Subscription Activated",
                  content:
                    `Your ${planData.name} subscription has been activated successfully.`,
                  type: "subscription",
                });
              }
            }
          }
        }
        break;
      }

      case "invoice.payment_succeeded": {
        const invoice = event.data.object as Stripe.Invoice;
        logger.info("Processing invoice payment:", invoice.id);

        if (invoice.subscription) {
          // Handle subscription renewal
          const stripeSubscription = await stripe.subscriptions.retrieve(
            invoice.subscription as string,
          );

          // Find user subscription by customer email
          const customer = await stripe.customers.retrieve(
            stripeSubscription.customer as string,
          );
          if ("email" in customer && customer.email) {
            const { data: profile } = await supabaseService
              .from("profiles")
              .select("user_id")
              .eq("email", customer.email)
              .single();

            if (profile) {
              // Extend subscription
              const newExpiresAt = new Date(
                stripeSubscription.current_period_end * 1000,
              );

              // Find the client's paid plan (running, or lapsed and waiting for
              // payment). A paid invoice never lands on the temporary Free plan.
              const { data: planRows } = await supabaseService
                .from("user_subscriptions")
                .select("id, status, started_at, plan_id, billing_interval, subscription_plans ( tier )")
                .eq("user_id", profile.user_id)
                .in("status", ["active", "expired"]);
              const paidRow = pickPaidSubscription(planRows);

              if (paidRow && paidRow.status === "active") {
                await supabaseService
                  .from("user_subscriptions")
                  .update({
                    status: "active",
                    expires_at: newExpiresAt.toISOString(),
                    // A paid renewal starts a fresh AI credit period.
                    ai_credit_period_start: new Date().toISOString(),
                  })
                  .eq("id", paidRow.id);
              } else if (paidRow) {
                // Lapsed plan: payment brings it back, with its unused credits.
                const { error: reviveError } = await supabaseService.rpc(
                  "activate_subscription",
                  {
                    p_user_id: profile.user_id,
                    p_plan_id: paidRow.plan_id,
                    p_billing_interval: paidRow.billing_interval ?? "monthly",
                    p_expires_at: newExpiresAt.toISOString(),
                  },
                );
                if (reviveError) {
                  logger.error("Could not revive lapsed plan:", reviveError.message);
                }
              }

              // Create notification
              await supabaseService.from("notifications").insert({
                user_id: profile.user_id,
                title: "Subscription Renewed",
                content: "Your subscription has been renewed successfully.",
                type: "subscription",
              });
            }
          }
        }
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        logger.info("Processing failed payment:", invoice.id);

        if (invoice.subscription) {
          const stripeSubscription = await stripe.subscriptions.retrieve(
            invoice.subscription as string,
          );
          const customer = await stripe.customers.retrieve(
            stripeSubscription.customer as string,
          );

          if ("email" in customer && customer.email) {
            const { data: profile } = await supabaseService
              .from("profiles")
              .select("user_id")
              .eq("email", customer.email)
              .single();

            if (profile) {
              // Create notification about failed payment
              await supabaseService.from("notifications").insert({
                user_id: profile.user_id,
                title: "Payment Failed",
                content:
                  "Your subscription payment failed. Please update your payment method.",
                type: "payment_failed",
              });
            }
          }
        }
        break;
      }

      case "checkout.session.async_payment_failed": {
        // A payment that was started but did not go through: remind the client.
        const failedSession = event.data.object as Stripe.Checkout.Session;
        logger.info("Processing failed checkout payment:", failedSession.id);

        const { data: failedPayment } = await supabaseService
          .from("payments")
          .select("id, user_id")
          .eq("gateway_payment_id", failedSession.id)
          .maybeSingle();

        if (failedPayment?.user_id) {
          await supabaseService
            .from("payments")
            .update({ status: "failed" })
            .eq("id", failedPayment.id);
          await supabaseService.from("notifications").insert({
            user_id: failedPayment.user_id,
            title: "Payment Failed",
            content:
              "Your payment did not go through, so your plan has not changed. Please try again or use a different payment method.",
            type: "payment_failed",
          });
        }
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        logger.info("Processing subscription cancellation:", subscription.id);

        const customer = await stripe.customers.retrieve(
          subscription.customer as string,
        );
        if ("email" in customer && customer.email) {
          const { data: profile } = await supabaseService
            .from("profiles")
            .select("user_id")
            .eq("email", customer.email)
            .single();

          if (profile) {
            // Cancel user subscription
            await supabaseService
              .from("user_subscriptions")
              .update({ status: "cancelled" })
              .eq("user_id", profile.user_id);

            // Downgrade to free plan
            const { data: freePlan } = await supabaseService
              .from("subscription_plans")
              .select("id")
              .eq("tier", "free")
              .single();

            if (freePlan) {
              await supabaseService.from("user_subscriptions").insert({
                user_id: profile.user_id,
                plan_id: freePlan.id,
                status: "active",
                started_at: new Date().toISOString(),
                expires_at: null,
              });
            }

            // Create notification
            await supabaseService.from("notifications").insert({
              user_id: profile.user_id,
              title: "Subscription Cancelled",
              content: "Your subscription has been cancelled.",
              type: "subscription",
            });
          }
        }
        break;
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    logger.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
