import { useState, useCallback } from 'react';
import { toast } from 'sonner';

interface LoginAttempt {
  email: string;
  attempts: number;
  lastAttempt: number;
  lockedUntil?: number;
}

export const useAccountSecurity = () => {
  const [loginAttempts, setLoginAttempts] = useState<Map<string, LoginAttempt>>(new Map());

  const isAccountLocked = useCallback(
    (email: string): boolean => {
      const attempt = loginAttempts.get(email);
      if (!attempt) return false;

      if (attempt.lockedUntil && Date.now() < attempt.lockedUntil) {
        return true;
      }

      // Reset if lock period has expired
      if (attempt.lockedUntil && Date.now() >= attempt.lockedUntil) {
        setLoginAttempts((prev) => {
          const updated = new Map(prev);
          updated.delete(email);
          return updated;
        });
        return false;
      }

      return false;
    },
    [loginAttempts],
  );

  const recordFailedAttempt = useCallback((email: string) => {
    setLoginAttempts((prev) => {
      const updated = new Map(prev);
      const existing = updated.get(email) || {
        email,
        attempts: 0,
        lastAttempt: 0,
      };

      const newAttempts = existing.attempts + 1;
      const lockoutThreshold = 5;
      const lockoutDuration = 15 * 60 * 1000; // 15 minutes

      if (newAttempts >= lockoutThreshold) {
        updated.set(email, {
          ...existing,
          attempts: newAttempts,
          lastAttempt: Date.now(),
          lockedUntil: Date.now() + lockoutDuration,
        });

        toast.error(`Account locked for 15 minutes due to multiple failed login attempts`);
      } else {
        updated.set(email, {
          ...existing,
          attempts: newAttempts,
          lastAttempt: Date.now(),
        });

        const remaining = lockoutThreshold - newAttempts;
        toast.warning(
          `Invalid credentials. ${remaining} attempts remaining before account lockout.`,
        );
      }

      return updated;
    });
  }, []);

  const recordSuccessfulLogin = useCallback((email: string) => {
    setLoginAttempts((prev) => {
      const updated = new Map(prev);
      updated.delete(email);
      return updated;
    });
  }, []);

  const getRemainingLockTime = useCallback(
    (email: string): number => {
      const attempt = loginAttempts.get(email);
      if (!attempt?.lockedUntil) return 0;

      const remaining = attempt.lockedUntil - Date.now();
      return Math.max(0, remaining);
    },
    [loginAttempts],
  );

  return {
    isAccountLocked,
    recordFailedAttempt,
    recordSuccessfulLogin,
    getRemainingLockTime,
  };
};
