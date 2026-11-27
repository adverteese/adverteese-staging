import { useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { toast } from 'sonner';
import logger from '@/lib/logger';

/**
 * Hook to manage session health and automatic refresh
 */
export const useSessionManager = () => {
  const { user, refreshAuth } = useAuth();

  const checkAndRefreshSession = useCallback(async () => {
    if (!user) return false;

    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      // If no session or error, attempt refresh
      if (error || !session) {
        logger.debug('Session check failed, attempting refresh');
        return await refreshAuth();
      }

      // Check if session is expiring soon (within 5 minutes)
      const expiresAt = session.expires_at;
      if (expiresAt) {
        const expiryTime = new Date(expiresAt * 1000);
        const now = new Date();
        const minutesUntilExpiry = (expiryTime.getTime() - now.getTime()) / (1000 * 60);

        if (minutesUntilExpiry < 5) {
          logger.debug('Session expiring soon, refreshing');
          return await refreshAuth();
        }
      }

      return true;
    } catch (error: unknown) {
      logger.error('Session check error', error as Error);
      return false;
    }
  }, [user, refreshAuth]);

  // Auto-refresh session every 10 minutes
  useEffect(() => {
    if (!user) return;

    const interval = setInterval(checkAndRefreshSession, 10 * 60 * 1000);

    return () => clearInterval(interval);
  }, [user, checkAndRefreshSession]);

  // Listen for network errors that might indicate session issues
  useEffect(() => {
    interface AuthError {
      message?: string;
      status?: number;
    }

    type AuthErrorEvent = CustomEvent<{ error?: AuthError }>;

    const handleError: EventListener = async (event) => {
      const authEvent = event as AuthErrorEvent;
      const error = authEvent.detail?.error;

      if (
        error?.message?.includes('refresh_token') ||
        error?.message?.includes('JWT') ||
        error?.status === 401 ||
        error?.status === 403
      ) {
        logger.warn('Detected auth error, attempting session refresh');

        // Log potential security incident
        try {
          if (user) {
            await supabase.rpc('log_security_event', {
              p_action: 'session_refresh_failure',
              p_resource_type: 'authentication',
              p_resource_id: user.id,
              p_new_values: {
                error: error.message,
                timestamp: new Date().toISOString(),
              },
            });
          }
        } catch (logError: unknown) {
          logger.error('Failed to log security event', logError as Error);
        }

        const refreshed = await refreshAuth();

        if (!refreshed) {
          toast.error('Session expired. Please refresh the page and log in again.');
        }
      }
    };

    window.addEventListener('supabase-auth-error', handleError as EventListener);
    return () => window.removeEventListener('supabase-auth-error', handleError as EventListener);
  }, [refreshAuth, user]);

  return {
    checkAndRefreshSession,
  };
};
