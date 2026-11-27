// @ts-nocheck
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Check, Star, Crown, Zap, Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { useNavigate } from '@/lib/navigation';
import { motion } from 'framer-motion';
import { InfoTip } from '@/components/ui/info-tip';
import {
  currencyForCountry,
  detectViewerCountry,
  estimateLocal,
  formatMoney,
  isUkViewer,
} from '@/utils/viewerCurrency';
import { PREMIUM_EXTRAS, planFeatureGroup } from '@/utils/planFeatures';

type BillingInterval = 'monthly' | 'yearly';

interface Plan {
  id: string;
  name: string;
  tier: string;
  price: number;
  currency: string;
  description: string;
  ad_limit: number;
  ai_generation_enabled: boolean;
  ai_generation_credits?: number | null;
  ai_generation_credits_yearly?: number | null;
  advanced_features_enabled: boolean;
  max_platforms: number;
  max_duration_days: number;
  allowed_platforms: string[];
  features: string[];
  platform_support?: string[] | null;
  is_active: boolean;
  price_gbp?: number | null;
  price_yearly_gbp?: number | null;
  yearly_price?: number | null;
  annual_price?: number | null;
  price_yearly?: number | null;
  price_annual?: number | null;
  supports_yearly?: boolean;
  yearly_discount_percentage?: number | null;
  annual_discount_percentage?: number | null;
  [key: string]: unknown;
}

interface MultiCurrencyPricingProps {
  selectedCurrency?: string;
  selectedPlatform: string;
  onPlanSelect?: (plan: Plan, currency: string) => void;
}

const ADVERTEESE_PLATFORMS = [
  'google_ads',
  'facebook_ads',
  'instagram_ads',
  'tiktok_ads',
  'youtube_ads',
];

const BILLING_OPTIONS: Array<{
  value: BillingInterval;
  label: string;
  helper: string;
}> = [
  { value: 'monthly', label: 'Monthly', helper: 'Pay per month' },
  { value: 'yearly', label: 'Yearly', helper: '12 months · 1 checkout' },
];

const normalizePlanLimits = (plan: Plan): Plan => {
  if (plan.tier === 'free') {
    return {
      ...plan,
      max_platforms: 0,
      allowed_platforms: [],
      max_duration_days: 0,
      ad_limit: plan.ad_limit ?? 0,
    };
  }

  return {
    ...plan,
    max_platforms: -1,
    max_duration_days: -1,
    allowed_platforms: ADVERTEESE_PLATFORMS,
    ad_limit: -1,
  };
};

export const MultiCurrencyPricing = ({
  selectedCurrency = 'USD',
  selectedPlatform,
  onPlanSelect,
}: MultiCurrencyPricingProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { subscriptionStatus } = useSubscriptionStatus();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');
  const billingCurrency = selectedCurrency.toUpperCase();

  // UK visitors see and pay pounds. Everyone else sees dollars, with an
  // estimate in their own currency (the real local amount is set by Stripe).
  const [viewerCountry, setViewerCountry] = useState<string | null>(null);
  const [usdRates, setUsdRates] = useState<Record<string, number> | null>(null);
  const isUk = isUkViewer(viewerCountry);
  const localCurrency = currencyForCountry(viewerCountry);

  useEffect(() => {
    try {
      setViewerCountry(
        detectViewerCountry(
          navigator.language,
          Intl.DateTimeFormat().resolvedOptions().timeZone,
        ),
      );
    } catch {
      setViewerCountry(null);
    }
  }, []);

  useEffect(() => {
    if (isUk || !localCurrency || localCurrency === 'USD') return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.functions.invoke('public-currency-rates');
        if (!cancelled && data?.rates && typeof data.rates === 'object') {
          setUsdRates(data.rates as Record<string, number>);
        }
      } catch {
        // No estimate is shown if rates cannot be loaded.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isUk, localCurrency]);

  const fetchPlans = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('price', { ascending: true });

      if (data) {
        const formattedPlans = data.map((plan) =>
          normalizePlanLimits({
            ...plan,
            features: Array.isArray(plan.features)
              ? plan.features
              : typeof plan.features === 'string'
                ? JSON.parse(plan.features)
                : ['Basic features'],
          }),
        );
        setPlans(formattedPlans);
      }
    } catch (error) {
      console.error('Error fetching plans:', error);
      toast({
        title: 'Error',
        description: 'Failed to load pricing plans',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const usesPounds = (plan: Plan) =>
    isUk && Number.isFinite(Number(plan.price_gbp)) && Number(plan.price_gbp) > 0;

  const getPriceForCurrency = (plan: Plan) => {
    const price = usesPounds(plan) ? plan.price_gbp : plan.price;
    const numericPrice = typeof price === 'number' ? price : Number(price);
    if (!Number.isFinite(numericPrice)) {
      return null;
    }

    return numericPrice;
  };

  const YEARLY_PRICE_FIELDS = [
    'yearly_price',
    'annual_price',
    'price_yearly',
    'price_annual',
    'yearlyPrice',
    'annualPrice',
  ] as const;

  const coerceToNumber = (value: unknown) => {
    const numericValue = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numericValue)) {
      return null;
    }

    return numericValue;
  };

  const getYearlyPrice = (plan: Plan) => {
    if (plan.supports_yearly === false || plan.tier === 'free') {
      return null;
    }

    if (usesPounds(plan)) {
      const gbpYearly = coerceToNumber(plan.price_yearly_gbp);
      if (gbpYearly !== null && gbpYearly > 0) return gbpYearly;
    } else {
      // Dollar yearly price comes from the plan's own yearly fields below.
    }

    for (const field of YEARLY_PRICE_FIELDS) {
      if (usesPounds(plan)) break;
      const candidate = coerceToNumber(plan[field as keyof Plan]);
      if (candidate !== null) {
        return candidate;
      }
    }

    const monthly = getPriceForCurrency(plan);
    if (monthly === null) {
      return null;
    }

    return Number((monthly * 12).toFixed(2));
  };

  const getBillingPrice = (plan: Plan, interval: BillingInterval) =>
    interval === 'yearly' ? getYearlyPrice(plan) : getPriceForCurrency(plan);

  const getCurrencySymbol = (plan: Plan) => (usesPounds(plan) ? '£' : '$');

  const handlePayment = async (plan: Plan) => {
    if (!user) {
      navigate('/auth');
      return;
    }

    if (plan.tier === 'free') {
      toast({
        title: 'Free Plan',
        description: "You're already on the free plan!",
      });
      return;
    }

    const isYearlySelection = billingInterval === 'yearly';
    const isCurrentPlan = subscriptionStatus.isActive && subscriptionStatus.plan?.id === plan.id;
    const isSamePlanSameCadence = isCurrentPlan && !isYearlySelection;

    if (billingInterval === 'yearly' && (plan.supports_yearly === false || plan.tier === 'free')) {
      toast({
        title: 'Yearly billing unavailable',
        description: 'This plan is limited to monthly billing. Choose Monthly to continue.',
        variant: 'destructive',
      });
      return;
    }

    // Block duplicate monthly purchases of the same plan
    if (isSamePlanSameCadence) {
      toast({
        title: 'Already Subscribed',
        description: "You're already subscribed to this plan!",
        variant: 'destructive',
      });
      return;
    }

    // Check for downgrade scenario
    const currentPlanPrice = getPriceForCurrency(
      subscriptionStatus.plan ||
        ({
          price: 0,
          currency: billingCurrency,
        } as Plan),
  );
    const newPlanPrice = getPriceForCurrency(plan);

    if (
      subscriptionStatus.isActive &&
      !isYearlySelection &&
      newPlanPrice !== null &&
      currentPlanPrice !== null &&
      newPlanPrice < currentPlanPrice
    ) {
      toast({
        title: 'Downgrade Detected',
        description:
          'This would be a downgrade. Your current plan will remain active until it expires, then the new plan will take effect.',
      });
    }

    setIsLoading(plan.id);
    const planPrice = getBillingPrice(plan, billingInterval);

    if (planPrice === null) {
      toast({
        title: 'Conversion Error',
        description: 'Pricing not available for the selected billing cycle. Please try again later.',
        variant: 'destructive',
      });
      setIsLoading(null);
      return;
    }

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      let accessToken = sessionData.session?.access_token ?? null;
      if (!accessToken) {
        const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
        accessToken = refreshed.session?.access_token ?? null;
        if (refreshError || !accessToken) {
          toast({
            title: 'Authentication required',
            description: 'Your session has expired. Please sign in again.',
            variant: 'destructive',
          });
          navigate('/auth?tab=signin');
          setIsLoading(null);
          return;
        }
      }

      if (sessionError) {
        console.warn('Initial session lookup failed before Stripe checkout', sessionError);
      }

      const { data, error } = await supabase.functions.invoke('create-stripe-payment', {
        body: {
          planId: plan.id,
          // The server works out the real price and currency from the saved plan.
          viewerCountry,
          platform: selectedPlatform,
          paymentType: 'plan_purchase',
          billingInterval,
        },
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (error) throw error;

      if (data?.url && typeof window !== 'undefined') {
        window.location.href = data.url;
      } else {
        toast({
          title: 'Payment Error',
          description: 'Unable to start checkout. Please try again.',
          variant: 'destructive',
        });
      }

      if (onPlanSelect) {
        onPlanSelect(plan, billingCurrency);
      }
    } catch (error: unknown) {
      console.error('Payment error:', error);
      toast({
        title: 'Payment Error',
        description: error instanceof Error ? error.message : 'Failed to initialize payment',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(null);
    }
  };

  const getPlanIcon = (tier: string) => {
    switch (tier) {
      case 'free':
        return <Star className="w-6 h-6" />;
      case 'basic':
      case 'pro':
        return <Zap className="w-6 h-6" />;
      case 'premium':
      case 'enterprise':
        return <Crown className="w-6 h-6" />;
      default:
        return <Star className="w-6 h-6" />;
    }
  };

  const isPopular = (tier: string) => tier === 'premium' || tier === 'pro';

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  const agenticPlanId = plans.length > 0 ? plans[plans.length - 1]?.id : null;
  const isYearly = billingInterval === 'yearly';
  const billingDescriptor = isYearly
    ? 'Billed every 12 months · lock in pricing'
    : 'Billed monthly · cancel anytime';
  const billingLabel = isYearly ? 'Yearly' : 'Monthly';

  return (
    <div className="space-y-10">
      <div className="rounded-3xl border border-slate-200 bg-gradient-to-br from-white via-slate-50 to-slate-100 px-6 py-8 text-slate-900 shadow-[0_20px_60px_rgba(15,23,42,0.12)] dark:border-slate-800/60 dark:bg-[#161616] dark:bg-none dark:text-white dark:shadow-[0_25px_55px_rgba(2,6,23,0.65)]">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.4em] text-slate-500 dark:text-white/60">
              Billing cadence
            </p>
            <h2 className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Choose how you want to pay
            </h2>
            <p className="text-sm text-slate-700 dark:text-white/80">{billingDescriptor}</p>
          </div>
          <div className="w-full max-w-md rounded-full bg-white p-1 text-sm font-semibold shadow-inner dark:bg-white/10 dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
            <div className="flex gap-1">
              {BILLING_OPTIONS.map(({ value, label }) => {
                const active = billingInterval === value;
                return (
                  <Button
                    key={value}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setBillingInterval(value)}
                    aria-pressed={active}
                    className={`relative flex-1 rounded-full px-4 py-2 text-center transition-colors ${
                      active
                        ? 'text-white dark:text-slate-900'
                        : 'text-slate-500 hover:text-slate-900 dark:text-white/80 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="billing-pill"
                        className="absolute inset-0 rounded-full bg-slate-900 shadow-[0_15px_40px_rgba(15,23,42,0.25)] dark:bg-white dark:shadow-[0_15px_40px_rgba(255,255,255,0.35)]"
                        transition={{ type: 'spring', stiffness: 350, damping: 30 }}
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </Button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-3 text-xs font-medium uppercase tracking-wide text-slate-600 dark:text-slate-200">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-4 py-1.5 dark:border-white/10 dark:bg-white/5">
            <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
            {isUk ? 'GBP' : 'USD'} · Stripe Billing
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-4 py-1.5 dark:border-white/10 dark:bg-white/5">
            <span className="h-2 w-2 rounded-full bg-slate-900 dark:bg-white" />
            {billingLabel} pricing
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => {
          const monthlyPrice = getPriceForCurrency(plan);
          const displayPrice = getBillingPrice(plan, billingInterval);
          const monthlyEquivalent = isYearly ? monthlyPrice : null;
          const yearlyReferencePrice =
            monthlyPrice !== null ? Number((monthlyPrice * 12).toFixed(2)) : null;
          const agenticEnabled = plan.id === agenticPlanId && plan.tier !== 'free';
          const isFreePlan = plan.tier === 'free';
          const subscriptionSummary = isFreePlan
            ? 'Adverteese listings only'
            : agenticEnabled
              ? 'Generative AI + unlimited platform publishing'
              : 'Unlimited ads + AI creative studio';
          const highlighted = isPopular(plan.tier) || agenticEnabled;
          const yearlyBillingDisabled = plan.supports_yearly === false || plan.tier === 'free';
          const priceUnavailableCopy = isYearly
            ? yearlyBillingDisabled
              ? 'Free'
              : 'Yearly price unavailable'
            : 'Price unavailable';
          const aiCreditsForInterval =
            isYearly && !yearlyBillingDisabled
              ? plan.ai_generation_credits_yearly ?? plan.ai_generation_credits
              : plan.ai_generation_credits;
          const isCurrentPlan = subscriptionStatus.isActive && subscriptionStatus.plan?.id === plan.id;
          const showCurrentPlanState = isCurrentPlan && !isYearly;
          const canUpgradeToYearly = isCurrentPlan && isYearly && !yearlyBillingDisabled;
          const buttonVariant = showCurrentPlanState
            ? 'secondary'
            : highlighted
              ? 'default'
              : 'outline';
          const buttonDisabled =
            displayPrice === null || isLoading === plan.id || showCurrentPlanState;
          const buttonLabel = showCurrentPlanState
            ? 'Current Plan'
            : canUpgradeToYearly
              ? 'Switch to yearly'
              : isYearly
                ? 'Get yearly access'
                : 'Get started';
          const expiresAtDate = subscriptionStatus.expiresAt
            ? new Date(subscriptionStatus.expiresAt)
            : null;
          const expiresAtLabel =
            expiresAtDate && !Number.isNaN(expiresAtDate.getTime())
              ? expiresAtDate.toLocaleDateString()
              : 'next billing cycle';
          const billingSuffix = isYearly ? 'year' : 'month';

          return (
            <Card
              key={plan.id}
              className={`relative flex h-full flex-col overflow-hidden rounded-3xl border px-6 py-8 transition-all duration-300 ${
                highlighted
                  ? 'border-primary/70 bg-gradient-to-b from-primary/10 via-background to-background shadow-[0_15px_45px_rgba(20,20,50,0.25)]'
                  : 'border-border/60 bg-card/80 hover:border-primary/40 hover:shadow-xl'
              }`}
            >
              <div className="absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent opacity-70" />
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] font-bold">
                    {plan.tier}
                  </span>
                  {highlighted}
                </span>
                <div className="rounded-full border border-border/70 bg-background/70 px-2 py-0.5 text-[10px]">
                  {usesPounds(plan) ? 'GBP' : 'USD'} · {billingLabel}
                </div>
              </div>

              <CardHeader className="px-0 pb-0 pt-6">
                <div className="mb-6 flex items-center gap-3">
                  <div className="rounded-full bg-primary/10 p-3 text-primary">
                    {getPlanIcon(plan.tier)}
                  </div>
                  <div>
                    <CardTitle className="text-2xl">{plan.name}</CardTitle>
                    <p className="text-xs font-medium uppercase tracking-wide text-primary">
                      {subscriptionSummary} · {billingLabel} billing
                    </p>
                  </div>
                </div>
                {plan.tier === 'enterprise' ? (
                  <div>
                    <div className="text-3xl font-semibold">On request</div>
                    <p className="mt-2 text-sm text-muted-foreground">{plan.description}</p>
                  </div>
                ) : displayPrice !== null ? (
                  <div>
                    {isYearly && yearlyReferencePrice !== null && (
                      <p className="mb-1 text-sm text-red-600 dark:text-white/70 line-through">
                        {getCurrencySymbol(plan)}
                        {yearlyReferencePrice.toLocaleString()}
                      </p>
                    )}
                    <div className="flex items-end gap-1">
                      <span className="text-4xl font-semibold">
                        {getCurrencySymbol(plan)}
                        {displayPrice.toLocaleString()}
                      </span>
                      <span className="text-sm text-muted-foreground">/{billingSuffix}</span>
                    </div>
                    {monthlyEquivalent !== null && monthlyEquivalent > 0 && (
                      <p className="text-xs uppercase tracking-wide text-emerald-600">
                        {getCurrencySymbol(plan)}
                        {monthlyEquivalent.toLocaleString()} / mo billed annually
                      </p>
                    )}
                    {!usesPounds(plan) && !isFreePlan && usdRates && localCurrency && localCurrency !== 'USD' && (
                      (() => {
                        const est = estimateLocal(displayPrice, localCurrency, usdRates);
                        return est !== null ? (
                          <p className="text-xs text-muted-foreground">
                            about {formatMoney(est, localCurrency, navigator.language)} in {localCurrency} (estimate; Stripe sets the final amount at checkout)
                          </p>
                        ) : null;
                      })()
                    )}
                    <p className="mt-2 text-sm text-muted-foreground">{plan.description}</p>
                  </div>
                ) : (
                  <div className="text-sm text-red-600">{priceUnavailableCopy}</div>
                )}
              </CardHeader>

              <CardContent className="mt-8 flex flex-1 flex-col px-0">
                <div className="space-y-3 text-sm text-muted-foreground">
                  <div className="flex items-start gap-3">
                    <div
                      className={`rounded-full p-1 ${
                        agenticEnabled
                          ? 'bg-primary/20 text-primary'
                          : isFreePlan
                            ? 'bg-amber-100 text-amber-700'
                            : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </div>
                    <span>
                      {agenticEnabled
                        ? 'Generative AI orchestrates campaigns end-to-end'
                        : isFreePlan
                          ? 'Publish to the Adverteese ads page only'
                          : 'Unlimited publishing across every supported platform'}
                    </span>
                  </div>

                  {!isFreePlan && (
                    <div className="flex items-start gap-3">
                      <div className="rounded-full bg-primary/10 p-1 text-primary">
                        <Check className="h-4 w-4" />
                      </div>
                      <span>Unlimited ads</span>
                    </div>
                  )}

                  {plan.features
                    .filter((feature) => !/\bads?\b/i.test(feature))
                    .slice(0, 3)
                    .map((feature, index) => (
                      <div key={index} className="flex items-start gap-3">
                        <div className="rounded-full bg-muted/70 p-1 text-primary">
                          <Check className="h-4 w-4" />
                        </div>
                        <span>{feature}</span>
                      </div>
                    ))}

                  <div className="flex items-start gap-3">
                    <div className="rounded-full bg-muted/70 p-1 text-primary">
                      <Check className="h-4 w-4" />
                    </div>
                    <span>
                      {isFreePlan
                        ? 'Ad submissions limited to Adverteese listings'
                        : 'Full access to every Adverteese-supported platform'}
                    </span>
                  </div>

                  {plan.ai_generation_enabled && (
                    <div className="flex items-start gap-3">
                      <div className="rounded-full bg-muted/70 p-1 text-primary">
                        <Check className="h-4 w-4" />
                      </div>
                      <span>
                        {aiCreditsForInterval && aiCreditsForInterval > 0
                          ? `${aiCreditsForInterval} AI credits per ${isYearly ? 'year' : 'billing cycle'}`
                          : 'AI generation enabled'}
                      </span>
                    </div>
                  )}

                  {plan.advanced_features_enabled && (
                    <div className="flex items-start gap-3">
                      <div className="rounded-full bg-muted/70 p-1 text-primary">
                        <Check className="h-4 w-4" />
                      </div>
                      <span>Advanced automation features</span>
                    </div>
                  )}
                </div>

                {(() => {
                  const group = planFeatureGroup(plan.tier);
                  if (group === 'free') return null;
                  return (
                    <div className="mt-6 space-y-2 text-sm">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {group === 'premium' ? 'Premium also includes' : 'Premium adds'}
                      </p>
                      {PREMIUM_EXTRAS.map((extra) => (
                        <div
                          key={extra.label}
                          className={`flex items-start gap-3 ${
                            group === 'premium' ? 'text-muted-foreground' : 'text-muted-foreground/60'
                          }`}
                        >
                          <div className="rounded-full bg-muted/70 p-1 text-primary">
                            <Check className="h-4 w-4" />
                          </div>
                          <span>
                            {extra.label}
                            <InfoTip term={extra.tip} />
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                <Button
                  className={`mt-8 w-full ${
                    highlighted
                      ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                      : 'border border-border/70 bg-background/70 hover:border-primary/50'
                  }`}
                  variant={buttonVariant}
                  onClick={() =>
                    plan.tier === 'enterprise' ? (window.location.href = '/contact') : handlePayment(plan)
                  }
                  disabled={plan.tier === 'enterprise' ? false : buttonDisabled}
                  size="lg"
                >
                  {isLoading === plan.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {plan.tier === 'enterprise' ? 'Contact us' : buttonLabel}
                </Button>

                {isCurrentPlan && (
                  <div className="mt-3 flex items-center justify-center text-xs text-green-600">
                    <Check className="mr-1 h-3 w-3" />
                    Active until {expiresAtLabel}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="rounded-2xl border border-dashed border-border/60 bg-muted/30 px-6 py-5 text-sm text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p>
            {isUk
              ? 'UK customers are charged in pounds (GBP).'
              : 'Prices are shown in US dollars. At checkout you may be offered your own currency; local amounts shown here are estimates and Stripe sets the final figure.'}{' '}
            Stripe handles every payment with full PCI compliance.
          </p>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wide">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Secure, encrypted checkout
          </div>
        </div>
      </div>
    </div>
  );
};

