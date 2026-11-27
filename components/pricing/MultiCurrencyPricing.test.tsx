import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MultiCurrencyPricing } from './MultiCurrencyPricing';

const planUSD = {
  id: 'plan-usd',
  name: 'USD Plan',
  tier: 'basic',
  price: 10,
  price_yearly: 120,
  supports_yearly: true,
  currency: 'USD',
  description: 'Test USD plan',
  ad_limit: 5,
  ai_generation_enabled: false,
  ai_generation_credits_yearly: 0,
  advanced_features_enabled: false,
  max_platforms: 2,
  max_duration_days: 30,
  allowed_platforms: [],
  features: ['feature1', 'feature2'],
  platform_support: [],
  is_active: true,
};

const supabaseData = { plans: [planUSD] };

const navigateMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateMock };
});

const authMock = { user: null as { id: string } | null };

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => authMock,
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

const createSubscriptionStatus = (
  overrides: Partial<{
    isActive: boolean;
    isExpired: boolean;
    plan: typeof planUSD | null;
    maxPlatforms: number;
    allowedPlatforms: string[];
    hasAdvancedFeatures: boolean;
    hasAIGeneration: boolean;
    adLimit: number;
    adsCreated: number;
    expiresAt: string | null;
    expiredPlan: typeof planUSD | null;
  }> = {},
) => ({
  isActive: false,
  isExpired: false,
  plan: null as typeof planUSD | null,
  maxPlatforms: 0,
  allowedPlatforms: [],
  hasAdvancedFeatures: false,
  hasAIGeneration: false,
  adLimit: 0,
  adsCreated: 0,
  expiresAt: null,
  expiredPlan: null,
  ...overrides,
});

const subMock = {
  subscriptionStatus: createSubscriptionStatus(),
  loading: false,
};

vi.mock('@/hooks/useSubscriptionStatus', () => ({
  useSubscriptionStatus: () => subMock,
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => Promise.resolve({ data: supabaseData.plans }),
        }),
      }),
    }),
    functions: { invoke: vi.fn() },
    auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
  },
}));

beforeEach(() => {
  navigateMock.mockReset();
  authMock.user = null;
  subMock.subscriptionStatus = createSubscriptionStatus();
  supabaseData.plans = [planUSD];
});

describe('MultiCurrencyPricing', () => {
  it('navigates to /auth when not logged in', async () => {
    render(<MultiCurrencyPricing selectedCurrency="USD" selectedPlatform="web" />);

    const button = await screen.findByRole('button', {
      name: /get started/i,
    });

    fireEvent.click(button);
    expect(navigateMock).toHaveBeenCalledWith('/auth');
  });

  it('shows Current Plan for subscribed users', async () => {
    authMock.user = { id: 'user1' };
    subMock.subscriptionStatus = createSubscriptionStatus({
      isActive: true,
      plan: planUSD,
    });

    render(<MultiCurrencyPricing selectedCurrency="USD" selectedPlatform="web" />);

    const button = await screen.findByRole('button', {
      name: /current plan/i,
    });

    expect(button).toBeTruthy();
  });

  it('displays USD price for USD-based plan without conversions', async () => {
    supabaseData.plans = [planUSD];
    render(<MultiCurrencyPricing selectedCurrency="USD" selectedPlatform="web" />);
    const price = await screen.findByText('$10');
    expect(price).toBeTruthy();
  });

  it('shows yearly price when yearly billing is selected', async () => {
    supabaseData.plans = [planUSD];
    render(<MultiCurrencyPricing selectedCurrency="USD" selectedPlatform="web" />);

    const yearlyToggle = await screen.findByRole('button', {
      name: /yearly/i,
    });
    fireEvent.click(yearlyToggle);

    const yearlyPrice = await screen.findByText('$120');
    expect(yearlyPrice).toBeTruthy();
  });
});
