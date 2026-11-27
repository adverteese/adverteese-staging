/**
 * How it works: Houses pure currency math helpers shared between hooks and UI logic. Keeps Decimal
 * configuration and rounding rules in one place so consumers can perform consistent conversions and
 * formatting without depending on Supabase or React-specific code.
 * How to run: Import the exported helpers (`convertWithRate`, `formatCurrency`,
 * `CurrencyRateNotFoundError`) in any module needing deterministic currency math.
 * Assumptions: Decimal.js is available and consumers supply rates expressed as decimal
 * multipliers.
 * Limits: Does not fetch conversion rates or apply locale-specific currency symbol overrides
 * beyond a fixed mapping for the supported currencies.
 */
import Decimal from 'decimal.js';

Decimal.set({ rounding: Decimal.ROUND_HALF_UP });

export class CurrencyRateNotFoundError extends Error {
  constructor(from: string, to: string) {
    super(`No rate found for ${from} to ${to}`);
    this.name = 'CurrencyRateNotFoundError';
  }
}

const roundToCurrency = (value: Decimal, currency: string): Decimal => {
  const normalized = currency.trim().toUpperCase();
  const decimals = normalized === 'NGN' ? 0 : 2;
  return value.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
};

export const convertWithRate = (amount: number, rate: number, toCurrency: string): number => {
  const result = new Decimal(amount).mul(new Decimal(rate));
  return Number(roundToCurrency(result, toCurrency));
};

export const formatCurrency = (amount: number, currency: string): string => {
  const symbols = {
    USD: '$',
    GBP: '£',
    NGN: '₦',
  } as const;

  const normalized = currency.trim().toUpperCase();
  const symbol = symbols[normalized as keyof typeof symbols] || normalized;
  const decimals = normalized === 'NGN' ? 0 : 2;
  const rounded = roundToCurrency(new Decimal(amount), normalized);

  return `${symbol}${Number(rounded).toLocaleString(normalized === 'NGN' ? 'en-NG' : 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
};
