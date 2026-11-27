import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import { parseFunctionError } from '@/hooks/useAuth';

describe('parseFunctionError', () => {
  it('parses error message from context.response', async () => {
    const error = {
      context: {
        response: new Response(JSON.stringify({ error: 'Context response error' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
      },
    };

    const message = await parseFunctionError(error);
    expect(message).toBe('Context response error');
  });
});
