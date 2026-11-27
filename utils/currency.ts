export interface PlanWithCurrencies {
  price: number;
  currency: string;
  [key: string]: unknown;
}
/**
 * Get a plan price in the specified currency.
 * Looks for a precomputed `currency_<code>` field on the plan and falls back to
 * the plan's base price when the currencies match. If no matching field exists
 * and currencies differ, `null` is returned.
 */
export const getPlanPriceForCurrency = (
  plan: PlanWithCurrencies,
  targetCurrency: string,
): number | null => {
  const priceValue =
    typeof plan?.price === 'number' ? plan.price : Number(plan?.price ?? NaN);
  if (!plan || !targetCurrency) {
    return Number.isFinite(priceValue) ? priceValue : null;
  }

  const normalizedTarget = targetCurrency.trim().toUpperCase();
  const key = `currency_${normalizedTarget.toLowerCase()}`;
  const direct = plan[key];

  if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
  if (typeof direct === 'string' && direct.length) {
    const parsed = Number(direct);
    if (Number.isFinite(parsed)) return parsed;
  }

  const baseCurrency =
    typeof plan.currency === 'string' ? plan.currency.trim().toUpperCase() : '';

  if (baseCurrency && baseCurrency === normalizedTarget) {
    return Number.isFinite(priceValue) ? priceValue : null;
  }

  return null;
};

export default getPlanPriceForCurrency;
