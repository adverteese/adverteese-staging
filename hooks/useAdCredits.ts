import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import logger from '@/lib/logger';

export interface WalletRecord {
  id: string;
  balance: number;
  currency: string;
  updated_at?: string;
}

export interface WalletTransactionRecord {
  id: string;
  type: 'topup' | 'spend';
  amount: number;
  currency: string;
  description?: string | null;
  created_at: string;
}

const DEFAULT_CURRENCY = 'USD';

export const useAdCredits = () => {
  const { user } = useAuth();
  const preferredCurrency = DEFAULT_CURRENCY;
  const [wallet, setWallet] = useState<WalletRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchWallet = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) {
        setWallet(null);
        setLoading(false);
        return null;
      }

      if (!options?.silent) {
        setRefreshing(true);
      }

      try {
        const { data, error: fetchError } = await supabase
          .from('ad_wallets')
          .select('id, balance, currency, updated_at')
          .eq('user_id', user.id)
          .maybeSingle<WalletRecord>();

        if (fetchError) {
          throw fetchError;
        }

        if (data) {
          setWallet(data);
          return data;
        }

        const { data: created, error: insertError } = await supabase
          .from('ad_wallets')
          .insert({
            user_id: user.id,
            currency: preferredCurrency || DEFAULT_CURRENCY,
            balance: 0,
          })
          .select('id, balance, currency, updated_at')
          .single<WalletRecord>();

        if (insertError) {
          throw insertError;
        }

        setWallet(created);
        return created;
      } catch (err) {
        logger.error('Failed to load ad wallet', err);
        const message = err instanceof Error ? err.message : 'Unable to load ad credits';
        setError(message);
        return null;
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id, preferredCurrency],
  );

  useEffect(() => {
    if (user?.id) {
      fetchWallet();
    } else {
      setWallet(null);
      setLoading(false);
    }
  }, [user?.id, fetchWallet]);

  const refreshWallet = useCallback(async () => {
    return fetchWallet({ silent: true });
  }, [fetchWallet]);

  const topUp = useCallback(
    async (amount: number): Promise<{ checkoutUrl?: string; error?: string }> => {
      if (!user?.id) {
        return { error: 'You must be signed in to top up credits.' };
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return { error: 'Please enter a valid amount to top up.' };
      }

      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        let accessToken = sessionData.session?.access_token ?? null;

        if (!accessToken) {
          const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
          accessToken = refreshed.session?.access_token ?? null;
          if (refreshError || !accessToken) {
            return { error: 'Your session has expired. Please sign in again.' };
          }
        }

        if (sessionError) {
          logger.warn('Initial session lookup failed before Stripe top up', sessionError);
        }

        const { data, error } = await supabase.functions.invoke('create-stripe-payment', {
          body: {
            paymentType: 'wallet_topup',
            amount,
            currency: 'USD',
          },
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });

        if (error) {
          throw error;
        }

        if (data?.url && typeof data.url === 'string') {
          return { checkoutUrl: data.url };
        }

        return { error: 'Unable to start Stripe checkout. Please try again.' };
      } catch (err) {
        logger.error('Failed to initiate wallet top up', err);
        const message =
          err instanceof Error ? err.message : 'Unable to initiate Stripe top up right now';
        return { error: message };
      }
    },
    [user?.id],
  );

  const spendCredits = useCallback(
    async (
      amount: number,
      description?: string,
    ): Promise<{ data?: WalletRecord; error?: string }> => {
      if (!user?.id) {
        return { error: 'You must be signed in to publish ads.' };
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return { error: 'Spend amount must be greater than zero.' };
      }

      const walletSnapshot = wallet ?? (await fetchWallet({ silent: true }));
      if (!walletSnapshot) {
        return { error: 'Wallet is not available right now.' };
      }

      if ((walletSnapshot.balance ?? 0) < amount) {
        return { error: 'INSUFFICIENT_FUNDS' };
      }

      try {
        const nextBalance = walletSnapshot.balance - amount;
        const { data, error: updateError } = await supabase
          .from('ad_wallets')
          .update({
            balance: nextBalance,
          })
          .eq('id', walletSnapshot.id)
          .select('id, balance, currency, updated_at')
          .single<WalletRecord>();

        if (updateError) {
          throw updateError;
        }

        const { error: insertTxnError } = await supabase.from('ad_wallet_transactions').insert({
          wallet_id: walletSnapshot.id,
          user_id: user.id,
          type: 'spend',
          amount,
          currency: walletSnapshot.currency,
          description: description || 'Publishing spend',
        });

        if (insertTxnError) {
          throw insertTxnError;
        }

        setWallet(data);
        return { data };
      } catch (err) {
        logger.error('Failed to spend ad credits', err);
        const message = err instanceof Error ? err.message : 'Unable to deduct ad credits';
        return { error: message };
      }
    },
    [user?.id, wallet, fetchWallet],
  );

  return {
    wallet,
    loading,
    refreshing,
    error,
    refreshWallet,
    topUp,
    spendCredits,
  };
};
