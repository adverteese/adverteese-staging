import { render, screen, act, waitFor, waitForElementToBeRemoved } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AdminNotifications } from './AdminNotifications';

const callbacks: Array<(payload: unknown) => void> = [];

const initialNotifications = [
  {
    id: '1',
    timestamp: new Date().toISOString(),
    read: false,
    type: 'ad_submitted' as const,
    title: 'New Ad Submitted',
    message: 'Test message',
    priority: 'low' as const,
    metadata: null,
  },
  {
    id: '2',
    timestamp: new Date().toISOString(),
    read: false,
    type: 'user_signup' as const,
    title: 'Another Notification',
    message: 'Another message',
    priority: 'low' as const,
    metadata: null,
  },
];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === 'admin_notifications') {
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({ data: initialNotifications, error: null }),
        };
      }
      return {
        select: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    }),
    channel: vi.fn(() => ({
      on: vi.fn((event, filter, cb) => {
        callbacks.push(cb);
        return { subscribe: vi.fn() };
      }),
    })),
    removeChannel: vi.fn(),
  },
}));

describe('AdminNotifications', () => {
  it('recalculates unread count when old unread notifications are dropped', async () => {
    const nowSpy = vi.spyOn(Date, 'now');
    let t = 0;
    nowSpy.mockImplementation(() => ++t);

    const { container } = render(<AdminNotifications />);

    // Wait for loading skeleton to disappear
    await waitForElementToBeRemoved(() => container.querySelector('.animate-pulse'));

    // Initial notifications fetched
    expect(screen.getByText('New Ad Submitted')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /mark read/i })).toHaveLength(2);
    expect(screen.queryByText('2')).not.toBeNull();

    const trigger = callbacks[0];

    await act(async () => {
      for (let i = 0; i < 5; i++) {
        trigger({ new: { email: `user${i}@example.com` } });
      }
    });

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /mark read/i })).toHaveLength(7);
    });

    expect(screen.queryByText('7')).not.toBeNull();

    nowSpy.mockRestore();
  });
});
