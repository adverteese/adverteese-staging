'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { PaymentVerification } from '@/components/billing/PaymentVerification';
import { SubscriptionStatusCard } from '@/components/billing/SubscriptionStatusCard';
import { useToast } from '@/hooks/use-toast';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { useCurrencyConverter } from '@/hooks/useCurrencyConverter';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import {
  CreditCard,
  Download,
  Crown,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  Star,
} from 'lucide-react';
import { Link } from '@/lib/navigation';
import type { AppProtectedBillingPageSubscriptionPlan as SubscriptionPlan, AppProtectedBillingPageSubscription as Subscription, AppProtectedBillingPagePayment as Payment, AppProtectedBillingPagePaymentMetadata as PaymentMetadata, AppProtectedBillingPageFeaturedAdSummary as FeaturedAdSummary } from '@/types/pages/protected-billing';


const Billing = () => {
  const { user } = useAuth();
  const { formatCurrency } = useCurrencyConverter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [planMap, setPlanMap] = useState<Record<string, SubscriptionPlan>>({});
  const [featuredAdMap, setFeaturedAdMap] = useState<Record<string, FeaturedAdSummary>>({});
  const { subscriptionStatus } = useSubscriptionStatus();
  const { settings, loading: settingsLoading } = useSystemSettings();

  const paymentsDisabled = !settingsLoading && settings && !settings.stripeEnabled;

  const hasActiveSubscription = Boolean(subscription && !subscriptionStatus.isExpired);
  const plan = subscription?.subscription_plans;
  const derivedPlan = (hasActiveSubscription ? plan : null) ?? subscriptionStatus.plan ?? null;
  const displayCurrency = 'USD';
  const billingInterval =
    subscription?.billing_interval ?? subscriptionStatus.billingInterval ?? 'monthly';
  const billingSuffix = billingInterval === 'yearly' ? 'year' : 'month';

  const monthlyPlanPrice =
    derivedPlan != null
      ? typeof derivedPlan.price === 'number'
        ? derivedPlan.price
        : Number(derivedPlan.price)
      : null;
  const rawYearlyPrice =
    derivedPlan != null && 'price_yearly' in derivedPlan ? derivedPlan.price_yearly : null;
  const yearlyPlanPrice =
    rawYearlyPrice != null
      ? typeof rawYearlyPrice === 'number'
        ? rawYearlyPrice
        : rawYearlyPrice != null
          ? Number(rawYearlyPrice)
          : null
      : null;
  const displayPrice =
    billingInterval === 'yearly'
      ? Number.isFinite(yearlyPlanPrice ?? NaN)
        ? yearlyPlanPrice
        : null
      : Number.isFinite(monthlyPlanPrice ?? NaN)
        ? monthlyPlanPrice
        : null;
  const priceUnavailableLabel =
    billingInterval === 'yearly' ? 'Yearly price unavailable' : 'Price unavailable';

  const expiresAtDateRaw = subscriptionStatus.expiresAt
    ? new Date(subscriptionStatus.expiresAt)
    : subscription?.expires_at
      ? new Date(subscription.expires_at)
      : null;
  const isSubscriptionExpired =
    subscriptionStatus.isExpired ||
    subscription?.status === 'expired' ||
    (expiresAtDateRaw ? expiresAtDateRaw.getTime() <= Date.now() : false);

  const formatStatusLabel = (status?: string | null) => {
    if (!status) return 'Active';
    return status
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  };

  const displayExpiresAt = hasActiveSubscription ? expiresAtDateRaw : null;
  const statusLabel = hasActiveSubscription
    ? formatStatusLabel(subscription?.status ?? 'active')
    : 'Free plan';
  const statusColorClass =
    hasActiveSubscription && isSubscriptionExpired ? 'text-red-600' : 'text-green-600';
  const billingCycleLabel = hasActiveSubscription
    ? isSubscriptionExpired
      ? 'Expired On'
      : 'Next Billing'
    : 'Plan Access';
  const billingCycleValue = hasActiveSubscription
    ? displayExpiresAt
      ? displayExpiresAt.toLocaleDateString()
      : 'Not applicable'
    : 'Ongoing access';

  const fetchBillingData = useCallback(async () => {
    if (!user) return;

    try {
      // Fetch subscription and profile concurrently
      const [subResult, paymentsResult] = await Promise.all([
        supabase
          .from('user_subscriptions')
          .select(
            `
            id,
            plan_id,
            status,
            started_at,
            expires_at,
            billing_interval,
            subscription_plans (
              name,
              price,
              price_yearly,
              description,
              ad_limit,
              features,
              tier,
              currency
            )
          `,
          )
          .eq('user_id', user.id)
          .order('started_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('payments')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      setSubscription(subResult.data as Subscription | null);
      const paymentData = paymentsResult.data || [];
      setPayments(paymentData);

      const planIds = Array.from(
        new Set(
          paymentData
            .map((p) => p.metadata?.plan_id)
            .filter((id): id is string => typeof id === 'string'),
        ),
      );
      const featuredIds = Array.from(
        new Set(
          paymentData
            .map((p) => p.metadata?.featured_ad_id)
            .filter((id): id is string => typeof id === 'string'),
        ),
      );

      if (planIds.length > 0) {
        const { data: plansData, error: plansError } = await supabase
          .from('subscription_plans')
          .select(
            `id, name, price, price_yearly, description, ad_limit, features, tier, currency`,
          )
          .in('id', planIds);

        if (plansError) throw plansError;

        const lookup: Record<string, SubscriptionPlan> = {};
        (plansData || []).forEach((plan) => {
          lookup[plan.id] = plan as SubscriptionPlan;
        });
        setPlanMap(lookup);
      } else {
        setPlanMap({});
      }

      if (featuredIds.length > 0) {
        const { data: adsData, error: adsError } = await supabase
          .from('ads')
          .select('id, title')
          .in('id', featuredIds);

        if (adsError) throw adsError;

        const adLookup: Record<string, FeaturedAdSummary> = {};
        (adsData || []).forEach((ad) => {
          if (ad && typeof ad.id === 'string') {
            const { id, title } = ad as { id: string; title: string | null };
            adLookup[id] = { id, title: title ?? null };
          }
        });
        setFeaturedAdMap(adLookup);
      } else {
        setFeaturedAdMap({});
      }
    } catch (error) {
      console.error('Error fetching billing data:', error);
      toast({
        title: 'Error',
        description: 'Failed to load billing information',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    fetchBillingData();
  }, [fetchBillingData]);

  if (paymentsDisabled) {
    return (
      <DashboardLayout title="Billing & Subscription">
        <div className="p-8 text-center text-muted-foreground flex flex-col items-center gap-2">
          <AlertCircle className="w-6 h-6 text-yellow-600" />
          Payments are currently disabled. Please try again later.
        </div>
      </DashboardLayout>
    );
  }

  const handleManageSubscription = async () => {
    try {
      // Call customer portal edge function
      const { data, error } = await supabase.functions.invoke('customer-portal', {
        headers: {
          Authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token}`,
        },
      });

      if (error) throw error;

      if (data?.url) {
        window.open(data.url, '_blank');
      }
    } catch (error) {
      console.error('Error opening customer portal:', error);
      toast({
        title: 'Error',
        description: 'Failed to open subscription management',
        variant: 'destructive',
      });
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'failed':
        return 'bg-red-100 text-red-800';
      case 'paused':
        return 'bg-blue-100 text-blue-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-4 h-4" />;
      case 'pending':
        return <AlertCircle className="w-4 h-4" />;
      case 'failed':
        return <AlertCircle className="w-4 h-4" />;
      default:
        return <AlertCircle className="w-4 h-4" />;
    }
  };

  // Derived currency formatting is handled inline where needed

  if (loading) {
    return (
      <DashboardLayout title="Billing & Subscription">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  const lastPlanPayment = payments.find(
    (payment) =>
      payment.status === 'completed' &&
      (payment.metadata?.payment_type ?? 'plan_purchase') === 'plan_purchase',
  );
  const lastPaymentLabel = lastPlanPayment
    ? new Date(lastPlanPayment.created_at).toLocaleDateString()
    : 'No payments yet';

  return (
    <DashboardLayout
      title="Billing & Subscription"
      subtitle="Manage your subscription and payment history"
      actions={
        <div className="flex gap-2">
          <PaymentVerification />
          <Button asChild>
            <Link to="/pricing">
              <Crown className="w-4 h-4 mr-2" />
              Upgrade Plan
            </Link>
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <SubscriptionStatusCard />

        {/* Current Subscription */}
        <section className="grid gap-4 lg:grid-cols-[2fr,1fr]">
          <Card
            className={
              derivedPlan?.tier !== 'free' && hasActiveSubscription
                ? 'border-primary/20 bg-gradient-to-r from-primary/5 to-transparent'
                : undefined
            }
          >
            <CardHeader>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Crown className="w-5 h-5 text-primary" />
                    {derivedPlan?.name ?? 'Free Plan'}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground mt-2">
                    {derivedPlan?.description ??
                      (derivedPlan?.tier === 'free'
                        ? 'Basic plan with limited features.'
                        : 'Free-tier benefits are active. Upgrade anytime to unlock premium automation, AI tools, and analytics.')}
                  </p>
                </div>
                <Badge variant="secondary" className="text-primary bg-primary/10 whitespace-nowrap">
                  {derivedPlan?.tier === 'free'
                    ? 'Free'
                    : displayPrice != null
                      ? `${formatCurrency(displayPrice, displayCurrency)}/${billingSuffix}`
                      : priceUnavailableLabel}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Status</p>
                  <div className="flex items-center gap-2 mt-2">
                    {hasActiveSubscription && isSubscriptionExpired ? (
                      <AlertCircle className={`h-4 w-4 ${statusColorClass}`} />
                    ) : (
                      <CheckCircle className={`h-4 w-4 ${statusColorClass}`} />
                    )}
                    <span className={`text-sm font-semibold ${statusLabel === 'Free plan' ? 'text-green-600' : statusColorClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{billingCycleLabel}</p>
                  <p className="text-base font-semibold mt-2">{billingCycleValue}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Last Payment</p>
                  <p className="text-base font-semibold mt-2">{lastPaymentLabel}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Ad usage</p>
                  <div className="mt-2">
                    <div className="flex justify-between text-sm">
                      <span>{subscriptionStatus.adsCreated} used</span>
                      <span>{subscriptionStatus.adLimit === -1 ? '∞' : subscriptionStatus.adLimit} limit</span>
                    </div>
                    {subscriptionStatus.adLimit > 0 && (
                      <Progress
                        value={(subscriptionStatus.adsCreated / subscriptionStatus.adLimit) * 100}
                        className="mt-2 h-2"
                      />
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-4 border-t pt-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="text-sm text-muted-foreground">
                  {subscription?.started_at
                    ? `Started on ${new Date(subscription.started_at).toLocaleDateString()}`
                    : 'Free plan benefits are active across your account.'}
                </div>
                {subscription && hasActiveSubscription ? (
                  <Button onClick={handleManageSubscription} variant="outline" className="w-full sm:w-auto">
                    <ExternalLink className="w-4 h-4 mr-2" />
                    Manage Subscription
                  </Button>
                ) : (
                  <Button asChild variant="default" className="w-full sm:w-auto">
                    <Link to="/pricing">
                      <Crown className="w-4 h-4 mr-2" />
                      Upgrade Plan
                    </Link>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="space-y-4">
            <CardHeader>
              <CardTitle>Plan Features<InfoTip term="planFeatures" /></CardTitle>
              <CardDescription>
                {hasActiveSubscription
                  ? 'Highlights from your current plan.'
                  : 'Free plan benefits currently applied.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-lg border p-3">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="text-sm">
                    {derivedPlan?.ad_limit === -1
                      ? 'Unlimited ads'
                      : `Up to ${derivedPlan?.ad_limit ?? 2} ads`}
                  </span>
                </div>
                <div className="flex items-center gap-3 rounded-lg border p-3">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="text-sm">Priority support</span>
                </div>
                <div className="flex items-center gap-3 rounded-lg border p-3">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="text-sm">Advanced analytics</span>
                </div>
                <div className="flex items-center gap-3 rounded-lg border p-3">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="text-sm">Premium ad placements</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Payment History */}
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="w-5 h-5" />
                <span>Payment History</span>
              </CardTitle>
              <Button
                variant="outline"
                size="sm"
                disabled
                title="Export is coming soon"
                className="w-full sm:w-auto"
              >
                <Download className="w-4 h-4 mr-2" />
                Export
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {payments.length > 0 ? (
              <div className="space-y-4">
                {payments.map((payment) => {
                  const planId = payment.metadata?.plan_id;
                  const planForPayment = planId ? planMap[planId] : undefined;
                  const paymentTypeRaw = (payment.metadata?.payment_type as string | undefined) ?? 'plan_purchase';
                  const paymentType = paymentTypeRaw.toLowerCase();
                  const isFeaturedPayment = paymentType === 'featured_ad';
                  const leadingIcon = isFeaturedPayment ? (
                    <Star className="w-5 h-5 text-amber-500" />
                  ) : (
                    <CreditCard className="w-5 h-5 text-primary" />
                  );
                  const typeBadgeClass = isFeaturedPayment
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300'
                    : 'bg-primary/10 text-primary';
                  const typeLabel = isFeaturedPayment ? 'Featured Placement' : 'Subscription';
                  const amountValue =
                    typeof payment.amount === 'number'
                      ? payment.amount
                      : Number.parseFloat(String(payment.amount ?? '0'));
                  const formattedAmount = formatCurrency(
                    Number.isFinite(amountValue) ? amountValue : 0,
                    displayCurrency,
                  );
                  let typeDescription = planForPayment?.name ?? null;
                  const billingIntervalLabel =
                    payment.metadata?.billing_interval === 'yearly' ? 'Yearly' : 'Monthly';

                  if (isFeaturedPayment) {
                    const adId = payment.metadata?.featured_ad_id;
                    const adTitle = adId ? featuredAdMap[adId]?.title : null;
                    const featuredDaysRaw = payment.metadata?.featured_days;
                    const featuredDays =
                      typeof featuredDaysRaw === 'number'
                        ? featuredDaysRaw
                        : Number.parseInt(String(featuredDaysRaw ?? '0'), 10);
                    const daySuffix =
                      Number.isFinite(featuredDays) && featuredDays > 0
                        ? `${featuredDays} day${featuredDays === 1 ? '' : 's'}`
                        : null;
                    if (adTitle || daySuffix) {
                      typeDescription = `${adTitle ?? 'Featured ad'}${daySuffix ? ` • ${daySuffix}` : ''}`;
                    } else {
                      typeDescription = 'Featured ad placement';
                    }
                  }

                  return (
                    <div
                      key={payment.id}
                      className="flex flex-col gap-4 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-4">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                            isFeaturedPayment ? 'bg-amber-100 dark:bg-amber-900/40' : 'bg-primary/10'
                          }`}
                        >
                          {leadingIcon}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium break-words">{formattedAmount}</p>
                          <p className="text-sm text-muted-foreground">
                            {new Date(payment.created_at).toLocaleDateString()}
                          </p>
                          {typeDescription && (
                            <p className="mt-1 text-xs text-muted-foreground break-words">
                              {typeDescription}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                            <Badge className={`${typeBadgeClass} flex items-center gap-1`}>
                              {isFeaturedPayment ? (
                                <Star className="w-3 h-3" />
                              ) : (
                                <CreditCard className="w-3 h-3" />
                              )}
                              <span>{typeLabel}</span>
                            </Badge>
                            {!isFeaturedPayment && (
                              <Badge variant="outline">{billingIntervalLabel}</Badge>
                            )}
                            <Badge className={getStatusColor(payment.status)}>
                              <div className="flex items-center space-x-1">
                                {getStatusIcon(payment.status)}
                                <span className="capitalize">{payment.status}</span>
                              </div>
                            </Badge>
                        </div>
                        <Button variant="ghost" size="sm" className="self-end">
                          <Download className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-8">
                <CreditCard className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-medium mb-2">No payment history</h3>
                <p className="text-muted-foreground">
                  Your payment history will appear here once you make a purchase
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Billing;

