import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import React, { useEffect, useImperativeHandle } from 'react';
import { ConsultationForm } from './ConsultationForm';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: { invoke: vi.fn() },
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
  },
}));

let triggerCaptcha: ((token: string) => void) | null = null;

vi.mock('@hcaptcha/react-hcaptcha', () => ({
  default: React.forwardRef<unknown, { onVerify: (token: string) => void }>(({ onVerify }, ref) => {
    useEffect(() => {
      triggerCaptcha = onVerify;
    }, [onVerify]);
    useImperativeHandle(ref, () => ({ resetCaptcha: () => {} }));
    return <div data-testid="hcaptcha" />;
  }),
}));

const { supabase } = await import('@/integrations/supabase/client');
const invokeMock = supabase.functions.invoke as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  invokeMock.mockReset();
  triggerCaptcha = null;
});

beforeAll(() => {
  // jsdom doesn't implement scrollIntoView, which Radix Select uses
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe('ConsultationForm', () => {
  it('allows unauthenticated users to submit consultation requests', async () => {
    invokeMock.mockResolvedValue({ data: {}, error: null });
    const service = { title: 'SEO', subcategories: [{ name: 'SEO' }] };
    render(<ConsultationForm service={service} open={true} onOpenChange={() => {}} />);

    fireEvent.input(screen.getByLabelText('Name *'), {
      target: { value: 'John' },
    });
    fireEvent.input(screen.getByLabelText('Email *'), {
      target: { value: 'john@example.com' },
    });

    fireEvent.click(screen.getByLabelText('Service Type *'));
    fireEvent.click(screen.getAllByRole('option', { name: 'SEO' })[0]);

    const budgetInput = screen.getByLabelText('Budget *') as HTMLInputElement;
    expect(budgetInput.type).toBe('number');
    fireEvent.input(budgetInput, {
      target: { value: '500' },
    });
    fireEvent.input(screen.getByLabelText('Message (optional)'), {
      target: { value: 'Help me' },
    });

    act(() => {
      triggerCaptcha?.('test-token');
    });

    const submitButton = await screen.findByRole('button', {
      name: /send request/i,
    });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith(
        'send-service-consultation-email',
        expect.objectContaining({
          body: {
            captchaToken: 'test-token',
            name: 'John',
            email: 'john@example.com',
            service: 'SEO',
            subcategory: 'SEO',
            budget: 500,
            message: 'Help me',
          },
        }),
      );
    });
  });

  it('disables submit button until captcha is completed', () => {
    const service = { title: 'SEO', subcategories: [{ name: 'SEO' }] };
    render(<ConsultationForm service={service} open={true} onOpenChange={() => {}} />);
    // Button should indicate CAPTCHA requirement and be disabled before verification
    const submitButton = screen.getByRole('button', { name: /complete captcha/i });
    expect((submitButton as HTMLButtonElement).disabled).toBe(true);
    expect(submitButton.getAttribute('title')).toBe('Please complete the CAPTCHA');
  });
});
