import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import GenerativeAi from '@/pages/GenerativeAi';
import { MemoryRouter } from 'react-router-dom';

vi.stubGlobal('matchMedia', () => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

const toastError = vi.fn();
const toastInfo = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    info: (...args: unknown[]) => toastInfo(...args),
  },
}));

vi.mock('@/hooks/useSubscriptionStatus', () => ({
  useSubscriptionStatus: () => ({
    subscriptionStatus: {
      plan: { name: 'Pro', tier: 'pro' },
      allowedPlatforms: ['facebook_ads', 'google_ads', 'tiktok_ads'],
      maxPlatforms: -1,
      isActive: true,
    },
    loading: false,
  }),
}));

vi.mock('@/utils/subscriptionAccess', () => ({
  hasAgentAccess: () => true,
  getHighestAgentTierLabel: () => 'Pro',
}));

const walletMock = { balance: 100 };
const setWalletBalance = (value: number) => {
  walletMock.balance = value;
};
const mockSpendCredits = vi.fn();
const mockRefreshWallet = vi.fn();

vi.mock('@/hooks/useAdCredits', () => ({
  useAdCredits: () => ({
    wallet: walletMock,
    spendCredits: mockSpendCredits,
    refreshWallet: mockRefreshWallet,
  }),
}));

const mockRefreshAICredits = vi.fn();
let aiCreditsSummaryMock = {
  planName: 'Pro',
  planTier: 'pro',
  totalCredits: 10,
  usedCredits: 0,
  remainingCredits: 10,
  usageByType: { text: 0, image: 0, video: 0 },
};
let aiCreditsLoadingMock = false;

vi.mock('@/hooks/useAICredits', () => ({
  AI_CREDIT_COSTS: { text: 0.3, image: 1, video: 3.5 },
  useAICredits: () => ({
    summary: aiCreditsSummaryMock,
    loading: aiCreditsLoadingMock,
    error: null,
    refresh: mockRefreshAICredits,
  }),
}));

const mockUseCampaignConfigurator = vi.fn();

vi.mock('@/hooks/useCampaignConfigurator', () => ({
  useCampaignConfigurator: (...args: unknown[]) => mockUseCampaignConfigurator(...args),
}));

vi.mock('@/hooks/usePlatformAvailability', () => ({
  usePlatformAvailability: () => ({
    enabledPlatforms: ['facebook_ads', 'google_ads', 'tiktok_ads'],
    platformBudgetLimits: {},
    loading: false,
    error: null,
    refreshAvailability: vi.fn(),
  }),
}));

vi.mock('@/hooks/useSystemSettings', () => ({
  useSystemSettings: () => ({
    settings: {
      siteName: 'Test',
      siteDescription: '',
      supportEmail: 'test@example.com',
      maintenanceMode: false,
      userRegistration: true,
      emailVerification: false,
      autoApproveAds: false,
      maxAdDuration: 30,
      maxFileSize: 1024,
      allowedFileTypes: [],
      stripeEnabled: false,
      emailNotifications: true,
      smsNotifications: false,
      twoFactorAuth: false,
      recaptchaEnabled: false,
      liveChatEnabled: false,
      featuredAdDailyFee: 0,
      defaultCurrency: 'USD',
    },
    loading: false,
    error: null,
    refreshSettings: vi.fn(),
  }),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: { access_token: 'test-token' },
    user: { id: 'user-1', email: 'user@example.com' },
    profile: { name: 'Test User' },
  }),
}));

vi.mock('@/components/ai/OpenAIAgentChat', () => {
  const MockChat = ({
    onCampaignRequested,
    disabledReason,
    availablePlatforms: _availablePlatforms = [],
    platformsLoading: _platformsLoading = false,
  }: {
    onCampaignRequested?: (context?: unknown) => boolean;
    disabledReason?: string;
    availablePlatforms?: string[];
    platformsLoading?: boolean;
  }) => {
    const [result, setResult] = React.useState<string>('idle');
    void _availablePlatforms;
    void _platformsLoading;
    return (
      <div>
        <button onClick={() => setResult(String(onCampaignRequested?.({}) ?? false))}>
          trigger-request
        </button>
        <div data-testid="request-result">{result}</div>
        <div data-testid="disabled-reason">{disabledReason ?? ''}</div>
      </div>
    );
  };
  return { __esModule: true, default: MockChat };
});

const createConfiguratorMock = (overrides: Partial<Record<string, unknown>> = {}) => ({
  basePrice: 2,
  setBasePrice: vi.fn(),
  ctaUrl: 'https://example.com',
  setCtaUrl: vi.fn(),
  startDate: '2024-01-01',
  setStartDate: vi.fn(),
  endDate: '2024-01-02',
  setEndDate: vi.fn(),
  objective: 'awareness',
  setObjective: vi.fn(),
  selectedPlatforms: ['facebook_ads'],
  setSelectedPlatforms: vi.fn(),
  targetLocations: ['Austin, USA'],
  tryAddLocation: vi.fn(() => ({ added: true })),
  removeLocation: vi.fn(),
  locationInput: '',
  setLocationInput: vi.fn(),
  filteredLocationSuggestions: [],
  invalidDateRange: false,
  daysDuration: 1,
  totalCost: 10,
  campaignValidationError: null,
  ctaUrlError: null,
  isBasePriceBelowMinimum: false,
  campaignSettings: {
    dailyAdRate: 2,
    ctaUrl: 'https://example.com',
    startDate: '2024-01-01',
    endDate: '2024-01-02',
    targetLocations: ['Austin, USA'],
    objective: 'awareness',
  },
  campaignConfigKey: 'config-key',
  ...overrides,
});

const setConfiguratorMock = (overrides: Partial<Record<string, unknown>> = {}) => {
  mockUseCampaignConfigurator.mockReturnValue(createConfiguratorMock(overrides));
};

describe('Generative AI page', () => {
  beforeEach(() => {
    mockUseCampaignConfigurator.mockReset();
    setWalletBalance(100);
    aiCreditsSummaryMock = {
      planName: 'Pro',
      planTier: 'pro',
      totalCredits: 10,
      usedCredits: 0,
      remainingCredits: 10,
      usageByType: { text: 0, image: 0, video: 0 },
    };
    aiCreditsLoadingMock = false;
    toastError.mockClear();
    toastInfo.mockClear();
  });

  it('blocks requests when wallet balance is insufficient', () => {
    setWalletBalance(5);
    setConfiguratorMock({
      totalCost: 20,
    });
    render(
      <MemoryRouter>
        <GenerativeAi />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /trigger-request/i })[0]);
    expect(screen.getAllByTestId('request-result')[0].textContent).toBe('false');
    expect(toastError).toHaveBeenCalledWith(
      'Insufficient ad credits. Top up your wallet before requesting the agent.',
    );
  });

  it('blocks requests when AI credits are below estimate', () => {
    setConfiguratorMock({
      totalCost: 0,
      targetLocations: ['Austin, USA'],
      selectedPlatforms: ['facebook_ads'],
    });
    setWalletBalance(1000000);
    aiCreditsSummaryMock = {
      planName: 'Pro',
      planTier: 'pro',
      totalCredits: 0.1,
      usedCredits: 0,
      remainingCredits: 0.1,
      usageByType: { text: 0, image: 0, video: 0 },
    };
    render(
      <MemoryRouter>
        <GenerativeAi />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /trigger-request/i })[0]);
    expect(screen.getAllByTestId('request-result')[0].textContent).toBe('false');
    expect(toastError).toHaveBeenCalledWith(
      expect.stringContaining('This request needs'),
    );
  });

  it('shows processing message after a valid request starts', async () => {
    setConfiguratorMock({
      totalCost: 0,
      targetLocations: ['Austin, USA'],
      selectedPlatforms: ['facebook_ads'],
    });
    setWalletBalance(1000000);
    aiCreditsSummaryMock = {
      planName: 'Pro',
      planTier: 'pro',
      totalCredits: 100,
      usedCredits: 0,
      remainingCredits: 100,
      usageByType: { text: 0, image: 0, video: 0 },
    };
    aiCreditsLoadingMock = false;
    render(
      <MemoryRouter>
        <GenerativeAi />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /trigger-request/i })[0]);
    expect(screen.getAllByTestId('request-result')[0].textContent).toBe('true');
    await waitFor(() =>
      expect(screen.getByTestId('disabled-reason').textContent).toBe(
        'Processing your last campaign request...',
      ),
    );
  });
});
