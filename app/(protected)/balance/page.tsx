'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAdCredits, WalletTransactionRecord } from '@/hooks/useAdCredits';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useCurrencyConverter } from '@/hooks/useCurrencyConverter';
import { formatDistanceToNow } from 'date-fns';
import { ArrowDownCircle, ArrowUpCircle, Shield, Wallet2 } from 'lucide-react';

const Balance = () => {
  const { user } = useAuth();
  const { subscriptionStatus } = useSubscriptionStatus();
  const { wallet, loading, refreshing, topUp } = useAdCredits();
  const { formatCurrency } = useCurrencyConverter();
  const [topUpAmount, setTopUpAmount] = useState('100');
  const [processing, setProcessing] = useState(false);
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(true);

  const fetchTransactions = useCallback(async () => {
    if (!user?.id) return;
    setTransactionsLoading(true);
    try {
      const { data, error } = await supabase
        .from('ad_wallet_transactions')
        .select('id, type, amount, currency, description, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(8);

      if (error) {
        throw error;
      }

      setTransactions((data as WalletTransactionRecord[]) || []);
    } catch (err) {
      console.error('Failed to load transactions', err);
      toast.error('Unable to load wallet history right now.');
    } finally {
      setTransactionsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const handleTopUp = async () => {
    const parsedAmount = Number(topUpAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      toast.error('Enter a valid amount to add to your balance.');
      return;
    }

    setProcessing(true);
    const result = await topUp(parsedAmount);
    setProcessing(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }

    if (result.checkoutUrl) {
      toast.message('Redirecting to Stripe to complete your top up.');
      window.location.href = result.checkoutUrl;
    }
  };

  const balanceFormatted =
    wallet && Number.isFinite(wallet.balance)
      ? formatCurrency(wallet.balance, wallet.currency || 'USD')
      : formatCurrency(0, 'USD');
  const publishingBillingMode = resolveAdsPublishingBillingMode({
    planTier: subscriptionStatus.plan?.tier ?? null,
    isSubscriptionActive: subscriptionStatus.isActive,
  });

  return (
    <DashboardLayout
      title="Wallet Balance"
      subtitle={
        publishingBillingMode === 'platform_wallet'
          ? 'Manage wallet funds used for enterprise publishing reserves and add-on purchases.'
          : 'Manage wallet funds for add-on purchases and account services.'
      }
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Wallet2 className="h-5 w-5" />
                  Current Balance
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {publishingBillingMode === 'platform_wallet'
                    ? 'Wallet funds used for enterprise publishing reserves and services.'
                    : 'Wallet funds for non-publishing purchases.'}
                </p>
              </div>
              <Badge variant="outline" className="text-xs">
                {refreshing ? 'Refreshing…' : `Updated ${
                  wallet?.updated_at ? formatDistanceToNow(new Date(wallet.updated_at), { addSuffix: true }) : 'just now'
                }`}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <div className="text-4xl font-bold">{balanceFormatted}</div>
                <p className="text-sm text-muted-foreground mt-1">
                  Inclusive of platform access and AI creative support.
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                {publishingBillingMode === 'platform_wallet'
                  ? 'Publishing reserves are deducted upfront and unused platform portions are refunded.'
                  : 'Wallet funds are used for supported add-ons such as featured placements.'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Add Funds</CardTitle>
              <p className="text-sm text-muted-foreground">
                Enter any amount you&apos;d like to add for wallet-based purchases.
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="topup-amount">Top up amount (USD)<InfoTip term="wallet" /></Label>
                <Input
                  id="topup-amount"
                  type="number"
                  min="0"
                  value={topUpAmount}
                  onChange={(event) => setTopUpAmount(event.target.value)}
                  placeholder="e.g. 250"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                All payments are processed securely via Stripe.
              </p>
              <Button onClick={handleTopUp} disabled={processing || loading} className="w-full">
                {processing ? 'Processing…' : 'Add Credits'}
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>How credits are used<InfoTip term="credits" /></CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <div className="flex gap-3">
                <Shield className="h-5 w-5 text-primary" />
                <p>
                  {publishingBillingMode === 'platform_wallet'
                    ? 'Enterprise publishing spend is reserved from this wallet before provider calls.'
                    : 'Publishing spend bills directly from your connected platform accounts.'}
                </p>
              </div>
              <div className="flex gap-3">
                <ArrowUpCircle className="h-5 w-5 text-emerald-500" />
                <p>Top ups fund wallet-based add-ons and premium options.</p>
              </div>
              <div className="flex gap-3">
                <ArrowDownCircle className="h-5 w-5 text-amber-500" />
                <p>Wallet purchases are unavailable when the balance is zero.</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {transactionsLoading ? (
                <p className="text-sm text-muted-foreground">Loading activity…</p>
              ) : transactions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No wallet activity yet.</p>
              ) : (
                transactions.map((transaction) => (
                  <div
                    key={transaction.id}
                    className="flex items-center justify-between rounded-lg border px-3 py-2"
                  >
                    <div>
                      <p className="text-sm font-medium capitalize">
                        {transaction.type === 'topup' ? 'Top up' : 'Publishing spend'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {transaction.description || 'Automated entry'} ·{' '}
                        {formatDistanceToNow(new Date(transaction.created_at), { addSuffix: true })}
                      </p>
                    </div>
                    <div
                      className={`text-sm font-semibold ${
                        transaction.type === 'topup' ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {transaction.type === 'topup' ? '+' : '-'}
                      {formatCurrency(transaction.amount, transaction.currency)}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default Balance;
