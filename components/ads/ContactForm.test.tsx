import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ContactForm } from './ContactForm';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-123', email: 'test@example.com', user_metadata: {} },
  }),
}));

vi.mock('@/components/security/HCaptcha', () => ({
  __esModule: true,
  default: ({ onVerify }: { onVerify: (token: string) => void }) => {
    onVerify('test-token');
    return <div data-testid="captcha" />;
  },
  HCaptchaRef: () => {},
}));

const messageInsert = vi.fn().mockReturnValue({
  select: vi.fn().mockReturnValue({
    single: vi.fn().mockResolvedValue({ data: { id: '1' }, error: null }),
  }),
});

const otherInsert = vi.fn().mockResolvedValue({});

vi.mock('@/integrations/supabase/client', () => {
  const from = vi.fn((table: string) => {
    if (table === 'messages') {
      return { insert: messageInsert };
    }
    return { insert: otherInsert };
  });
  return {
    supabase: {
      auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
      from,
      functions: { invoke: vi.fn().mockResolvedValue({}) },
    },
  };
});

describe('ContactForm', () => {
  it('uses auth user id when session user is missing', async () => {
    render(<ContactForm adId="ad1" adTitle="Ad title" recipientId="rec1" />);

    fireEvent.click(screen.getByText(/Contact Advertiser/i));
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: 'Hello' },
    });
    fireEvent.change(screen.getByLabelText(/Message/i), {
      target: { value: 'This is a long enough message.' },
    });
    fireEvent.click(screen.getByText(/Send Message/i));

    await waitFor(() => expect(messageInsert).toHaveBeenCalled());

    expect(messageInsert).toHaveBeenCalledWith(expect.objectContaining({ sender_id: 'user-123' }));
  });
});
