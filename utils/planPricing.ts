// Decides what a plan costs and in which currency. The server always works
// this out from the saved plan: the amount a browser sends is never trusted.
//
// UK visitors pay pounds when the plan has a pound price. Everyone else pays
// the dollar price (Stripe can show them a local-currency amount at checkout).

export interface PlanPriceRow {
  tier: string | null;
  is_active: boolean | null;
  price: number | string | null;
  price_yearly?: number | string | null;
  supports_yearly?: boolean | null;
  price_gbp?: number | string | null;
  price_yearly_gbp?: number | string | null;
}

export type PlanChargeResult =
  | { ok: true; amount: number; currency: "USD" | "GBP" }
  | { ok: false; reason: "inactive" | "free" | "contact_us" | "yearly_unavailable" | "no_price" };

const positive = (value: unknown): number | null => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function resolvePlanCharge(
  plan: PlanPriceRow,
  interval: "monthly" | "yearly",
  viewerCountry: string | null | undefined,
): PlanChargeResult {
  const tier = String(plan.tier ?? "").trim().toLowerCase();
  if (plan.is_active === false) return { ok: false, reason: "inactive" };
  if (tier === "free") return { ok: false, reason: "free" };
  if (tier === "enterprise") return { ok: false, reason: "contact_us" };
  if (interval === "yearly" && plan.supports_yearly === false) {
    return { ok: false, reason: "yearly_unavailable" };
  }

  const usdMonthly = positive(plan.price);
  const usdYearly = positive(plan.price_yearly) ?? (usdMonthly ? round2(usdMonthly * 12) : null);
  const gbpMonthly = positive(plan.price_gbp);
  const gbpYearly = positive(plan.price_yearly_gbp) ?? (gbpMonthly ? round2(gbpMonthly * 12) : null);
  const isUk = String(viewerCountry ?? "").trim().toUpperCase() === "GB";

  if (isUk) {
    const gbp = interval === "yearly" ? gbpYearly : gbpMonthly;
    if (gbp) return { ok: true, amount: gbp, currency: "GBP" };
  }
  const usd = interval === "yearly" ? usdYearly : usdMonthly;
  if (usd) return { ok: true, amount: usd, currency: "USD" };
  return { ok: false, reason: "no_price" };
}
