import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface RateLimitResult {
  allowed: boolean;
  remaining?: number;
  resetTime?: number;
  timeLeft?: number;
  message?: string;
}

export const useServerRateLimit = () => {
  const checkRateLimit = async (
    key: string,
    limit?: number,
    windowMs?: number,
  ): Promise<RateLimitResult> => {
    try {
      const { data, error } = await supabase.functions.invoke('server-rate-limit', {
        body: {
          action: 'check',
          key,
          limit,
          windowMs,
        },
      });

      if (error) {
        console.error('Rate limit check error:', error);
        return { allowed: true }; // Fail open for availability
      }

      if (!data.allowed && data.message) {
        toast.error(data.message);
      }

      return data;
    } catch (error) {
      console.error('Rate limit check failed:', error);
      return { allowed: true }; // Fail open for availability
    }
  };

  const resetRateLimit = async (key: string): Promise<boolean> => {
    try {
      const { data, error } = await supabase.functions.invoke('server-rate-limit', {
        body: {
          action: 'reset',
          key,
        },
      });

      if (error) throw error;

      return data.success;
    } catch (error) {
      console.error('Rate limit reset failed:', error);
      return false;
    }
  };

  return {
    checkRateLimit,
    resetRateLimit,
  };
};
