// Refreshes the saved exchange rates from a public rate service, so the daily
// dollar-price job always has a recent rate. Run once a day (Supabase Cron >
// Edge Function, early morning, before the price job at 03:15).
// Only the backend key can call it. If the service is down or a rate looks
// wrong, nothing is changed and the last good rates stay in place.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import logger from "../_shared/logger.ts";
import { parseRatesPayload } from "../_shared/currency-rates.ts";
import { buildRatePairs, ratesLookSane } from "../_shared/currency-refresh.ts";

const RATES_URL = "https://api.frankfurter.dev/v2/rates?base=usd";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!serviceKey || token !== serviceKey) {
    return json(401, { error: "Unauthorized" });
  }

  let rates: Record<string, number> = {};
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(RATES_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) throw new Error(`Rate service answered ${response.status}`);
    rates = parseRatesPayload(await response.json());
  } catch (error) {
    logger.error("update-currency-rates: fetch failed", error instanceof Error ? error.message : String(error));
    return json(502, { success: false, error: "Could not reach the rate service. Rates unchanged." });
  }

  if (!ratesLookSane(rates)) {
    logger.error("update-currency-rates: rates failed the sanity check");
    return json(502, { success: false, error: "Rates looked wrong. Rates unchanged." });
  }

  const nowIso = new Date().toISOString();
  const pairs = buildRatePairs(rates).map((pair) => ({ ...pair, updated_at: nowIso }));
  if (pairs.length === 0) {
    return json(502, { success: false, error: "No usable rates. Rates unchanged." });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey, {
    auth: { persistSession: false },
  });
  const { error } = await admin
    .from("currency_rates")
    .upsert(pairs, { onConflict: "from_currency,to_currency" });
  if (error) {
    logger.error("update-currency-rates: save failed", error.message);
    return json(500, { success: false, error: "Could not save rates" });
  }

  logger.info(`update-currency-rates: saved ${pairs.length} rates`);
  return json(200, { success: true, saved: pairs.length, updated_at: nowIso });
});
