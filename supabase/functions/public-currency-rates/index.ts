// Public (no sign-in) exchange rates per 1 US dollar, for price ESTIMATES
// on the pricing page. Estimates only: the real charge is made by Stripe.
// Cached for 6 hours. Falls back to the currency_rates table, then to an
// empty list (the page then simply shows dollars).
import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { parseRatesPayload } from "../_shared/currency-rates.ts";

const RATES_URL = "https://api.frankfurter.dev/v2/rates?base=usd";
const CACHE_MS = 6 * 60 * 60 * 1000;
let cache: { at: number; rates: Record<string, number>; source: string } | null = null;

async function loadRates(): Promise<{ rates: Record<string, number>; source: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(RATES_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (response.ok) {
      const rates = parseRatesPayload(await response.json());
      if (Object.keys(rates).length > 0) return { rates, source: "frankfurter" };
    }
  } catch (error) {
    logger.warn("public-currency-rates: live fetch failed", error instanceof Error ? error.message : String(error));
  }
  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (url && key) {
      const admin = createClient(url, key, { auth: { persistSession: false } });
      const { data } = await admin
        .from("currency_rates")
        .select("to_currency, rate")
        .eq("from_currency", "USD");
      const rates: Record<string, number> = {};
      for (const row of data ?? []) {
        const r = Number((row as { rate: unknown }).rate);
        const c = String((row as { to_currency: unknown }).to_currency ?? "").toUpperCase();
        if (/^[A-Z]{3}$/.test(c) && Number.isFinite(r) && r > 0) rates[c] = r;
      }
      if (Object.keys(rates).length > 0) return { rates, source: "table" };
    }
  } catch (_error) {
    // fall through
  }
  return { rates: {}, source: "none" };
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    const loaded = await loadRates();
    // Keep serving an older good copy rather than replacing it with nothing.
    if (Object.keys(loaded.rates).length > 0 || !cache) {
      cache = { at: Date.now(), ...loaded };
    }
  }
  return new Response(
    JSON.stringify({
      base: "USD",
      rates: cache.rates,
      source: cache.source,
      asOf: new Date(cache.at).toISOString(),
    }),
    { headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } },
  );
});
