// @ts-nocheck
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useCurrencyConverter } from '@/hooks/useCurrencyConverter';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar, CreditCard, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import logger from '@/lib/logger';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';

interface Subscription {
  id: string;
  status: string;
  started_at: string;
  expires_at: string | null;
  billing_interval?: 'monthly' | 'yearly' | null;
  subscription_plans: {
    name: string;
    tier: string;
    price: number;
    price_yearly?: number | null;
  };
}

export const SubscriptionStatusCard = () => {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { user, session } = useAuth();
  const { formatCurrency } = useCurrencyConverter();
  const { subscriptionStatus } = useSubscriptionStatus();

  const fetchSubscription = useCallback(async () => {
    if (!user || !session?.access_token) {
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('user_subscriptions')
        .select(
          `
          id,
          status,
          started_at,
          expires_at,
          billing_interval,
            subscription_plans (
              name,
              tier,
              price,
              price_yearly
            )
        `,
        )
        .eq('user_id', user.id)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        logger.error('Error fetching subscription', error);
        return;
      }

      setSubscription(data);
    } catch (error) {
      logger.error('Error fetching subscription', error);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, user]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);

    try {
      // Always try refreshing first to avoid stale/expired access tokens.
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      let accessToken = refreshed?.session?.access_token || undefined;
      if (!accessToken) {
        if (refreshError) {
          logger.warn('refreshSession failed before billing refresh', refreshError);
        }
        const { data: sessionData } = await supabase.auth.getSession();
        accessToken = sessionData?.session?.access_token || session?.access_token || undefined;
      }

      if (!accessToken) {
        toast.error('Session expired. Please sign in again.');
        return;
      }

      const invokeHeaders = {
        Authorization: `Bearer ${accessToken}`,
      };

      // First sync existing payments
      const { error: syncError } = await supabase.functions.invoke('sync-payments', {
        headers: invokeHeaders,
      });
      if (syncError) logger.warn('Sync warning', syncError);

      // Then verify payment status
      const { error: verifyError } = await supabase.functions.invoke('verify-payment-status', {
        headers: invokeHeaders,
      });
      if (verifyError) logger.warn('Verify warning', verifyError);

      // Finally refresh subscription data
      await fetchSubscription();

      toast.success('Subscription status updated');
    } catch (error) {
      logger.error('Error refreshing subscription', error);
      toast.error('Failed to refresh subscription status');
    } finally {
      setRefreshing(false);
    }
  }, [session?.access_token, fetchSubscription]);

  useEffect(() => {
    if (!session?.access_token || !user) {
      setLoading(false);
      return undefined;
    }

    fetchSubscription();

    const handleBillingRefresh = () => {
      fetchSubscription();
    };

    const subscriptionChannel = supabase
      .channel('subscription-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_subscriptions',
        },
        () => {
          logger.debug('Subscription changed, refreshing');
          fetchSubscription();
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'payments',
        },
        () => {
          logger.debug('Payment changed, refreshing subscription');
          setTimeout(fetchSubscription, 1000);
        },
      )
      .subscribe();

    window.addEventListener('billing-refresh', handleBillingRefresh);

    return () => {
      window.removeEventListener('billing-refresh', handleBillingRefresh);
      supabase.removeChannel(subscriptionChannel);
    };
  }, [session?.access_token, user, fetchSubscription]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-success/10 text-success border-success/20';
      case 'cancelled':
        return 'bg-destructive/10 text-destructive border-destructive/20';
      case 'expired':
        return 'bg-orange-500/10 text-orange-600 border-orange-500/20';
      case 'paused':
        return 'bg-blue-500/10 text-blue-600 border-blue-500/20';
      default:
        return 'bg-gray-500/10 text-gray-600 border-gray-500/20';
    }
  };

  const hasExpired = subscription?.expires_at
    ? new Date(subscription.expires_at).getTime() <= Date.now()
    : false;

  const activeSubscriptionPlan = !hasExpired ? subscription?.subscription_plans : null;
  const currentPlan = activeSubscriptionPlan ?? subscriptionStatus.plan;
  const previousPlan =
    subscriptionStatus.expiredPlan || (hasExpired ? subscription?.subscription_plans : null);

  const displayCurrency = 'USD';
  const billingInterval =
    subscription?.billing_interval === 'yearly' ? 'yearly' : 'monthly';
  const billingSuffix = billingInterval === 'yearly' ? 'year' : 'month';

  const formatPlanPrice = (plan?: { tier?: string; price?: number; price_yearly?: number | null } | null) => {
    if (!plan || (plan as { tier?: string }).tier === 'free') {
      return 'Free';
    }
    const monthlyPrice = typeof plan.price === 'number' ? plan.price : null;
    const yearlyPrice =
      typeof plan.price_yearly === 'number' ? plan.price_yearly : null;
    const priceToShow = billingInterval === 'yearly' ? yearlyPrice : monthlyPrice;

    if (priceToShow !== null) {
      return `${formatCurrency(priceToShow, displayCurrency)} / ${billingSuffix}`;
    }
    return billingInterval === 'yearly' ? 'Yearly price unavailable' : 'Price unavailable';
  };

  const currentPlanPriceLabel = formatPlanPrice(currentPlan as { tier?: string; price?: number; price_yearly?: number | null } | null);
  const previousPlanPriceLabel = previousPlan
    ? formatPlanPrice(previousPlan as { tier?: string; price?: number; price_yearly?: number | null })
    : null;
  const previousPlanExpiredLabel = subscriptionStatus.expiresAt
    ? new Date(subscriptionStatus.expiresAt).toLocaleDateString()
    : subscription?.expires_at
      ? new Date(subscription.expires_at).toLocaleDateString()
      : null;

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            Subscription Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="animate-pulse">
            <div className="h-4 bg-muted rounded w-3/4 mb-2"></div>
            <div className="h-4 bg-muted rounded w-1/2"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            Subscription Status
          </div>
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </CardTitle>
        <CardDescription>Your current subscription details and status</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs uppercase text-muted-foreground">Current plan</p>
              <h3 className="font-semibold text-lg">{currentPlan?.name ?? 'Free Plan'}</h3>
              <p className="text-sm text-muted-foreground">{currentPlanPriceLabel}</p>
            </div>
            <Badge className={getStatusColor('active')}>Active</Badge>
          </div>
          {subscription?.started_at && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Calendar className="w-4 h-4" />
              Started on {new Date(subscription.started_at).toLocaleDateString()}
            </p>
          )}
        </section>

        {previousPlan ? (
          <section className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Previous plan</p>
                <h3 className="font-semibold text-lg">{previousPlan.name ?? 'Previous Plan'}</h3>
                <p className="text-sm text-muted-foreground">{previousPlanPriceLabel}</p>
              </div>
              <Badge className={getStatusColor('expired')}>Expired</Badge>
            </div>
            {previousPlanExpiredLabel && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Calendar className="w-4 h-4" />
                Expired on {previousPlanExpiredLabel}
              </p>
            )}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
};
