/**
 * How it works: Utility helpers that normalize a user's preferred currency and map that currency
 * to the correct payment gateway edge function. Meant to centralize the decision logic so UI
 * components remain focused on presentation while still enforcing gateway availability checks.
 * How to run: Import the helpers where payment routing is required (e.g. manage ads, pricing).
 * Assumptions: Stripe handles all supported transactions. Environment flags such as stripeEnabled correctly reflect
 * gateway availability.
 * Limits: Additional gateways will require extending
 * the selection logic and the associated tests.
 */

export type PaymentGatewayFunction = 'create-stripe-payment';

interface GatewayConfig {
  stripeEnabled: boolean;
}

/**
 * Normalizes a user's preferred currency while providing a deterministic fallback.
 */
export const resolveCurrencyPreference = (
  preferredCurrency?: string | null,
  fallbackCurrency?: string | null,
): string => {
  const normalize = (value?: string | null) =>
    typeof value === 'string' ? value.trim().toUpperCase() : '';

  const preferred = normalize(preferredCurrency);
  if (preferred) {
    return preferred;
  }

  const fallback = normalize(fallbackCurrency);
  if (fallback) {
    return fallback;
  }

  return 'USD';
};

/**
 * Selects the correct payment gateway edge function for a given currency.
 *
 * Throws a descriptive error if the required gateway is disabled, allowing callers to surface
 * actionable feedback to users while preventing silent fallbacks to unsupported providers.
 */
export const selectGatewayForCurrency = (
  currency: string,
  { stripeEnabled }: GatewayConfig,
): PaymentGatewayFunction => {
  if (!stripeEnabled) {
    throw new Error('Stripe is not enabled for payments.');
  }

  return 'create-stripe-payment';
};
