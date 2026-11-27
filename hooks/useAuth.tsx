// @ts-nocheck
'use client';

import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import logger from '@/lib/logger';
import { sanitizeLog } from '@/utils/sanitizeLog';
import type { SanitizableOptions } from '@/utils/sanitizeLog';
import { env } from '@/lib/env';

export const EDGE_FUNCTION_REQUEST_ERROR = 'Failed to send a request to the Edge Function';
export const EDGE_FUNCTION_TOAST_MESSAGE = 'Unable to reach authentication service. Please try again.';
const EDGE_FUNCTION_BASE =
  env.SUPABASE_FUNCTIONS_URL || `${env.SUPABASE_URL}/functions/v1`;
const AUTH_EDGE_FUNCTION_URL = `${EDGE_FUNCTION_BASE}/auth-with-captcha`;
const GENERIC_SIGN_UP_ERROR = 'Unable to create your account right now. Please try again.';
const GENERIC_SIGN_IN_ERROR = 'Unable to sign in. Please check your credentials and try again.';
const CONFIRMED_EMAIL_SENT_KEY_PREFIX = 'confirmed-email-sent:';

interface UserProfile {
  user_id?: string;
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
  role?: 'admin' | 'sub_admin' | 'user' | string;
  two_factor_enabled?: boolean;
  created_at?: string;
  updated_at?: string;
  preferred_currency?: string;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  userProfile: UserProfile | null;
  loading: boolean;
  error: boolean;
  signUp: (
    email: string,
    password: string,
    firstName?: string,
    lastName?: string,
    token: string,
  ) => Promise<{ error: Error | null }>;
  signIn: (
    email: string,
    password: string,
    token: string,
    twoFactorCode?: string,
  ) => Promise<{ error: Error | null; requires2FA?: boolean }>;
  verifyEmailCode: (
    email: string,
    code: string,
    firstName?: string,
    lastName?: string,
  ) => Promise<{ error: Error | null; displayName?: string }>;
  signOut: () => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<{ error: Error | null }>;
  refreshAuth: () => Promise<boolean>;
}

export const parseFunctionError = async (
  error: unknown,
  fallback = 'An unexpected error occurred',
): Promise<string> => {
  try {
    if (typeof error === 'object' && error !== null) {
      const err = error as {
        message?: string;
        response?: Response;
        context?: { error?: string; response?: Response };
      };

      if (err.context?.error) {
        return err.context.error;
      }

      if (err.context?.response) {
        try {
          const data = await err.context.response.json();
          if (data?.error) return data.error;
          if (data?.message) return data.message;
        } catch {
          try {
            const text = await err.context.response.text();
            const parsed = JSON.parse(text);
            if (parsed?.error) return parsed.error;
            if (parsed?.message) return parsed.message;
          } catch {
            // context response wasn't JSON
          }
        }
      }

      if (err.message) {
        try {
          const parsed = JSON.parse(err.message);
          if (parsed?.error) return parsed.error;
          if (parsed?.message) return parsed.message;
        } catch {
          // message wasn't JSON
        }
      }

      if (err.response) {
        try {
          const data = await err.response.json();
          if (data?.error) return data.error;
          if (data?.message) return data.message;
        } catch {
          try {
            const text = await err.response.text();
            const parsed = JSON.parse(text);
            if (parsed?.error) return parsed.error;
            if (parsed?.message) return parsed.message;
          } catch {
            // response wasn't JSON
          }
        }
      }
    }
  } catch (parseErr) {
    logger.error('Failed to parse function error', parseErr);
  }
  return fallback;
};

const normalizeAuthErrorMessage = (
  message: string | undefined,
  context: 'signUp' | 'signIn',
): string => {
  const safeDefault = context === 'signUp' ? GENERIC_SIGN_UP_ERROR : GENERIC_SIGN_IN_ERROR;
  const normalized = (message || '').trim();
  if (!normalized) return safeDefault;

  const compact = normalized.replace(/\s+/g, ' ');
  const lower = compact.toLowerCase();

  if (
    lower.includes('email already registered') ||
    lower.includes('already exists') ||
    lower.includes('already in use')
  ) {
    return 'An account with this email already exists.';
  }

  const sensitivePatterns = [
    'service_role',
    'service role',
    'apikey',
    'api key',
    'access_token',
    'refresh_token',
    'authorization',
    'jwt',
    'stack',
    'trace',
    'postgres',
    'sql',
    'deno',
    'entrypoint path',
    'authretryablefetcherror',
    'unexpected deploy status',
  ];

  const looksSensitive = sensitivePatterns.some((pattern) => lower.includes(pattern)) ||
    /(^|\s)at\s.+:\d+:\d+/.test(compact) ||
    /https?:\/\//i.test(compact) ||
    /file:\/\//i.test(compact) ||
    /<[^>]+>/.test(compact) ||
    (compact.includes('{') && compact.includes('}'));

  if (looksSensitive) {
    return safeDefault;
  }

  return compact;
};

const isSignupVerificationCallback = (): boolean => {
  if (typeof window === 'undefined') return false;

  const queryParams = new URLSearchParams(window.location.search);
  if (queryParams.get('type') === 'signup') {
    return true;
  }

  const hash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  if (!hash) return false;

  const hashParams = new URLSearchParams(hash);
  return hashParams.get('type') === 'signup';
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const profileRetryCount = useRef(0);
  const profileRetryTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileFetchDisabled = useRef(false);
  const secureProfileFetchDisabled = useRef(false);
  const missingSessionLogged = useRef(false);
  const sessionRef = useRef<Session | null>(null);
  const MAX_PROFILE_RETRIES = 3;

  const fetchUserProfile = useCallback(async (userId: string, attempt = 0) => {
    profileRetryCount.current = attempt;
    if (attempt === 0) {
      setProfileError(false);
    }

    if (!userId) {
      return;
    }

    try {
      const mergeProfileData = (
        base: Partial<UserProfile>,
        secure: Partial<UserProfile>,
      ): Partial<UserProfile> => {
        const sanitizedSecure = Object.fromEntries(
          Object.entries(secure).filter(([, value]) => value !== undefined),
        ) as Partial<UserProfile>;
        return { ...base, ...sanitizedSecure };
      };

      // Check session validity before making request
      if (profileRetryTimeout.current) {
        clearTimeout(profileRetryTimeout.current);
        profileRetryTimeout.current = null;
      }

      const activeSession = sessionRef.current;

      if (!activeSession?.access_token) {
        if (!missingSessionLogged.current) {
          logger.warn('Skipping profile fetch due to missing session');
          missingSessionLogged.current = true;
        }
        setProfileError(true);
        return;
      }
      missingSessionLogged.current = false;

      const { data, error } = await supabase
        .from('profiles')
        .select<UserProfile>('user_id, first_name, last_name, avatar_url, preferred_currency')
        .eq('user_id', userId)
        .maybeSingle<UserProfile>();

      let secureFields: Partial<UserProfile> = {};
      if (
        activeSession.access_token &&
        !profileFetchDisabled.current &&
        !secureProfileFetchDisabled.current
      ) {
        try {
          const { data: secure, error: secureError } =
            await supabase.functions.invoke('get-profile-details');
          if (!secureError && secure?.profile) {
            secureFields = secure.profile as Partial<UserProfile>;
          } else if (secureError) {
            const status =
              (secureError as { context?: { response?: { status?: number } } })?.context?.response
                ?.status;
            secureProfileFetchDisabled.current = true;
            if (status === 401 || status === 403) {
              logger.warn('Disabling secure profile fetch due to unauthorized response');
            } else {
              logger.error('Error fetching secure profile fields', secureError);
            }
          }
        } catch (e) {
          secureProfileFetchDisabled.current = true;
          logger.error('Error invoking get-profile-details', e);
        }
      }

      if (error) {
        if ((error as { code?: string }).code === '42501') {
          logger.error('Permission denied fetching profile', error);
          profileFetchDisabled.current = true;
          setProfileError(true);
          toast.error('You do not have permission to view your profile. Please contact support.');
          return;
        }

        logger.error('Error fetching profile', error);
        if (error.message?.includes('refresh_token') && attempt < MAX_PROFILE_RETRIES - 1) {
          // Retry with fresh session
          profileRetryTimeout.current = setTimeout(
            () => fetchUserProfile(userId, attempt + 1),
            1000,
          );
        } else {
          profileFetchDisabled.current = true;
          setProfileError(true);
          toast.error('Unable to load profile. Please refresh.');
        }
        return;
      }

      if (!data) {
        logger.warn('Profile record missing for user; skipping insert fallback');
        setUserProfile({ user_id: userId });
        profileFetchDisabled.current = true;
        secureProfileFetchDisabled.current = true;
        setProfileError(false);
        return;
      }

      setUserProfile(mergeProfileData(data, secureFields));

      profileFetchDisabled.current = false;
      secureProfileFetchDisabled.current = false;
      setProfileError(false);
    } catch (error: unknown) {
      logger.error('Error fetching profile', error);
      if (attempt < MAX_PROFILE_RETRIES - 1) {
        profileRetryTimeout.current = setTimeout(() => fetchUserProfile(userId, attempt + 1), 2000);
      } else {
        profileFetchDisabled.current = true;
        secureProfileFetchDisabled.current = true;
        setProfileError(true);
        toast.error('Unable to load profile. Please refresh.');
      }
    }
  }, []);

  useEffect(() => {
    // Set up auth state listener FIRST
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      setSession(newSession);
      sessionRef.current = newSession;
      setUser(newSession?.user ?? null);

      if (
        event === 'SIGNED_IN' &&
        newSession?.access_token &&
        newSession.user?.email &&
        newSession.user?.email_confirmed_at &&
        isSignupVerificationCallback() &&
        typeof window !== 'undefined'
      ) {
        const cacheKey = `${CONFIRMED_EMAIL_SENT_KEY_PREFIX}${newSession.user.id}`;
        const alreadySent = window.sessionStorage.getItem(cacheKey) === '1';

        if (!alreadySent) {
          window.sessionStorage.setItem(cacheKey, '1');

          const metadata = (newSession.user.user_metadata || {}) as Record<string, unknown>;
          const firstName = typeof metadata.first_name === 'string'
            ? metadata.first_name
            : typeof metadata.firstName === 'string'
              ? metadata.firstName
              : '';
          const lastName = typeof metadata.last_name === 'string'
            ? metadata.last_name
            : typeof metadata.lastName === 'string'
              ? metadata.lastName
              : '';

          void supabase.functions
            .invoke('send-confirmed-email', {
              headers: { Authorization: `Bearer ${newSession.access_token}` },
              body: {
                email: newSession.user.email,
                first_name: firstName,
                last_name: lastName,
              },
            })
            .then(({ error: confirmError }) => {
              if (confirmError) {
                window.sessionStorage.removeItem(cacheKey);
                logger.error('Failed to send confirmation email from signup callback', confirmError);
              }
            })
            .catch((confirmErr: unknown) => {
              window.sessionStorage.removeItem(cacheKey);
              logger.error('Failed to send confirmation email from signup callback', confirmErr);
            });
        }
      }

      if (event === 'PASSWORD_RECOVERY') {
        const { InputValidator } = await import('@/components/security/InputValidator');
        InputValidator.safeInternalRedirect('/reset-password');
      }

      // Defer profile fetching to avoid blocking auth state changes
      if (newSession?.user && newSession.access_token && !profileFetchDisabled.current) {
        if (profileRetryTimeout.current) {
          clearTimeout(profileRetryTimeout.current);
        }
        profileRetryTimeout.current = setTimeout(() => {
          fetchUserProfile(newSession.user.id);
        }, 0);
      } else {
        setUserProfile(null);
      }

      setLoading(false);
    });

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      setSession(initialSession);
      sessionRef.current = initialSession;
      setUser(initialSession?.user ?? null);

      if (initialSession?.user && initialSession.access_token && !profileFetchDisabled.current) {
        if (profileRetryTimeout.current) {
          clearTimeout(profileRetryTimeout.current);
        }
        profileRetryTimeout.current = setTimeout(() => {
          fetchUserProfile(initialSession.user.id);
        }, 0);
      }

      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
      if (profileRetryTimeout.current) {
        clearTimeout(profileRetryTimeout.current);
      }
    };
  }, [fetchUserProfile]);

  type InvokeOptions = SanitizableOptions & { headers?: Record<string, string> };

  const signUp = async (
    email: string,
    password: string,
    firstName?: string,
    lastName?: string,
    token: string,
  ) => {
    let requestOptions: InvokeOptions | undefined;
    try {
      if (!token) {
        const error = new Error('Captcha verification required');
        toast.error(error.message);
        return { error };
      }

      const normalizedEmail = email.trim().toLowerCase();
      requestOptions = {
        body: {
          action: 'signUp',
          email: normalizedEmail,
          password,
          firstName,
          lastName,
          token,
        },
      };
      let { data, error } = await supabase.functions.invoke('auth-with-captcha', requestOptions);
      if (error?.message === EDGE_FUNCTION_REQUEST_ERROR) {
        logger.warn('Sign up edge function request failed, retrying', {
          url: AUTH_EDGE_FUNCTION_URL,
          options: sanitizeLog(requestOptions),
        });
        ({ data, error } = await supabase.functions.invoke('auth-with-captcha', requestOptions));
      }

      if (error) {
        if (error.message === EDGE_FUNCTION_REQUEST_ERROR) {
          logger.error('Sign up edge function request failed', error, {
            url: AUTH_EDGE_FUNCTION_URL,
            options: sanitizeLog(requestOptions),
          });
          const friendly = EDGE_FUNCTION_TOAST_MESSAGE;
          toast.error(friendly);
          return { error: new Error(friendly) };
        }
        type EdgeError = { context?: { response?: { status?: number } } } & Error;
        const status = (error as EdgeError | null | undefined)?.context?.response?.status;
        const message = await parseFunctionError(
          error,
          error.message || 'An unexpected error occurred',
        );
        if (status === 409 || message === 'Email already registered') {
          const friendly = 'An account with this email already exists.';
          toast.error(friendly);
          return { error: new Error(friendly) };
        }
        const safeMessage = normalizeAuthErrorMessage(message, 'signUp');
        toast.error(safeMessage);
        return { error: new Error(safeMessage) };
      }

      if (data?.error) {
        const message = await parseFunctionError(
          data.error,
          typeof data.error === 'string' ? data.error : undefined,
        );
        const safeMessage = normalizeAuthErrorMessage(message, 'signUp');
        toast.error(safeMessage);
        return { error: new Error(safeMessage) };
      }

      // Queue best-effort custom verification email without blocking signup.
      if (!env.SUPABASE_ANON_KEY) {
        logger.warn('Skipping custom verification email queue: missing SUPABASE_ANON_KEY');
      } else {
        void supabase.functions
          .invoke('send-verification-email', {
            headers: { Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` },
            body: {
              email: normalizedEmail,
              first_name: firstName || '',
              last_name: lastName || '',
            },
          })
          .then(({ error: sendError }) => {
            if (sendError) {
              logger.warn('Custom verification email queueing failed', sendError);
            }
          })
          .catch((sendErr: unknown) => {
            logger.warn('Custom verification email queueing failed', sendErr);
          });
      }

      toast.success('Account created! We’ve sent a verification code to your email.'); // Centralized success toast
      return { error: null };
    } catch (error) {
      if (error instanceof Error && error.message === EDGE_FUNCTION_REQUEST_ERROR) {
        logger.error('Sign up edge function request failed', error, {
          url: AUTH_EDGE_FUNCTION_URL,
          options: sanitizeLog(requestOptions),
        });
        const friendly = EDGE_FUNCTION_TOAST_MESSAGE;
        toast.error(friendly);
        return { error: new Error(friendly) };
      }
      const message = await parseFunctionError(
        error,
        (error instanceof Error && error.message) || 'An unexpected error occurred',
      );
      const safeMessage = normalizeAuthErrorMessage(message, 'signUp');
      toast.error(safeMessage);
      return { error: new Error(safeMessage) };
    }
  };

  const verifyEmailCode = async (
    email: string,
    code: string,
    firstName?: string,
    lastName?: string,
  ) => {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        type: 'signup',
        email,
        token: code,
      });

      if (error) {
        return { error: new Error(error.message || 'Invalid verification code') };
      }

      let displayName: string | undefined;
      const metadata = (data.session?.user?.user_metadata || {}) as Record<string, unknown>;
      const resolvedFirstName = (
        firstName ||
        (typeof metadata.first_name === 'string' ? metadata.first_name : '') ||
        (typeof metadata.firstName === 'string' ? metadata.firstName : '')
      ).trim();
      const resolvedLastName = (
        lastName ||
        (typeof metadata.last_name === 'string' ? metadata.last_name : '') ||
        (typeof metadata.lastName === 'string' ? metadata.lastName : '')
      ).trim();
      const combinedName = [resolvedFirstName, resolvedLastName].filter(Boolean).join(' ').trim();
      if (combinedName) {
        displayName = combinedName;
      }

      if (data.session) {
        setSession(data.session);
        sessionRef.current = data.session;
        setUser(data.session.user);
        fetchUserProfile(data.session.user.id);

        // Ensure profile details are persisted post-verification
        try {
          const hasNames = (firstName && firstName.trim()) || (lastName && lastName.trim());
          if (hasNames) {
            const { error: profileUpdateError } = await supabase
              .from('profiles')
              .update({
                ...(firstName ? { first_name: firstName } : {}),
                ...(lastName ? { last_name: lastName } : {}),
              })
              .eq('user_id', data.session.user.id);
            if (profileUpdateError) {
              logger.warn(
                'Profile name update after verification failed',
                profileUpdateError.message,
              );
            }
          }
        } catch (updateErr: unknown) {
          logger.warn('Unexpected error updating profile after verification', updateErr);
        }
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const { error: confirmError } = await supabase.functions.invoke('send-confirmed-email', {
          headers: { Authorization: `Bearer ${session?.access_token}` },
          body: {
            email,
            first_name: firstName || '',
            last_name: lastName || '',
          },
        });
        if (confirmError) {
          logger.error('Failed to send confirmation email', confirmError);
        }
      } catch (confirmErr: unknown) {
        logger.error('Failed to send confirmation email', confirmErr);
      }

      return { error: null, displayName };
    } catch (error: unknown) {
      const message = error instanceof Error && error.message
        ? error.message
        : 'Invalid verification code';
      return { error: new Error(message) };
    }
  };

  const signIn = async (email: string, password: string, token: string, twoFactorCode?: string) => {
    let requestOptions: InvokeOptions | undefined;
    try {
      if (!token) {
        const error = new Error('Captcha verification required');
        toast.error(error.message);
        return { error };
      }

      requestOptions = {
        body: { action: 'signIn', email, password, token, twoFactorCode },
      };
      let { data, error } = await supabase.functions.invoke<{
        session?: Session;
        requires2FA?: boolean;
        error?: string;
      }>('auth-with-captcha', requestOptions);
      if (error?.message === EDGE_FUNCTION_REQUEST_ERROR) {
        logger.warn('Sign in edge function request failed, retrying', {
          url: AUTH_EDGE_FUNCTION_URL,
          options: sanitizeLog(requestOptions),
        });
        ({ data, error } = await supabase.functions.invoke<{
          session?: Session;
          requires2FA?: boolean;
          error?: string;
        }>('auth-with-captcha', requestOptions));
      }

      if (error || data?.error) {
        if (error?.message === EDGE_FUNCTION_REQUEST_ERROR) {
          logger.error('Sign in edge function request failed', error, {
            url: AUTH_EDGE_FUNCTION_URL,
            options: sanitizeLog(requestOptions),
          });
          const friendly = EDGE_FUNCTION_TOAST_MESSAGE;
          toast.error(friendly);
          return { error: new Error(friendly) };
        }
        let errorMessage = data?.error || '';
        if (!errorMessage && error) {
          errorMessage = await parseFunctionError(error, error.message || 'Unknown error');
        } else if (!errorMessage) {
          errorMessage = 'Unknown error';
        }
        const safeMessage = normalizeAuthErrorMessage(errorMessage, 'signIn');
        toast.error(safeMessage);
        return { error: new Error(safeMessage) };
      }

      if (data?.requires2FA) {
        return { error: null, requires2FA: true };
      }

      if (data?.session) {
        // Ensure the client uses the new session before proceeding
        const { error: setSessionError } = await supabase.auth.setSession(data.session);
        if (setSessionError) {
          logger.error('Error setting session during sign in', setSessionError);
          toast.error(setSessionError.message);
          return { error: setSessionError };
        }
        setSession(data.session);
        sessionRef.current = data.session;
        setUser(data.session.user);
        toast.success('Signed in successfully!'); // Centralized success toast

        return { error: null };
      }

      return { error: new Error('Unexpected response from server') };
    } catch (error) {
      if (error instanceof Error && error.message === EDGE_FUNCTION_REQUEST_ERROR) {
        logger.error('Sign in edge function request failed', error, {
          url: AUTH_EDGE_FUNCTION_URL,
          options: sanitizeLog(requestOptions),
        });
        const friendly = EDGE_FUNCTION_TOAST_MESSAGE;
        toast.error(friendly);
        return { error: new Error(friendly) };
      }
      const message = await parseFunctionError(
        error,
        (error instanceof Error && error.message) || 'An unexpected error occurred',
      );
      const safeMessage = normalizeAuthErrorMessage(message, 'signIn');
      toast.error(safeMessage);
      return { error: new Error(safeMessage) };
    }
  };

  const signOut = async () => {
    try {
      const { error } = await supabase.auth.signOut();

      // Clear state immediately regardless of server response
      setUser(null);
      setSession(null);
      sessionRef.current = null;
      setUserProfile(null);

      if (error) {
        // Even if server logout fails, we've cleared local state
        logger.warn('Server logout failed but local state cleared', error.message);
        toast.success('Signed out successfully!');
        return;
      }

      toast.success('Signed out successfully!');
    } catch (error) {
      // Ensure state is cleared even on unexpected errors
      setUser(null);
      setSession(null);
      sessionRef.current = null;
      setUserProfile(null);
      logger.error('Error during sign out', error);
      toast.success('Signed out successfully!');
    }
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    try {
      if (!user) return { error: new Error('No user logged in') };

      // Ensure session is valid before update
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();
      if (sessionError || !session) {
        await supabase.auth.refreshSession();
      }

      const { error } = await supabase.from('profiles').update(updates).eq('user_id', user.id);

      if (error) {
        toast.error(error.message);
        return { error };
      }

      // Refresh profile data
      await fetchUserProfile(user.id);
      toast.success('Profile updated successfully!');
      return { error: null };
    } catch (error) {
      toast.error('An unexpected error occurred');
      return { error: error as Error };
    }
  };

  const refreshAuth = async (retryCount = 0) => {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) {
        logger.error('Auth refresh failed', error);

        // If refresh fails due to invalid token, try to get a fresh session
        if (error.message?.includes('refresh_token') && retryCount < 1) {
          logger.debug('Attempting to get fresh session');
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData.session) {
            return true;
          }
        }
        return false;
      }

      // Update local state with new session
      if (data.session) {
        setSession(data.session);
        sessionRef.current = data.session;
        setUser(data.session.user);

        // Refresh user profile
        if (data.session.user) {
          fetchUserProfile(data.session.user.id);
        }
      }

      return true;
    } catch (error: unknown) {
      logger.error('Auth refresh error', error);
      return false;
    }
  };

  const value = {
    user,
    session,
    userProfile,
    loading,
    error: profileError,
    signUp,
    signIn,
    verifyEmailCode,
    signOut,
    updateProfile,
    refreshAuth,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
