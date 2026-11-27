import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { StatCard } from '@/components/dashboard/StatCard';
import { Users, Target, DollarSign, CreditCard } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

const NGN_PER_USD_FALLBACK = 1530;
const convertToUSD = (amt: number, curr: string) =>
  curr === 'NGN' ? amt / NGN_PER_USD_FALLBACK : amt;

interface AdminMetrics {
  totalUsers: number;
  totalAds: number;
  approvedAds: number;
  pendingAds: number;
  totalRevenue: number;
  activeSubscriptions: number;
  recentUsers: number;
  todayRevenue: number;
}

const buildEmptyMetrics = (): AdminMetrics => ({
  totalUsers: 0,
  totalAds: 0,
  approvedAds: 0,
  pendingAds: 0,
  totalRevenue: 0,
  activeSubscriptions: 0,
  recentUsers: 0,
  todayRevenue: 0,
});

export function SimpleAdminMetrics() {
  const { session, userProfile } = useAuth();
  const [metrics, setMetrics] = useState<AdminMetrics>(() => buildEmptyMetrics());
  const [error, setError] = useState<string | null>(null);
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';

  const fetchMetrics = useCallback(async () => {
    if (!session?.access_token || !isAdmin) {
      setMetrics(buildEmptyMetrics());
      setError(isAdmin ? null : 'Admin access required to view platform metrics.');
      return;
    }

    try {
      setError(null);
      const today = new Date().toISOString().split('T')[0];

      const [usersResult, adsResult, paymentsResult, subscriptionsResult, todayPaymentsResult] =
        await Promise.all([
          supabase.from('profiles').select('id', { count: 'exact' }),
          supabase.from('ads').select('id, status', { count: 'exact' }),
          supabase.from('payments').select('amount, currency').eq('status', 'completed'),
          supabase
            .from('user_subscriptions')
            .select('id', { count: 'exact' })
            .eq('status', 'active'),
          supabase
            .from('payments')
            .select('amount, currency')
            .eq('status', 'completed')
            .gte('created_at', today),
        ]);

      const errors = [
        usersResult.error,
        adsResult.error,
        paymentsResult.error,
        subscriptionsResult.error,
        todayPaymentsResult.error,
      ].filter(Boolean);

      if (errors.length > 0) {
        const firstError = errors[0] as { code?: string; message?: string };
        if (firstError?.code === '42501') {
          setError('Permission denied while loading admin metrics.');
          setMetrics(buildEmptyMetrics());
          return;
        }
        throw firstError;
      }

      const paymentsData = paymentsResult.data ?? [];
      const todayPaymentsData = todayPaymentsResult.data ?? [];
      const adsData = adsResult.data ?? [];

      const totalRevenue = paymentsData.reduce(
        (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
        0,
      );
      const todayRevenue = todayPaymentsData.reduce(
        (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
        0,
      );
      const approvedAds = adsData.filter((ad) => ad.status === 'approved').length || 0;
      const pendingAds =
        adsData.filter((ad) => ad.status === 'pending_approval').length || 0;

      setMetrics({
        totalUsers: usersResult.count || 0,
        totalAds: adsResult.count || 0,
        approvedAds,
        pendingAds,
        totalRevenue,
        activeSubscriptions: subscriptionsResult.count || 0,
        recentUsers: 0,
        todayRevenue,
      });
    } catch (error) {
      console.error('Error fetching admin metrics:', error);
      setMetrics(buildEmptyMetrics());
      setError(error instanceof Error ? error.message : 'Failed to load admin metrics.');
    }
  }, [session?.access_token, isAdmin]);

  useEffect(() => {
    if (!session?.access_token || !isAdmin) {
      setMetrics(buildEmptyMetrics());
      return;
    }

    fetchMetrics();

    const channel = supabase
      .channel('admin-metrics')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, fetchMetrics)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ads' }, fetchMetrics)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, fetchMetrics)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_subscriptions' },
        fetchMetrics,
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token, isAdmin, fetchMetrics]);

  const renderMessage = (message: string) => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <StatCard
        title="Admin Metrics"
        value="--"
        icon={<Users className="h-4 w-4" />}
        subtitle={message}
        trend="neutral"
      />
    </div>
  );

  const calculateGrowthRate = (current: number, total: number) => {
    return total > 0 ? ((current / total) * 100).toFixed(1) : '0';
  };

  if (!session?.access_token) {
    return renderMessage('Sign in to view admin metrics.');
  }

  if (!isAdmin) {
    return renderMessage('Admin access required to view metrics.');
  }

  if (error) {
    return renderMessage(error);
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <StatCard
        title="Total Users"
        value={metrics.totalUsers.toString()}
        icon={<Users className="h-4 w-4" />}
        subtitle={`${metrics.recentUsers} new this week`}
        trend={
          parseFloat(calculateGrowthRate(metrics.recentUsers, metrics.totalUsers)) > 0
            ? 'up'
            : 'neutral'
        }
      />

      <StatCard
        title="Total Ads"
        value={metrics.totalAds.toString()}
        icon={<Target className="h-4 w-4" />}
        subtitle={`${metrics.approvedAds} approved, ${metrics.pendingAds} pending`}
        trend={
          metrics.totalAds > 0 && metrics.approvedAds / metrics.totalAds > 0.5 ? 'up' : 'neutral'
        }
      />

      <StatCard
        title="Total Revenue"
        value={`$${metrics.totalRevenue.toFixed(2)}`}
        icon={<DollarSign className="h-4 w-4" />}
        subtitle={`$${metrics.todayRevenue.toFixed(2)} today`}
        trend={metrics.todayRevenue > 0 ? 'up' : 'neutral'}
      />

      <StatCard
        title="Active Subscriptions"
        value={metrics.activeSubscriptions.toString()}
        icon={<CreditCard className="h-4 w-4" />}
        subtitle="Currently active"
        trend={metrics.activeSubscriptions > 0 ? 'up' : 'neutral'}
      />
    </div>
  );
}
