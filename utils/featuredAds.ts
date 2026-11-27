/**
 * How it works: Utility helpers for featured ad pricing and status computations shared across
 * dashboard views so rendering logic stays consistent and testable.
 * How to run: Import the pure functions below anywhere featured ad pricing or expiry checks are
 * needed. Unit tests live in src/tests/featured-ads.test.ts and can be executed with `npm test`.
 * Assumptions: Featured pricing is linear (price = daily fee × days) and days are whole numbers.
 * Limits: Does not handle currency conversion; callers must supply values in the desired currency.
 */
import Decimal from 'decimal.js';

export const MAX_FEATURE_DAYS = 30;

export const clampFeatureDays = (requestedDays: number): number => {
  if (!Number.isFinite(requestedDays)) {
    return 0;
  }
  const wholeDays = Math.trunc(requestedDays);
  if (wholeDays <= 0) {
    return 0;
  }
  return Math.min(wholeDays, MAX_FEATURE_DAYS);
};

export const calculateFeaturePrice = (dailyFee: number, days: number): number => {
  if (!Number.isFinite(dailyFee) || dailyFee < 0) {
    throw new Error('Daily fee must be a non-negative finite number');
  }

  const clampedDays = clampFeatureDays(days);
  if (clampedDays === 0 || dailyFee === 0) {
    return 0;
  }

  return Number(new Decimal(dailyFee).mul(clampedDays).toFixed(2));
};

export const computeFeatureExpiry = (currentExpiry: string | null, days: number, now = new Date()): string | null => {
  const clampedDays = clampFeatureDays(days);
  if (clampedDays === 0) {
    return null;
  }

  const baseDate = (() => {
    if (!currentExpiry) return new Date(now);
    const parsed = new Date(currentExpiry);
    if (Number.isNaN(parsed.getTime()) || parsed <= now) {
      return new Date(now);
    }
    return parsed;
  })();

  const expiryDate = new Date(baseDate);
  expiryDate.setDate(expiryDate.getDate() + clampedDays);
  return expiryDate.toISOString();
};

export const isFeatureActive = (featuredUntil: string | null | undefined, now = new Date()): boolean => {
  if (!featuredUntil) {
    return false;
  }
  const expiry = new Date(featuredUntil);
  if (Number.isNaN(expiry.getTime())) {
    return false;
  }
  return expiry.getTime() > now.getTime();
};

export const remainingFeatureDays = (featuredUntil: string | null | undefined, now = new Date()): number => {
  if (!isFeatureActive(featuredUntil, now)) {
    return 0;
  }
  const expiry = new Date(featuredUntil!);
  const diffMs = expiry.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
};

export interface FeaturePricingBreakdown {
  dailyFee: number;
  total: number;
  currency: string;
  converted: boolean;
}

const normalizeCurrencyCode = (value: string): string => {
  const normalized = value?.trim().toUpperCase();
  if (!normalized) {
    throw new Error('Currency code is required to derive feature pricing');
  }
  return normalized;
};

/**
 * Derives the feature pricing breakdown in the target currency, reusing the conversion helper
 * supplied by the caller so the hook/component can decide how to source FX rates. The returned
 * daily fee respects the caller's rounding strategy while the total reuses calculateFeaturePrice
 * to keep clamping logic consistent.
 */
export const deriveFeaturePricing = (
  baseDailyFee: number,
  days: number,
  baseCurrency: string,
  targetCurrency: string,
  convert: (amount: number, fromCurrency: string, toCurrency: string) => number,
): FeaturePricingBreakdown => {
  if (!Number.isFinite(baseDailyFee) || baseDailyFee < 0) {
    throw new Error('Feature daily fee must be a non-negative finite number');
  }

  const normalizedBase = normalizeCurrencyCode(baseCurrency);
  const normalizedTarget = normalizeCurrencyCode(targetCurrency);

  const identicalCurrency = normalizedBase === normalizedTarget;

  if (baseDailyFee === 0) {
    return {
      dailyFee: 0,
      total: 0,
      currency: identicalCurrency ? normalizedBase : normalizedTarget,
      converted: !identicalCurrency,
    };
  }

  if (identicalCurrency) {
    return {
      dailyFee: baseDailyFee,
      total: calculateFeaturePrice(baseDailyFee, days),
      currency: normalizedBase,
      converted: false,
    };
  }

  const convertedDailyFee = convert(baseDailyFee, normalizedBase, normalizedTarget);
  return {
    dailyFee: convertedDailyFee,
    total: calculateFeaturePrice(convertedDailyFee, days),
    currency: normalizedTarget,
    converted: true,
  };
};
