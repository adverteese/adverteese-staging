/**
 * How it works: Derives the featured-ad pricing breakdown shown in Manage Ads by converting
 * system-configured base pricing into the viewer's preferred currency when rates are available.
 * How to run: Import `deriveFeaturePricingBreakdown` and pass the base amounts, currencies, and
 * an exchange-rate snapshot to receive display-ready totals and user messaging.
 * Assumptions: Featured pricing is provided as finite numbers denominated in the system currency
 * and conversion rates represent direct pairs between ISO currency codes.
 * Limits: No network I/O — callers must provide rates and handle refresh cadence separately.
 */
import {
  convertAmountWithRates,
  CurrencyRateNotFoundError,
  type CurrencyRateLike,
} from '@/utils/currencyConversion';

const normalizeCurrency = (value: string): string => value.trim().toUpperCase();

export interface FeaturePricingInput {
  dailyFeeBase: number;
  totalBase: number;
  systemCurrency: string;
  preferredCurrency: string;
  rates?: CurrencyRateLike[] | null;
  conversionLoading: boolean;
}

export interface FeaturePricingBreakdown {
  daily: number;
  total: number;
  currency: string;
  /**
   * Currency the system stores featured pricing in. Useful for explaining fallbacks when
   * conversion cannot happen.
   */
  baseCurrency: string;
  notice: string | null;
  converted: boolean;
}

const buildBaseBreakdown = (
  dailyFeeBase: number,
  totalBase: number,
  systemCurrency: string,
): FeaturePricingBreakdown => {
  const safeCurrency = normalizeCurrency(systemCurrency || 'USD') || 'USD';
  const safeDaily = Number.isFinite(dailyFeeBase) ? dailyFeeBase : 0;
  const safeTotal = Number.isFinite(totalBase) ? totalBase : 0;

  return {
    daily: safeDaily,
    total: safeTotal,
    currency: safeCurrency,
    baseCurrency: safeCurrency,
    notice: null,
    converted: false,
  };
};

export const deriveFeaturePricingBreakdown = ({
  dailyFeeBase,
  totalBase,
  systemCurrency,
  preferredCurrency,
  rates,
  conversionLoading,
}: FeaturePricingInput): FeaturePricingBreakdown => {
  const base = buildBaseBreakdown(dailyFeeBase, totalBase, systemCurrency);
  const desiredCurrency = normalizeCurrency(preferredCurrency || '');
  const safeRates = Array.isArray(rates) ? rates : [];

  if (!Number.isFinite(dailyFeeBase) || dailyFeeBase <= 0) {
    return base;
  }

  if (!desiredCurrency || desiredCurrency === base.currency) {
    return base;
  }

  if (conversionLoading) {
    return {
      ...base,
      notice: `Conversion rates are still loading. Showing ${base.currency} pricing for now.`,
    };
  }

  try {
    const convertedDaily = convertAmountWithRates(
      dailyFeeBase,
      base.currency,
      desiredCurrency,
      safeRates,
    );
    const convertedTotal = convertAmountWithRates(
      totalBase,
      base.currency,
      desiredCurrency,
      safeRates,
    );

    if (!Number.isFinite(convertedDaily) || !Number.isFinite(convertedTotal)) {
      throw new Error('Converted pricing produced a non-finite value');
    }

    return {
      daily: convertedDaily,
      total: convertedTotal,
      currency: desiredCurrency,
      baseCurrency: base.currency,
      notice: null,
      converted: true,
    };
  } catch (error) {
    const message =
      error instanceof CurrencyRateNotFoundError
        ? `No conversion rate available for ${base.currency} → ${desiredCurrency}. Showing ${base.currency} pricing.`
        : 'Unable to convert pricing right now. Showing base currency amounts.';

    return {
      ...base,
      notice: message,
      converted: false,
    };
  }
};

export const __TESTING__ = {
  buildBaseBreakdown,
};
