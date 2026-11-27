import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";

const CRON_AUTH_HEADER = "x-cron-key";
const CRON_QUERY_PARAM = "cron_secret";
const DEFAULT_BATCH_LIMIT = 100;
const MAX_BATCH_LIMIT = 500;

class HttpError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

interface WalletRecord {
  id: string;
  balance: number | null;
  currency: string | null;
}

type PaymentRecord = {
  id: string;
  user_id: string;
  amount: number | null;
  gateway_payment_id: string | null;
  payment_gateway: string | null;
  metadata: Record<string, unknown> | null;
};

type InvocationScope =
  | { mode: "all" }
  | { mode: "user"; userId: string };

function readHeader(headers: Headers, name: string): string | null {
  const target = name.toLowerCase();
  for (const [key, value] of headers.entries()) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return null;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

function parseBatchLimit(raw: string | null): number {
  const parsed = Number(raw ?? "");
  if (!Number.isFinite(parsed)) return DEFAULT_BATCH_LIMIT;
  return Math.max(1, Math.min(MAX_BATCH_LIMIT, Math.trunc(parsed)));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function normalizeBillingInterval(value: unknown): "monthly" | "yearly" {
  return value === "yearly" || value === "monthly" ? value : "monthly";
}

async function resolveInvocationScope(
  req: Request,
  supabaseUrl: string,
  supabaseService: SupabaseClient,
  serviceRoleKey: string,
): Promise<InvocationScope> {
  const authHeader = req.headers.get("Authorization") ??
    req.headers.get("authorization") ??
    "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  const isServiceRoleToken = Boolean(serviceRoleKey) &&
    token === serviceRoleKey;

  const cronSecret = Deno.env.get("VERIFY_PAYMENT_STATUS_CRON_SECRET") ??
    Deno.env.get("PAYMENT_VERIFY_CRON_SECRET") ??
    "";
  const cronHeaderValue = readHeader(req.headers, CRON_AUTH_HEADER);
  const cronQueryValue = new URL(req.url).searchParams.get(CRON_QUERY_PARAM);
  const isCronAuthorized = Boolean(cronSecret) &&
    (cronHeaderValue === cronSecret || cronQueryValue === cronSecret);

  if (isServiceRoleToken || isCronAuthorized) {
    return { mode: "all" };
  }

  if (!token) {
    throw new HttpError("Unauthorized", 401);
  }

  const { data: userData, error: userError } = await supabaseService.auth.getUser(token);
  if (!userError && userData.user) {
    return { mode: "user", userId: userData.user.id };
  }

  // Fallback for environments where service-role keyed auth.getUser(token)
  // rejects a valid user JWT.
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (anonKey) {
    const supabaseAuth = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false },
    });
    const { data: anonUserData, error: anonUserError } = await supabaseAuth.auth
      .getUser(token);
    if (!anonUserError && anonUserData.user) {
      return { mode: "user", userId: anonUserData.user.id };
    }
  }

  throw new HttpError("Unauthorized", 401);
}

async function createOrUpdateSubscription(
  supabaseService: SupabaseClient,
  userId: string,
  planId: string,
  billingInterval: "monthly" | "yearly",
) {
  const computeExpiryDate = () => {
    const expiresAt = new Date();
    if (billingInterval === "yearly") {
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    } else {
      expiresAt.setMonth(expiresAt.getMonth() + 1);
    }
    return expiresAt;
  };

  const { data: planData } = await supabaseService
    .from("subscription_plans")
    .select("id")
    .eq("id", planId)
    .maybeSingle();

  if (planData) {
    // One safe database step: renews a lapsed plan (bringing back its unused
    // credits), upgrades an active one, or starts a new one.
    const { error: activateError } = await supabaseService.rpc(
      "activate_subscription",
      {
        p_user_id: userId,
        p_plan_id: planData.id,
        p_billing_interval: billingInterval,
        p_expires_at: computeExpiryDate().toISOString(),
      },
    );
    if (activateError) {
      throw new Error(activateError.message);
    }
  }
}

async function ensureWalletRecord(
  supabaseService: SupabaseClient,
  userId: string,
): Promise<WalletRecord> {
  const { data: existing, error: existingError } = await supabaseService
    .from("ad_wallets")
    .select("id, balance, currency")
    .eq("user_id", userId)
    .maybeSingle();

  if (existingError) {
    throw new Error(existingError.message);
  }

  if (existing) {
    return existing as WalletRecord;
  }

  const { data: created, error: createError } = await supabaseService
    .from("ad_wallets")
    .insert({
      user_id: userId,
      balance: 0,
      currency: "USD",
    })
    .select("id, balance, currency")
    .single();

  if (createError || !created) {
    throw new Error(createError?.message || "Failed to create wallet");
  }

  return created as WalletRecord;
}

async function applyWalletTopUp(
  supabaseService: SupabaseClient,
  userId: string,
  amount: number,
  reference: string,
) {
  if (!Number.isFinite(amount) || amount <= 0) {
    return;
  }

  const { data: existingTransaction, error: existingTransactionError } =
    await supabaseService
      .from("ad_wallet_transactions")
      .select("id")
      .eq("user_id", userId)
      .eq("type", "topup")
      .eq("metadata->>reference", reference)
      .maybeSingle();

  if (existingTransactionError) {
    throw new Error(existingTransactionError.message);
  }

  if (existingTransaction) {
    return;
  }

  const wallet = await ensureWalletRecord(supabaseService, userId);
  const currentBalance = Number(wallet.balance ?? 0);
  const { data: updatedWallet, error: updateWalletError } =
    await supabaseService
      .from("ad_wallets")
      .update({
        balance: currentBalance + amount,
        currency: "USD",
      })
      .eq("id", wallet.id)
      .select("id")
      .single();

  if (updateWalletError) {
    throw new Error(updateWalletError.message);
  }

  const walletId = updatedWallet?.id ?? wallet.id;

  const { error: transactionError } = await supabaseService
    .from("ad_wallet_transactions")
    .insert({
      wallet_id: walletId,
      user_id: userId,
      type: "topup",
      amount,
      currency: "USD",
      description: "Stripe wallet top up",
      metadata: { reference },
    });

  if (transactionError) {
    throw new Error(transactionError.message);
  }
}

async function extendFeaturedPlacement(
  supabaseService: SupabaseClient,
  adId: string,
  days: number,
  reference: string,
) {
  if (!adId || !Number.isInteger(days) || days <= 0) {
    return;
  }

  const { data: adRecord, error: adError } = await supabaseService
    .from("ads")
    .select("featured_until, featured_payment_reference")
    .eq("id", adId)
    .maybeSingle();

  if (adError || !adRecord) {
    throw new Error(adError?.message || "Ad not found");
  }

  if (adRecord.featured_payment_reference === reference) {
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

  const { error: updateError } = await supabaseService
    .from("ads")
    .update({
      is_featured: true,
      featured_until: newExpiry.toISOString(),
      featured_days: days,
      featured_payment_status: "completed",
      featured_payment_reference: reference,
      featured_purchased_at: new Date().toISOString(),
    })
    .eq("id", adId);

  if (updateError) {
    throw new Error(updateError.message);
  }
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      throw new HttpError("Service misconfigured", 500);
    }

    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
    if (!stripeSecretKey) {
      throw new HttpError("Stripe configuration missing", 500);
    }

    const supabaseService: SupabaseClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      { auth: { persistSession: false } },
    );

    const stripe = new Stripe(stripeSecretKey, {
      apiVersion: "2023-10-16",
    });

    const scope = await resolveInvocationScope(
      req,
      supabaseUrl,
      supabaseService,
      serviceRoleKey,
    );
    const queryLimit = parseBatchLimit(
      new URL(req.url).searchParams.get("limit"),
    );

    let paymentsQuery = supabaseService
      .from("payments")
      .select("*")
      .eq("status", "pending")
      .eq("payment_gateway", "stripe")
      .not("gateway_payment_id", "is", null)
      .order("created_at", { ascending: true })
      .limit(queryLimit);

    if (scope.mode === "user") {
      paymentsQuery = paymentsQuery.eq("user_id", scope.userId);
    }

    const { data: payments, error: paymentsError } = await paymentsQuery;

    if (paymentsError) throw paymentsError;

    const paymentRows = ((payments ?? []) as unknown[]).map((row) =>
      row as PaymentRecord
    );
    let completedCount = 0;
    let failedCount = 0;
    let unchangedCount = 0;
    let skippedAlreadyProcessedCount = 0;
    let errorCount = 0;

    for (const payment of paymentRows) {
      const gatewayPaymentId = payment.gateway_payment_id;
      if (!gatewayPaymentId || payment.payment_gateway !== "stripe") {
        unchangedCount += 1;
        continue;
      }

      try {
        const session = await stripe.checkout.sessions.retrieve(
          gatewayPaymentId,
        );
        const paymentMetadata = asRecord(payment.metadata);

        if (session.payment_status === "paid") {
          const { data: transitioned, error: transitionError } =
            await supabaseService
              .from("payments")
              .update({ status: "completed" })
              .eq("id", payment.id)
              .eq("status", "pending")
              .select("id")
              .maybeSingle();

          if (transitionError) throw transitionError;

          if (!transitioned) {
            skippedAlreadyProcessedCount += 1;
            continue;
          }

          const paymentType = typeof paymentMetadata?.payment_type === "string"
            ? paymentMetadata.payment_type
            : "plan_purchase";

          if (paymentType === "featured_ad") {
            const featuredAdId = typeof paymentMetadata?.featured_ad_id ===
                "string"
              ? paymentMetadata.featured_ad_id
              : null;
            const featuredDaysRaw = paymentMetadata?.featured_days;
            const featuredDays = typeof featuredDaysRaw === "number"
              ? featuredDaysRaw
              : Number.parseInt(String(featuredDaysRaw ?? "0"), 10);

            if (
              featuredAdId && Number.isInteger(featuredDays) && featuredDays > 0
            ) {
              await extendFeaturedPlacement(
                supabaseService,
                featuredAdId,
                featuredDays,
                session.id,
              );
            }
          } else if (paymentType === "wallet_topup") {
            const amount = typeof payment.amount === "number"
              ? payment.amount
              : Number(paymentMetadata?.wallet_topup_amount ?? 0);
            await applyWalletTopUp(
              supabaseService,
              payment.user_id,
              Number.isFinite(amount) ? amount : 0,
              session.id,
            );
          } else {
            const planId = typeof paymentMetadata?.plan_id === "string"
              ? paymentMetadata.plan_id
              : null;
            if (planId) {
              await createOrUpdateSubscription(
                supabaseService,
                payment.user_id,
                planId,
                normalizeBillingInterval(paymentMetadata?.billing_interval),
              );
            }
          }

          completedCount += 1;
          continue;
        }

        if (session.status === "expired") {
          const { data: transitioned, error: transitionError } =
            await supabaseService
              .from("payments")
              .update({ status: "failed" })
              .eq("id", payment.id)
              .eq("status", "pending")
              .select("id")
              .maybeSingle();

          if (transitionError) throw transitionError;

          if (transitioned) {
            failedCount += 1;
          } else {
            skippedAlreadyProcessedCount += 1;
          }
          continue;
        }

        unchangedCount += 1;
      } catch (error) {
        errorCount += 1;
        logger.error("Error checking Stripe payment status", {
          paymentId: payment.id,
          gatewayPaymentId: payment.gateway_payment_id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return jsonResponse(
      {
        mode: scope.mode,
        processed: paymentRows.length,
        completed: completedCount,
        failed: failedCount,
        unchanged: unchangedCount,
        skippedAlreadyProcessed: skippedAlreadyProcessedCount,
        errors: errorCount,
        message:
          `Processed ${paymentRows.length} pending Stripe payment(s): completed ${completedCount}, failed ${failedCount}, unchanged ${unchangedCount}.`,
      },
      200,
      corsHeaders,
    );
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const message = error instanceof Error ? error.message : "Unexpected error";
    logger.error("verify-payment-status failed", { status, message });
    return jsonResponse({ error: message }, status, corsHeaders);
  }
});
