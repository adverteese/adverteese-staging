// How it works: Verifies ProtectedRoute surfaces an expiration banner without blocking dashboard access
// and continues to allow full access when subscriptions are active.
// How to run: Execute with `npm test` or `pnpm test`; part of the Vitest suite.
// Assumptions: React Router context is available through MemoryRouter during the tests.
// Limits: Focuses on subscription gating behaviour; does not cover role-based navigation permutations.
import type { ReactElement } from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ProtectedRoute } from './ProtectedRoute';

const navigateMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateMock };
});

const authState = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  userProfile: { role: 'user' } as { role?: string } | null,
  loading: false,
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => authState,
}));

const subscriptionState = vi.hoisted(() => ({
  subscriptionStatus: {
    isActive: true,
    isExpired: false,
    plan: { name: 'Pro', tier: 'pro' },
    maxPlatforms: 3,
    allowedPlatforms: ['google_ads'],
    hasAdvancedFeatures: false,
    hasAIGeneration: false,
    adLimit: 5,
    adsCreated: 1,
    expiresAt: null,
    expiredPlan: null,
  },
  loading: false,
  error: null,
  canEditAds: vi.fn(),
  getReadOnlyReason: vi.fn(),
  canCreateAd: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock('@/hooks/useSubscriptionStatus', () => ({
  useSubscriptionStatus: () => subscriptionState,
}));

const warnMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/logger', () => ({
  default: {
    warn: warnMock,
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const renderWithRouter = (ui: ReactElement) =>
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/dashboard" element={ui} />
      </Routes>
    </MemoryRouter>,
  );

describe('ProtectedRoute subscription enforcement', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    warnMock.mockReset();
    authState.user = { id: 'user-1' };
    authState.userProfile = { role: 'user' };
    authState.loading = false;
    subscriptionState.loading = false;
    subscriptionState.subscriptionStatus = {
      ...subscriptionState.subscriptionStatus,
      isActive: true,
      isExpired: false,
      expiresAt: null,
    };
  });

  it('renders an expiration modal but keeps children accessible when subscription expired', async () => {
    const user = userEvent.setup();
    subscriptionState.subscriptionStatus = {
      ...subscriptionState.subscriptionStatus,
      isActive: false,
      isExpired: true,
      plan: { name: 'Free Plan', tier: 'free' },
      expiresAt: '2024-06-01T00:00:00.000Z',
      expiredPlan: { name: 'Pro', tier: 'pro' },
    };

    renderWithRouter(
      <ProtectedRoute>
        <div>Dashboard content</div>
      </ProtectedRoute>,
    );

    expect(await screen.findByTestId('subscription-expired-modal')).toBeTruthy();
    expect(screen.getAllByText('Dashboard content')).not.toHaveLength(0);
    expect(warnMock).toHaveBeenCalledWith(
      'Subscription expired - limiting premium functionality',
      expect.objectContaining({
        plan: 'Pro',
        expiredAt: '2024-06-01T00:00:00.000Z',
      }),
    );
    expect(navigateMock).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('subscription-expired-dismiss'));

    await waitFor(() => {
      expect(screen.queryByTestId('subscription-expired-modal')).toBeNull();
    });
  });

  it('allows access when subscription is active', () => {
    renderWithRouter(
      <ProtectedRoute>
        <div>Dashboard content</div>
      </ProtectedRoute>,
    );

    expect(screen.getAllByText('Dashboard content')).not.toHaveLength(0);
    expect(warnMock).not.toHaveBeenCalled();
  });
});
