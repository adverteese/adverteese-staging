/**
 * How it works: Provides deterministic currency conversion helpers that operate on cached
 * exchange-rate snapshots. Intended for UI layers that need to display pricing in a user's
 * preferred currency without duplicating conversion logic.
 * How to run: Import `convertAmountWithRates` anywhere you have an array of currency rates and
 * need to convert an amount between two ISO currency codes.
 * Assumptions: Rates are direct (no triangular arbitrage) and amounts are expressed as finite
 * numbers in major currency units.
 * Limits: Does not fetch rates or handle historical conversions—callers must supply up-to-date
 * values and manage fallbacks when a rate is missing.
 */
import { convertWithRate, CurrencyRateNotFoundError } from '@/utils/currencyMath';

export interface CurrencyRateLike {
  from_currency: string;
  to_currency: string;
  rate: number;
}

const normalizeCurrency = (value: string | undefined | null): string =>
  typeof value === 'string' ? value.trim().toUpperCase() : '';

export const convertAmountWithRates = (
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rates: CurrencyRateLike[],
): number => {
  if (!Number.isFinite(amount)) {
    throw new Error('Amount must be a finite number for conversion');
  }

  const source = normalizeCurrency(fromCurrency);
  const target = normalizeCurrency(toCurrency);

  if (!source || !target) {
    throw new Error('Both source and target currencies are required for conversion');
  }

  if (source === target) {
    return convertWithRate(amount, 1, target);
  }

  const rate = rates.find(
    (entry) =>
      normalizeCurrency(entry.from_currency) === source &&
      normalizeCurrency(entry.to_currency) === target,
  );

  if (!rate) {
    throw new CurrencyRateNotFoundError(source, target);
  }

  return convertWithRate(amount, rate.rate, target);
};

export { CurrencyRateNotFoundError };
