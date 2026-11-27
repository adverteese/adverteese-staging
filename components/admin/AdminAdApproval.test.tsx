import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { AdminAdApproval } from './AdminAdApproval';

const mockToast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

vi.mock('@/integrations/supabase/client', () => {
  const mockAd = {
    id: '1',
    title: 'Test Ad',
    description: 'desc',
    user_id: 'u1',
    status: 'pending_approval',
    created_at: new Date().toISOString(),
  };
  return {
    supabase: {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () => Promise.resolve({ data: [mockAd], error: null }),
            }),
          }),
        }),
      }),
      functions: {
        invoke: vi.fn().mockResolvedValue({
          data: { error: { message: 'some failure' } },
          error: null,
        }),
      },
      channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
      removeChannel: vi.fn(),
    },
  };
});

describe('AdminAdApproval', () => {
  it('shows error toast and does not remove ad on failure', async () => {
    render(
      <MemoryRouter>
        <AdminAdApproval />
      </MemoryRouter>,
    );

    await screen.findByText('Test Ad');

    fireEvent.click(screen.getByRole('button', { name: /approve/i }));

    await waitFor(() => expect(mockToast).toHaveBeenCalled());
    const toastArgs = mockToast.mock.calls[0][0];
    expect(toastArgs.variant).toBe('destructive');
    const message =
      typeof toastArgs.description === 'string'
        ? toastArgs.description
        : toastArgs.description?.message;
    expect(message).toBe('some failure');

    expect(screen.queryByText('Test Ad')).not.toBeNull();
  });
});
