import { describe, expect, it } from 'vitest';
import { deriveFeaturePricingBreakdown } from '@/utils/featurePricing';

describe('deriveFeaturePricingBreakdown', () => {
  const baseInput = {
    dailyFeeBase: 10,
    totalBase: 30,
    systemCurrency: 'USD',
    preferredCurrency: 'NGN',
    conversionLoading: false,
  } as const;

  const rates = [
    { from_currency: 'USD', to_currency: 'NGN', rate: 1000 },
    { from_currency: 'USD', to_currency: 'EUR', rate: 0.9 },
  ];

  it('returns base breakdown when amount is invalid', () => {
    const result = deriveFeaturePricingBreakdown({
      ...baseInput,
      dailyFeeBase: 0,
      rates,
    });

    expect(result).toMatchObject({
      daily: 0,
      total: baseInput.totalBase,
      currency: 'USD',
      baseCurrency: 'USD',
      converted: false,
    });
  });

  it('returns base breakdown when preferred currency matches system currency', () => {
    const result = deriveFeaturePricingBreakdown({
      ...baseInput,
      preferredCurrency: 'usd',
      rates,
    });

    expect(result).toEqual({
      daily: baseInput.dailyFeeBase,
      total: baseInput.totalBase,
      currency: 'USD',
      baseCurrency: 'USD',
      notice: null,
      converted: false,
    });
  });

  it('converts amounts when rate exists', () => {
    const result = deriveFeaturePricingBreakdown({
      ...baseInput,
      rates,
    });

    expect(result.converted).toBe(true);
    expect(result.currency).toBe('NGN');
    expect(result.baseCurrency).toBe('USD');
    expect(result.daily).toBe(10000);
    expect(result.total).toBe(30000);
    expect(result.notice).toBeNull();
  });

  it('falls back to base currency with descriptive notice when rate missing', () => {
    const result = deriveFeaturePricingBreakdown({
      ...baseInput,
      rates: [],
    });

    expect(result.converted).toBe(false);
    expect(result.currency).toBe('USD');
    expect(result.baseCurrency).toBe('USD');
    expect(result.notice).toContain('No conversion rate available');
  });

  it('falls back when conversion is still loading', () => {
    const result = deriveFeaturePricingBreakdown({
      ...baseInput,
      conversionLoading: true,
      rates,
    });

    expect(result.converted).toBe(false);
    expect(result.currency).toBe('USD');
    expect(result.baseCurrency).toBe('USD');
    expect(result.notice).toContain('loading');
  });

  it('falls back with generic notice for unexpected errors', () => {
    const throwingRates = [
      {
        from_currency: 'USD',
        to_currency: 'NGN',
        rate: Number.NaN,
      },
    ];

    const result = deriveFeaturePricingBreakdown({
      ...baseInput,
      rates: throwingRates,
    });

    expect(result.converted).toBe(false);
    expect(result.currency).toBe('USD');
    expect(result.notice).toBe('Unable to convert pricing right now. Showing base currency amounts.');
  });

  it('handles undefined rates by treating them as empty', () => {
    const result = deriveFeaturePricingBreakdown({
      ...baseInput,
      rates: undefined,
    });

    expect(result.converted).toBe(false);
    expect(result.currency).toBe('USD');
    expect(result.baseCurrency).toBe('USD');
    expect(result.notice).toContain('No conversion rate available');
  });
});
