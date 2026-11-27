import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/logger', () => ({
  default: { warn: vi.fn(), error: vi.fn() },
}));

const mocks = vi.hoisted(() => {
  const maybeSingle = vi.fn().mockResolvedValue({
    data: {
      user_id: '123',
      first_name: 'Test',
      last_name: 'User',
      avatar_url: null,
      preferred_currency: 'USD',
    },
    error: null,
  });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const authGetSession = vi.fn().mockResolvedValue({
    data: {
      session: {
        user: { id: '123', email: 'user@example.com' },
        access_token: 'token',
      },
    },
    error: null,
  });
  const refreshSession = vi.fn().mockResolvedValue({ error: null });
  const getUser = vi.fn().mockResolvedValue({ data: { user: { email: 'user@example.com' } } });
  const onAuthStateChange = vi
    .fn()
    .mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  const functionsInvoke = vi.fn().mockResolvedValue({
    data: {
      profile: {
        email: 'user@example.com',
        role: 'user',
        two_factor_enabled: false,
        created_at: '2024-01-01',
        updated_at: '2024-01-01',
        preferred_currency: 'NGN',
      },
    },
    error: null,
  });

  return {
    maybeSingle,
    select,
    from,
    authGetSession,
    refreshSession,
    getUser,
    onAuthStateChange,
    functionsInvoke,
  };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: mocks.from,
    auth: {
      getSession: mocks.authGetSession,
      refreshSession: mocks.refreshSession,
      getUser: mocks.getUser,
      onAuthStateChange: mocks.onAuthStateChange,
    },
    functions: { invoke: mocks.functionsInvoke },
  },
}));

import { AuthProvider, useAuth } from '@/hooks/useAuth';

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

describe('useAuth profile loading', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches permitted and secure profile fields', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.userProfile).not.toBeNull());

    expect(mocks.select).toHaveBeenCalledWith(
      'user_id, first_name, last_name, avatar_url, preferred_currency',
    );
    expect(mocks.functionsInvoke).toHaveBeenCalledWith('get-profile-details');
    expect(result.current.userProfile?.email).toBe('user@example.com');
    expect(result.current.userProfile?.role).toBe('user');
    expect(result.current.userProfile?.preferred_currency).toBe('USD');
  });
});
