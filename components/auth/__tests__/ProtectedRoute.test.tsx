// How it works: Unit tests ProtectedRoute behaviors by injecting mocked auth and subscription
// context states and verifying redirects, loading gates, and successful rendering.
// How to run: Execute `npx vitest run src/components/auth/__tests__/ProtectedRoute.test.tsx`.
// Assumptions: vitest with jsdom environment is configured; no actual navigation occurs because
// useNavigate is mocked.
// Limits: Focuses on core control flow and does not validate subscription modal interactions.
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
const { authState, subscriptionState, mockNavigate } = vi.hoisted(() => ({
  authState: {
    value: { user: null, userProfile: null, loading: false } as {
      user: User | null;
      userProfile: { role?: string } | null;
      loading: boolean;
    },
  },
  subscriptionState: {
    value: {
      subscriptionStatus: {
        isActive: false,
        isExpired: false,
        plan: { name: 'Free Plan' },
        maxPlatforms: 0,
        allowedPlatforms: [],
        hasAdvancedFeatures: false,
        hasAIGeneration: false,
        adLimit: 0,
        adsCreated: 0,
        expiresAt: null,
        expiredPlan: null,
      },
      loading: false,
    },
  },
  mockNavigate: vi.fn(),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => authState.value,
}));

vi.mock('@/hooks/useSubscriptionStatus', () => ({
  useSubscriptionStatus: () => subscriptionState.value,
}));

vi.mock('@/lib/logger', () => ({
  warn: vi.fn(),
}));

import { ProtectedRoute } from '../ProtectedRoute';

describe('ProtectedRoute', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.value = { user: null, userProfile: null, loading: false };
    subscriptionState.value = {
      subscriptionStatus: {
        isActive: false,
        isExpired: false,
        plan: { name: 'Free Plan' },
        maxPlatforms: 0,
        allowedPlatforms: [],
        hasAdvancedFeatures: false,
        hasAIGeneration: false,
        adLimit: 0,
        adsCreated: 0,
        expiresAt: null,
        expiredPlan: null,
      },
      loading: false,
    };
    mockNavigate.mockReset();
  });

  it('renders loading indicator while auth or subscription data is loading', () => {
    authState.value = { user: null, userProfile: null, loading: true };

    const { getByLabelText } = render(
      <ProtectedRoute>
        <div>Protected content</div>
      </ProtectedRoute>,
    );

    expect(getByLabelText('Loading content')).toBeTruthy();
  });

  it('redirects to auth when user is not authenticated', async () => {
    authState.value = { user: null, userProfile: null, loading: false };

    render(
      <ProtectedRoute>
        <div>Protected content</div>
      </ProtectedRoute>,
    );

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/auth');
    });
  });

  it('renders children when user is authenticated and role requirements are met', () => {
    authState.value = {
      user: { id: 'user-123' } as User,
      userProfile: { role: 'user' },
      loading: false,
    };

    const { getByText } = render(
      <ProtectedRoute>
        <div>Protected content</div>
      </ProtectedRoute>,
    );

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(getByText('Protected content')).toBeTruthy();
  });
});
