import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    channel: vi.fn().mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn(),
    }),
    removeChannel: vi.fn(),
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      upsert: vi.fn(),
    }),
  },
}));

import { convertWithRate, formatCurrency } from '@/hooks/useCurrencyConverter';

describe('useCurrencyConverter precision', () => {
  it('handles floating point precision', () => {
    const result = convertWithRate(0.1, 0.2, 'USD');
    expect(result).toBe(0.02);
  });

  it('rounds half up for USD', () => {
    const result = convertWithRate(1.005, 1, 'USD');
    expect(result).toBe(1.01);
  });

  it('rounds half up for NGN with zero decimals', () => {
    const result = convertWithRate(1000.5, 1, 'NGN');
    expect(result).toBe(1001);
  });

  it('formats USD correctly', () => {
    expect(formatCurrency(1.005, 'USD')).toBe('$1.01');
  });

  it('formats NGN without decimals', () => {
    expect(formatCurrency(1000.5, 'NGN')).toBe('₦1,001');
  });

  it('rounds and formats GBP with two decimals', () => {
    const converted = convertWithRate(1.005, 1, 'GBP');
    expect(converted).toBe(1.01);
    expect(formatCurrency(1.005, 'GBP')).toBe('£1.01');
  });

  it('handles minor-unit conversions', () => {
    const result = convertWithRate(1999, 0.00065, 'USD');
    expect(result).toBe(1.3);
  });

  it('handles minor-unit conversions to GBP', () => {
    const result = convertWithRate(1999, 0.00048, 'GBP');
    expect(result).toBe(0.96);
  });
});
