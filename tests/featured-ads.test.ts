import { describe, expect, it } from 'vitest';
import {
  MAX_FEATURE_DAYS,
  calculateFeaturePrice,
  clampFeatureDays,
  computeFeatureExpiry,
  isFeatureActive,
  remainingFeatureDays,
} from '@/utils/featuredAds';

describe('featured ads utilities', () => {
  it('clamps requested days to the configured maximum', () => {
    expect(clampFeatureDays(0)).toBe(0);
    expect(clampFeatureDays(-5)).toBe(0);
    expect(clampFeatureDays(5.8)).toBe(5);
    expect(clampFeatureDays(MAX_FEATURE_DAYS + 10)).toBe(MAX_FEATURE_DAYS);
  });

  it('calculates price deterministically using Decimal arithmetic', () => {
    expect(calculateFeaturePrice(10, 3)).toBe(30);
    expect(calculateFeaturePrice(7.25, 2)).toBe(14.5);
    expect(() => calculateFeaturePrice(Number.NaN, 2)).toThrow();
    expect(calculateFeaturePrice(0, 10)).toBe(0);
    expect(calculateFeaturePrice(12.5, 0)).toBe(0);
  });

  it('computes feature expiry relative to current or existing expiry', () => {
    const now = new Date('2024-01-01T00:00:00.000Z');
    const expiry = computeFeatureExpiry(null, 5, now);
    expect(expiry).toBe('2024-01-06T00:00:00.000Z');

    const futureExpiry = computeFeatureExpiry('2024-01-10T00:00:00.000Z', 2, now);
    expect(futureExpiry).toBe('2024-01-12T00:00:00.000Z');

    const pastExpiry = computeFeatureExpiry('2023-12-30T00:00:00.000Z', 3, now);
    expect(pastExpiry).toBe('2024-01-04T00:00:00.000Z');
  });

  it('tracks active feature windows and remaining days', () => {
    const now = new Date('2024-01-01T00:00:00.000Z');
    expect(isFeatureActive(null, now)).toBe(false);
    expect(isFeatureActive('invalid', now)).toBe(false);

    const activeExpiry = '2024-01-03T00:00:00.000Z';
    expect(isFeatureActive(activeExpiry, now)).toBe(true);
    expect(remainingFeatureDays(activeExpiry, now)).toBe(2);

    const expired = '2023-12-31T00:00:00.000Z';
    expect(isFeatureActive(expired, now)).toBe(false);
    expect(remainingFeatureDays(expired, now)).toBe(0);
  });
});
