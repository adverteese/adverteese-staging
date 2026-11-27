import { describe, expect, it, vi } from 'vitest';
import { deriveFeaturePricing } from '@/utils/featuredAds';

describe('deriveFeaturePricing', () => {
  it('returns base pricing when currencies match without invoking conversion', () => {
    const convert = vi.fn();
    const result = deriveFeaturePricing(10, 3, 'usd', 'USD', convert);

    expect(convert).not.toHaveBeenCalled();
    expect(result).toEqual({ dailyFee: 10, total: 30, currency: 'USD', converted: false });
  });

  it('converts the daily fee when currencies differ', () => {
    const convert = vi.fn().mockReturnValue(15000);
    const result = deriveFeaturePricing(10, 2, 'usd', 'ngn', convert);

    expect(convert).toHaveBeenCalledWith(10, 'USD', 'NGN');
    expect(result).toEqual({ dailyFee: 15000, total: 30000, currency: 'NGN', converted: true });
  });

  it('skips conversion when the daily fee is zero but still reports target currency', () => {
    const convert = vi.fn();
    const result = deriveFeaturePricing(0, 10, 'usd', 'ngn', convert);

    expect(convert).not.toHaveBeenCalled();
    expect(result).toEqual({ dailyFee: 0, total: 0, currency: 'NGN', converted: true });
  });

  it('propagates conversion errors to the caller', () => {
    const convert = vi.fn(() => {
      throw new Error('rate missing');
    });

    expect(() => deriveFeaturePricing(5, 1, 'usd', 'gbp', convert)).toThrow('rate missing');
  });

  it('rejects negative daily fees', () => {
    const convert = vi.fn();
    expect(() => deriveFeaturePricing(-1, 3, 'usd', 'usd', convert)).toThrow(
      'Feature daily fee must be a non-negative finite number',
    );
  });

  it('requires valid currency codes', () => {
    const convert = vi.fn();
    expect(() => deriveFeaturePricing(1, 1, '', 'usd', convert)).toThrow(
      'Currency code is required to derive feature pricing',
    );
    expect(() => deriveFeaturePricing(1, 1, 'usd', '', convert)).toThrow(
      'Currency code is required to derive feature pricing',
    );
  });
});
