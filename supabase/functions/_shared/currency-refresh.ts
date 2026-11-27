// Rules for refreshing the saved exchange rates. Kept separate so they can be tested.

// Currencies we keep pairs for. Rates arrive "per 1 US dollar".
export const TRACKED_CURRENCIES = ["USD", "GBP", "EUR", "NGN"] as const;

/** A rate set is only used when the pound rate is in a believable range. */
export function ratesLookSane(perUsd: Record<string, number>): boolean {
  const gbp = perUsd["GBP"];
  return typeof gbp === "number" && Number.isFinite(gbp) && gbp >= 0.4 && gbp <= 1.5;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Every pair between the tracked currencies that we have rates for. */
export function buildRatePairs(
  perUsd: Record<string, number>,
): Array<{ from_currency: string; to_currency: string; rate: number }> {
  const known: Record<string, number> = { USD: 1 };
  for (const code of TRACKED_CURRENCIES) {
    const r = perUsd[code];
    if (code !== "USD" && typeof r === "number" && Number.isFinite(r) && r > 0) known[code] = r;
  }
  const codes = Object.keys(known);
  const pairs: Array<{ from_currency: string; to_currency: string; rate: number }> = [];
  for (const from of codes) {
    for (const to of codes) {
      if (from === to) continue;
      pairs.push({ from_currency: from, to_currency: to, rate: round6(known[to] / known[from]) });
    }
  }
  return pairs;
}
