// How it works: Guards protected routes by enforcing authentication, role requirements,
// and signalling expired subscriptions with a modal while leaving core dashboard functionality
// available. Paid-only features remain gated downstream via subscriptionStatus checks.
// How to run: Use as a wrapper in route definitions within the React Router configuration.
// Assumptions: Auth and subscription contexts are available and return consistent state values.
// Limits: Does not handle billing workflows; relies on upstream hooks for accurate subscription data.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from '@/lib/navigation';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import SubscriptionExpiredModal from '@/components/subscription/SubscriptionExpiredModal';
import logger from '@/lib/logger';
import { useToast } from '@/hooks/use-toast';

type UserRole = 'user' | 'admin' | 'sub_admin';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireRole?: UserRole;
  allowedRoles?: UserRole[];
  redirectTo?: string;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requireRole,
  allowedRoles,
  redirectTo = '/auth',
}) => {
  const { user, userProfile, loading } = useAuth();
  const { subscriptionStatus, loading: subscriptionLoading } = useSubscriptionStatus();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const userRole = (userProfile?.role ?? null) as UserRole | null;
  const userId = user?.id ?? null;
  const loginMarker = user?.last_sign_in_at ?? user?.created_at ?? 'unknown';
  const toastStorageKey = userId ? `subscription-expired-toast:${userId}:${loginMarker}` : null;
  const expiryAckKey = userId ? `subscription-expiry-ack:${userId}` : null;
  const [hasAcknowledgedExpiry, setHasAcknowledgedExpiry] = useState(false);
  const [isExpiryModalOpen, setIsExpiryModalOpen] = useState(false);
  const [hasPersistentAcknowledgement, setHasPersistentAcknowledgement] = useState(false);

  const isLoading = loading || subscriptionLoading;

  const isSubscriptionExpired =
    subscriptionStatus.isExpired &&
    userProfile?.role !== 'admin' &&
    userProfile?.role !== 'sub_admin';

  useEffect(() => {
    if (!expiryAckKey) {
      setHasPersistentAcknowledgement(false);
      return;
    }

    if (typeof window === 'undefined') {
      return;
    }

    const storedValue = window.localStorage.getItem(expiryAckKey);
    const acknowledged = Boolean(storedValue);
    setHasPersistentAcknowledgement(acknowledged);
    if (acknowledged) {
      setHasAcknowledgedExpiry(true);
    } else if (!isSubscriptionExpired) {
      setHasAcknowledgedExpiry(false);
    }
  }, [expiryAckKey, isSubscriptionExpired]);

  useEffect(() => {
    if (isSubscriptionExpired) {
      if (!hasAcknowledgedExpiry && !hasPersistentAcknowledgement) {
        setIsExpiryModalOpen(true);
      }
    } else {
      setHasAcknowledgedExpiry(false);
      setIsExpiryModalOpen(false);
    }
  }, [hasAcknowledgedExpiry, hasPersistentAcknowledgement, isSubscriptionExpired]);

  useEffect(() => {
    if (!isSubscriptionExpired || !toastStorageKey || hasPersistentAcknowledgement) {
      return;
    }

    if (typeof window === 'undefined') {
      return;
    }

    const hasShownToast = window.sessionStorage.getItem(toastStorageKey);
    if (!hasShownToast) {
      toast({
        title: 'Subscription expired',
        description: 'You have been moved to the free plan. Visit Billing to restore premium tools.',
        variant: 'destructive',
      });
      window.sessionStorage.setItem(toastStorageKey, new Date().toISOString());
    }
  }, [hasPersistentAcknowledgement, isSubscriptionExpired, toast, toastStorageKey]);

  const expiredPlanName =
    subscriptionStatus.expiredPlan?.name ?? subscriptionStatus.plan?.name ?? null;

  const permittedRoles = useMemo(() => {
    const roles = new Set<UserRole>();
    if (requireRole) roles.add(requireRole);
    allowedRoles?.forEach((role) => roles.add(role));
    return Array.from(roles);
  }, [requireRole, allowedRoles]);

  const hasRoleRequirement = permittedRoles.length > 0;
  const roleSatisfied =
    !hasRoleRequirement ||
    (!!userRole && permittedRoles.includes(userRole)) ||
    (!!userRole && permittedRoles.includes('admin') && userRole === 'sub_admin');

  useEffect(() => {
    if (loading) {
      return;
    }

    if (!user) {
      if (location.pathname !== redirectTo) {
        navigate(redirectTo);
      }
      return;
    }

    // Redirect admin users to admin dashboard if they access regular dashboard
    if (!requireRole && userRole === 'admin' && window.location.pathname === '/dashboard') {
      if (location.pathname !== '/admin/dashboard') {
        navigate('/admin/dashboard');
      }
      return;
    }

    if (hasRoleRequirement && !userRole) {
      // Wait for user profile to load before enforcing role requirements
      return;
    }

    if (hasRoleRequirement && !roleSatisfied) {
      if (userRole === 'admin' || userRole === 'sub_admin') {
        if (location.pathname !== '/admin/dashboard') {
          navigate('/admin/dashboard');
        }
      } else {
        if (location.pathname !== '/dashboard') {
          navigate('/dashboard');
        }
      }
    }
  }, [
    hasRoleRequirement,
    roleSatisfied,
    loading,
    navigate,
    redirectTo,
    requireRole,
    user,
    userRole,
    location.pathname,
  ]);

  useEffect(() => {
    if (isLoading || !isSubscriptionExpired || !userId) {
      return;
    }

    logger.warn('Subscription expired - limiting premium functionality', {
      userId,
      plan: expiredPlanName,
      expiredAt: subscriptionStatus?.expiresAt ?? null,
    });
  }, [
    expiredPlanName,
    isLoading,
    isSubscriptionExpired,
    subscriptionStatus?.expiresAt,
    userId,
  ]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" role="status" aria-live="polite" aria-label="Loading content">
        <Loader2 className="h-8 w-8 animate-spin text-primary" focusable="false" aria-hidden="true" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  if (hasRoleRequirement && (!userRole || !roleSatisfied)) {
    return null;
  }

  return (
    <>
      <SubscriptionExpiredModal
        open={isExpiryModalOpen}
        onDismiss={() => {
          setIsExpiryModalOpen(false);
          setHasAcknowledgedExpiry(true);
          if (expiryAckKey && typeof window !== 'undefined') {
            window.localStorage.setItem(expiryAckKey, new Date().toISOString());
            setHasPersistentAcknowledgement(true);
          }
        }}
        planName={expiredPlanName}
        expiredAt={subscriptionStatus.expiresAt}
      />
      {children}
    </>
  );
};

