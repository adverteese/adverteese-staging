import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import logger from '@/lib/logger';

export type AICreditType = 'text' | 'image' | 'video';

export const AI_CREDIT_COSTS: Record<AICreditType, number> = {
  text: 0.3,
  image: 1,
  video: 3.5,
};

export interface AICreditSummary {
  planName: string | null;
  planTier: string | null;
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  usageByType: Record<AICreditType, number>;
}

export const useAICredits = () => {
  const { user } = useAuth();
  const [summary, setSummary] = useState<AICreditSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCredits = useCallback(async () => {
    if (!user?.id) {
      setSummary(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data: subscription, error: subscriptionError } = await supabase
        .from('user_subscriptions')
        .select(
          `
            id,
            billing_interval,
            ai_credit_period_start,
            started_at,
            subscription_plans (
              name,
              tier,
              ai_generation_credits,
              ai_generation_credits_yearly,
              ai_credit_cycle
            )
          `,
        )
        .eq('user_id', user.id)
        .eq('status', 'active')
        .maybeSingle();

      if (subscriptionError && subscriptionError.code !== 'PGRST116') {
        throw subscriptionError;
      }

      if (!subscription?.subscription_plans) {
        setSummary(null);
        return;
      }

      const plan = subscription.subscription_plans as {
        name?: string;
        tier?: string;
        ai_generation_credits?: number;
        ai_generation_credits_yearly?: number;
        ai_credit_cycle?: string;
      };

      const billingInterval = subscription.billing_interval === 'yearly' ? 'yearly' : 'monthly';
      const shouldUseYearlyCredits =
        billingInterval === 'yearly' || plan.ai_credit_cycle === 'yearly';
      const totalCredits = Number(
        shouldUseYearlyCredits
          ? plan.ai_generation_credits_yearly ?? plan.ai_generation_credits ?? 0
          : plan.ai_generation_credits ?? 0,
      );

      const { data: ledgerRows, error: ledgerError } = await supabase
        .from('ai_credit_ledger')
        .select('credit_type, amount')
        .eq('user_id', user.id)
        .eq('subscription_id', subscription.id)
        .gte(
          'created_at',
          (subscription as { ai_credit_period_start?: string | null; started_at?: string | null })
            .ai_credit_period_start ??
            (subscription as { started_at?: string | null }).started_at ??
            '1970-01-01T00:00:00Z',
        );

      if (ledgerError && ledgerError.code !== 'PGRST116') {
        throw ledgerError;
      }

      const usage: Record<AICreditType, number> = { text: 0, image: 0, video: 0 };
      let usedTotal = 0;
      ledgerRows?.forEach((entry) => {
        if (!entry) return;
        const type = entry.credit_type as AICreditType;
        const amount = Number(entry.amount ?? 0);
        usage[type] += amount;
        usedTotal += amount;
      });

      const remainingCredits = Math.max(totalCredits - usedTotal, 0);

      setSummary({
        planName: plan.name ?? plan.tier ?? null,
        planTier: plan.tier ?? null,
        totalCredits,
        usedCredits: usedTotal,
        remainingCredits,
        usageByType: usage,
      });
    } catch (err) {
      logger.error('Failed to load AI credits', err);
      setError(err instanceof Error ? err.message : 'Unable to load AI credits.');
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchCredits();
  }, [fetchCredits]);

  return {
    summary,
    loading,
    error,
    refresh: fetchCredits,
  };
};
