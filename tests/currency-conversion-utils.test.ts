import { describe, it, expect } from 'vitest';

import { convertAmountWithRates, CurrencyRateNotFoundError } from '@/utils/currencyConversion';

const sampleRates = [
  { from_currency: 'USD', to_currency: 'NGN', rate: 1500 },
  { from_currency: 'USD', to_currency: 'GBP', rate: 0.8 },
  { from_currency: 'GBP', to_currency: 'USD', rate: 1.25 },
];

describe('convertAmountWithRates', () => {
  it('converts using a matching rate', () => {
    const result = convertAmountWithRates(10, 'USD', 'NGN', sampleRates);
    expect(result).toBe(15000);
  });

  it('handles identical source and target currencies with rounding', () => {
    const result = convertAmountWithRates(1.005, 'usd', 'USD', sampleRates);
    expect(result).toBe(1.01);
  });

  it('normalizes currency codes when searching for a rate', () => {
    const result = convertAmountWithRates(10, ' gbp ', 'usd', sampleRates);
    expect(result).toBe(12.5);
  });

  it('throws a CurrencyRateNotFoundError when a rate is missing', () => {
    expect(() => convertAmountWithRates(10, 'USD', 'EUR', sampleRates)).toThrow(
      CurrencyRateNotFoundError,
    );
  });

  it('throws when provided an invalid amount', () => {
    expect(() => convertAmountWithRates(Number.NaN, 'USD', 'NGN', sampleRates)).toThrow(
      'Amount must be a finite number for conversion',
    );
  });
});
