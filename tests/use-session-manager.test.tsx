import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

interface MockUser {
  id: string;
}

const mocks = vi.hoisted(() => ({
  getSession: vi.fn<
    [],
    Promise<{
      data: { session: { expires_at: number } | null };
      error: Error | null;
    }>
  >(),
  rpc: vi.fn<[string, Record<string, unknown>], Promise<unknown>>(),
  mockUser: null as MockUser | null,
  refreshAuth: vi.fn<[], Promise<boolean>>(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: mocks.getSession },
    rpc: mocks.rpc,
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mocks.mockUser, refreshAuth: mocks.refreshAuth }),
}));

import { useSessionManager } from '@/hooks/useSessionManager';
import { toast } from 'sonner';

describe('useSessionManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mockUser = null;
  });

  it('returns false when no user', async () => {
    const { result } = renderHook(() => useSessionManager());
    const res = await result.current.checkAndRefreshSession();
    expect(res).toBe(false);
    expect(mocks.refreshAuth).not.toHaveBeenCalled();
  });

  it('refreshes when session is expiring soon', async () => {
    mocks.mockUser = { id: '1' };
    mocks.refreshAuth.mockResolvedValue(true);
    const future = new Date(Date.now() + 4 * 60 * 1000);
    mocks.getSession.mockResolvedValue({
      data: { session: { expires_at: Math.floor(future.getTime() / 1000) } },
      error: null,
    });

    const { result } = renderHook(() => useSessionManager());
    const res = await result.current.checkAndRefreshSession();
    expect(mocks.refreshAuth).toHaveBeenCalled();
    expect(res).toBe(true);
  });

  it('returns true when session is healthy', async () => {
    mocks.mockUser = { id: '1' };
    const future = new Date(Date.now() + 10 * 60 * 1000);
    mocks.getSession.mockResolvedValue({
      data: { session: { expires_at: Math.floor(future.getTime() / 1000) } },
      error: null,
    });

    const { result } = renderHook(() => useSessionManager());
    const res = await result.current.checkAndRefreshSession();
    expect(mocks.refreshAuth).not.toHaveBeenCalled();
    expect(res).toBe(true);
  });

  it('handles missing sessions', async () => {
    mocks.mockUser = { id: '1' };
    mocks.refreshAuth.mockResolvedValue(false);
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: new Error('no session'),
    });

    const { result } = renderHook(() => useSessionManager());
    const res = await result.current.checkAndRefreshSession();
    expect(mocks.refreshAuth).toHaveBeenCalled();
    expect(res).toBe(false);
  });

  it('reacts to auth error events', async () => {
    mocks.mockUser = { id: 'user1' };
    mocks.refreshAuth.mockResolvedValue(false);

    renderHook(() => useSessionManager());
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('supabase-auth-error', {
          detail: { error: { message: 'JWT expired' } },
        }),
      );
    });

    expect(mocks.rpc).toHaveBeenCalledWith(
      'log_security_event',
      expect.objectContaining({ p_resource_id: 'user1' }),
    );
    expect(mocks.refreshAuth).toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      'Session expired. Please refresh the page and log in again.',
    );
  });
});
