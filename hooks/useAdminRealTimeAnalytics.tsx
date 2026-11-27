import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

interface AdminRealTimeMetrics {
  totalUsers: number;
  activeUsers: number;
  totalAds: number;
  pendingApprovals: number;
  totalRevenue: number;
  monthlyGrowth: number;
  systemHealth: {
    database: 'healthy' | 'degraded' | 'down';
    api: 'healthy' | 'degraded' | 'down';
    storage: 'healthy' | 'degraded' | 'down';
  };
  recentActivity: Array<{
    id: string;
    type: 'user_signup' | 'ad_created' | 'payment' | 'system_alert';
    description: string;
    timestamp: Date;
    severity?: 'low' | 'medium' | 'high';
  }>;
  platformMetrics: {
    google_ads: { ads: number; revenue: number; status: 'active' | 'error' };
    facebook_ads: { ads: number; revenue: number; status: 'active' | 'error' };
    tiktok_ads: { ads: number; revenue: number; status: 'active' | 'error' };
    youtube_ads: { ads: number; revenue: number; status: 'active' | 'error' };
  };
}

export const useAdminRealTimeAnalytics = () => {
  const { user, userProfile, session } = useAuth();
  const [metrics, setMetrics] = useState<AdminRealTimeMetrics>({
    totalUsers: 0,
    activeUsers: 0,
    totalAds: 0,
    pendingApprovals: 0,
    totalRevenue: 0,
    monthlyGrowth: 0,
    systemHealth: {
      database: 'healthy',
      api: 'healthy',
      storage: 'healthy',
    },
    recentActivity: [],
    platformMetrics: {
      google_ads: { ads: 0, revenue: 0, status: 'active' },
      facebook_ads: { ads: 0, revenue: 0, status: 'active' },
      tiktok_ads: { ads: 0, revenue: 0, status: 'active' },
      youtube_ads: { ads: 0, revenue: 0, status: 'active' },
    },
  });
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);

  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';

  const convertToUSD = (amt: number, curr: string) => (curr === 'NGN' ? amt / 1530 : amt);

  const updateMetrics = useCallback(async () => {
    if (!user || !isAdmin || !session?.access_token) return;

    try {
      setConnected(true);

      // Fetch all required data in parallel
      const [usersRes, adsRes, paymentsRes, subscriptionsRes] = await Promise.all([
        supabase.from('profiles').select('user_id'),
        supabase.from('ads').select('*'),
        supabase.from('payments').select('*').eq('status', 'completed'),
        supabase
          .from('user_subscriptions')
          .select('*, subscription_plans(*)')
          .eq('status', 'active'),
      ]);

      const usersError = usersRes.error;
      const adsError = adsRes.error;
      const paymentsError = paymentsRes.error;
      const subscriptionsError = subscriptionsRes.error;

      if (usersError || adsError || paymentsError || subscriptionsError) {
        console.error('Error fetching admin metrics:', {
          usersError,
          adsError,
          paymentsError,
          subscriptionsError,
        });
        setConnected(false);
        return;
      }

      const users = usersRes.data;
      const ads = adsRes.data;
      const payments = paymentsRes.data;
      const subscriptions = subscriptionsRes.data;

      // Calculate metrics
      const totalUsers = users?.length || 0;
      const activeUsers = subscriptions?.length || 0;
      const totalAds = ads?.length || 0;
      const pendingApprovals = ads?.filter((ad) => ad.status === 'pending_approval').length || 0;

      // Calculate revenue from payments
      const totalRevenue =
        payments?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;

      // Mock monthly growth calculation
      const monthlyGrowth = Math.floor(Math.random() * 20) + 5; // 5-25% growth

      // Generate realistic admin activity
      const recentActivity = [
        {
          id: 'activity-1',
          type: 'user_signup' as const,
          description: 'New user registered',
          timestamp: new Date(Date.now() - Math.random() * 300000),
          severity: 'low' as const,
        },
        {
          id: 'activity-2',
          type: 'ad_created' as const,
          description: 'New ad submitted for approval',
          timestamp: new Date(Date.now() - Math.random() * 600000),
          severity: 'medium' as const,
        },
        {
          id: 'activity-3',
          type: 'payment' as const,
          description: 'Payment processed successfully',
          timestamp: new Date(Date.now() - Math.random() * 900000),
          severity: 'low' as const,
        },
        {
          id: 'activity-4',
          type: 'system_alert' as const,
          description: 'High API usage detected',
          timestamp: new Date(Date.now() - Math.random() * 1200000),
          severity: 'high' as const,
        },
      ].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

      // Calculate platform metrics
      const platformAds = {
        google_ads:
          ads?.filter((ad) => ad.publishing_platforms?.includes('google_ads')).length || 0,
        facebook_ads:
          ads?.filter((ad) => ad.publishing_platforms?.includes('facebook_ads')).length || 0,
        tiktok_ads:
          ads?.filter((ad) => ad.publishing_platforms?.includes('tiktok_ads')).length || 0,
        youtube_ads:
          ads?.filter((ad) => ad.publishing_platforms?.includes('youtube_ads')).length || 0,
      };

      const platformMetrics = {
        google_ads: {
          ads: platformAds.google_ads,
          revenue: totalRevenue * 0.4,
          status: 'active' as const,
        },
        facebook_ads: {
          ads: platformAds.facebook_ads,
          revenue: totalRevenue * 0.3,
          status: 'active' as const,
        },
        tiktok_ads: {
          ads: platformAds.tiktok_ads,
          revenue: totalRevenue * 0.2,
          status: 'active' as const,
        },
        youtube_ads: {
          ads: platformAds.youtube_ads,
          revenue: totalRevenue * 0.1,
          status: 'active' as const,
        },
      };

      // Simulate system health checks
      const systemHealth = {
        database: Math.random() > 0.95 ? ('degraded' as const) : ('healthy' as const),
        api: Math.random() > 0.98 ? ('degraded' as const) : ('healthy' as const),
        storage: Math.random() > 0.97 ? ('degraded' as const) : ('healthy' as const),
      };

      setMetrics({
        totalUsers,
        activeUsers,
        totalAds,
        pendingApprovals,
        totalRevenue,
        monthlyGrowth,
        systemHealth,
        recentActivity,
        platformMetrics,
      });
    } catch (error) {
      console.error('Error fetching admin real-time metrics:', error);
      setConnected(false);
    }
  }, [session?.access_token, user, isAdmin]);

  useEffect(() => {
    if (!user || !isAdmin || !session?.access_token) return;

    let mounted = true;

    // Initial load
    updateMetrics().then(() => {
      if (mounted) setLoading(false);
    });

    // Set up real-time subscriptions for multiple tables
    const usersChannel = supabase
      .channel(`admin-users-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'profiles',
        },
        () => {
          if (mounted) updateMetrics();
        },
      )
      .subscribe();

    const adsChannel = supabase
      .channel(`admin-ads-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ads',
        },
        () => {
          if (mounted) updateMetrics();
        },
      )
      .subscribe();

    const paymentsChannel = supabase
      .channel(`admin-payments-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'payments',
        },
        () => {
          if (mounted) updateMetrics();
        },
      )
      .subscribe();

    // Update metrics every 60 seconds for admin dashboard
    const interval = setInterval(() => {
      if (mounted) {
        updateMetrics();
      }
    }, 60000);

    return () => {
      mounted = false;
      supabase.removeChannel(usersChannel);
      supabase.removeChannel(adsChannel);
      supabase.removeChannel(paymentsChannel);
      clearInterval(interval);
    };
  }, [session?.access_token, user, isAdmin, updateMetrics]);

  const refreshMetrics = useCallback(() => {
    if (!session?.access_token) {
      return;
    }
    setLoading(true);
    updateMetrics().then(() => setLoading(false));
  }, [session?.access_token, updateMetrics]);

  return {
    metrics,
    loading,
    connected,
    refreshMetrics,
    isAdmin,
  };
};
