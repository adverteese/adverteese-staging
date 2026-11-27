import { describe, it, expect } from 'vitest';
import { getPlanPriceForCurrency } from '@/utils/currency';

describe('getPlanPriceForCurrency', () => {
  const plan = {
    price: 10,
    currency: 'USD',
  };

  it('returns USD price when target is USD', () => {
    const price = getPlanPriceForCurrency(plan, 'USD');
    expect(price).toBe(10);
  });

  it('returns null when currency field is missing', () => {
    const minimalPlan = { price: 10, currency: 'USD' };
    const price = getPlanPriceForCurrency(minimalPlan, 'GBP');
    expect(price).toBeNull();
  });
});
