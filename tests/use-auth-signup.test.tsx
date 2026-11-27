import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/logger', () => ({
  default: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/utils/sanitizeLog', () => ({ sanitizeLog: (v: unknown) => v }));

const mocks = vi.hoisted(() => ({
  authGetSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  functionsInvoke: vi.fn().mockResolvedValue({
    data: null,
    error: {
      message: 'Email already registered',
      context: {
        response: new Response(JSON.stringify({ error: 'Email already registered' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
    },
  }),
  onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: mocks.authGetSession,
      onAuthStateChange: mocks.onAuthStateChange,
    },
    functions: { invoke: mocks.functionsInvoke },
  },
}));

import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

describe('useAuth signUp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows duplicate email toast', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    const res = await result.current.signUp(
      'user@example.com',
      'pass',
      undefined,
      undefined,
      'captcha',
    );
    expect(toast.error).toHaveBeenCalledWith('An account with this email already exists');
    expect(res.error?.message).toBe('An account with this email already exists');
    expect(mocks.functionsInvoke).toHaveBeenCalled();
  });
});
