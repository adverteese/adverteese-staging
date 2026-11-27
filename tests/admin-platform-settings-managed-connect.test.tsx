import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformSettings } from '@/components/admin/PlatformSettings';

const mocks = vi.hoisted(() => ({
  invokeMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mocks.toastMock }),
}));

vi.mock('@/lib/navigation', () => ({
  useSearchParams: () => [new URLSearchParams()],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === 'platform_configurations') {
        return {
          select: vi.fn().mockResolvedValue({
            data: [],
            error: null,
          }),
        };
      }
      return {};
    }),
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'token' } },
        error: null,
      }),
    },
    functions: {
      invoke: mocks.invokeMock,
    },
  },
}));

describe('PlatformSettings managed account connections', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('invokes social-connect-init with platform_config target', async () => {
    mocks.invokeMock.mockResolvedValue({
      data: { success: true },
      error: null,
    });

    render(<PlatformSettings />);

    await waitFor(() => {
      expect(screen.getByText('Overview')).toBeDefined();
    });

    await waitFor(() => {
      expect(screen.getByText('Managed Account Connections')).toBeDefined();
    });
    const connectButtons = screen.getAllByText('Connect Account');
    fireEvent.click(connectButtons[0]);

    await waitFor(() => {
      expect(mocks.invokeMock).toHaveBeenCalledWith('social-connect-init', {
        body: {
          platform: 'google_ads',
          target: 'platform_config',
        },
      });
    });
  });
});
