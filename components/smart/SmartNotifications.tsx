import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Bell,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle,
  DollarSign,
  Target,
  X,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { calculateClickRate } from '@/utils/metrics';
import type { Database } from '@/integrations/supabase/types';

interface SmartNotification {
  id: string;
  type: 'performance' | 'opportunity' | 'alert' | 'achievement' | 'billing';
  priority: 'high' | 'medium' | 'low';
  title: string;
  message: string;
  actionable: boolean;
  action?: {
    label: string;
    type: 'navigate' | 'optimize' | 'create';
    target?: string;
  };
  timestamp: Date;
  read: boolean;
}

interface SmartNotificationsProps {
  userId: string;
  context?: 'dashboard' | 'analytics' | 'ads';
}

type Ad = Database['public']['Tables']['ads']['Row'];

const SmartNotifications: React.FC<SmartNotificationsProps> = ({
  userId,
  context = 'dashboard',
}) => {
  const { toast } = useToast();
  const { session } = useAuth();
  const [notifications, setNotifications] = useState<SmartNotification[]>([]);

  const generateSmartNotifications = useCallback(async () => {
    if (!session?.access_token) {
      setNotifications([]);
      return;
    }
    try {
      // Fetch user's ads and performance data
      const { data: ads } = await supabase
        .from('ads')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      // Fetch subscription data
      const { data: subscription } = await supabase
        .from('user_subscriptions')
        .select(
          `
          *,
          subscription_plans (*)
        `,
        )
        .eq('user_id', userId)
        .eq('status', 'active')
        .single();

      const generatedNotifications: SmartNotification[] = [];

      if (ads && ads.length > 0) {
        // Performance notifications
        const highPerformers = ads.filter(
          (ad) => ad.views_count > 100 && calculateClickRate(ad.views_count, ad.clicks_count) > 5,
        );

        const lowPerformers = ads.filter(
          (ad) => ad.views_count > 50 && calculateClickRate(ad.views_count, ad.clicks_count) < 1,
        );

        const recentAds = ads.filter((ad) => {
          const adDate = new Date(ad.created_at);
          const daysDiff = (Date.now() - adDate.getTime()) / (1000 * 60 * 60 * 24);
          return daysDiff <= 7;
        });

        // High performer notification
        if (highPerformers.length > 0) {
          generatedNotifications.push({
            id: 'high-performer',
            type: 'achievement',
            priority: 'high',
            title: '🎉 High-Performing Ad Detected!',
            message: `Your ad "${highPerformers[0].title}" has a ${calculateClickRate(highPerformers[0].views_count, highPerformers[0].clicks_count).toFixed(1)}% click rate!`,
            actionable: true,
            action: {
              label: 'Create Similar Ad',
              type: 'create',
              target: '/ads/create',
            },
            timestamp: new Date(),
            read: false,
          });
        }

        // Low performer alert
        if (lowPerformers.length > 0) {
          generatedNotifications.push({
            id: 'low-performer',
            type: 'opportunity',
            priority: 'medium',
            title: '📈 Optimization Opportunity',
            message: `Your ad "${lowPerformers[0].title}" could use optimization. Click rate: ${calculateClickRate(lowPerformers[0].views_count, lowPerformers[0].clicks_count).toFixed(1)}%`,
            actionable: true,
            action: {
              label: 'Optimize Ad',
              type: 'optimize',
              target: `/ads/edit/${lowPerformers[0].id}`,
            },
            timestamp: new Date(),
            read: false,
          });
        }

        // New ad performance tracking
        if (recentAds.length > 0) {
          const newAd = recentAds[0];
          const daysSinceCreated = Math.floor(
            (Date.now() - new Date(newAd.created_at).getTime()) / (1000 * 60 * 60 * 24),
          );

          if (daysSinceCreated >= 3 && newAd.views_count < 10) {
            generatedNotifications.push({
              id: 'new-ad-performance',
              type: 'alert',
              priority: 'medium',
              title: '🔍 Low Visibility Alert',
              message: `Your recent ad "${newAd.title}" has low visibility. Consider reviewing targeting or content.`,
              actionable: true,
              action: {
                label: 'Review Ad',
                type: 'navigate',
                target: `/ads/manage`,
              },
              timestamp: new Date(),
              read: false,
            });
          }
        }
      }

      // Subscription notifications
      if (subscription) {
        const plan = subscription.subscription_plans;
        const adCount = ads?.length || 0;

        if (plan.ad_limit > 0 && adCount >= plan.ad_limit * 0.8) {
          generatedNotifications.push({
            id: 'ad-limit-warning',
            type: 'billing',
            priority: 'high',
            title: '⚠️ Ad Limit Approaching',
            message: `You've used ${adCount} of ${plan.ad_limit} ads in your ${plan.name} plan.`,
            actionable: true,
            action: {
              label: 'Upgrade Plan',
              type: 'navigate',
              target: '/pricing',
            },
            timestamp: new Date(),
            read: false,
          });
        }

        // Check subscription renewal
        const renewalDate = new Date(subscription.expires_at);
        const daysUntilRenewal = Math.ceil(
          (renewalDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24),
        );

        if (daysUntilRenewal <= 7 && daysUntilRenewal > 0) {
          generatedNotifications.push({
            id: 'renewal-reminder',
            type: 'billing',
            priority: 'medium',
            title: '🔄 Subscription Renewal',
            message: `Your ${plan.name} plan renews in ${daysUntilRenewal} days.`,
            actionable: true,
            action: {
              label: 'Manage Billing',
              type: 'navigate',
              target: '/billing',
            },
            timestamp: new Date(),
            read: false,
          });
        }
      }

      // Add contextual notifications based on current page
      if (context === 'analytics') {
        generatedNotifications.push({
          id: 'analytics-tip',
          type: 'opportunity',
          priority: 'low',
          title: '💡 Analytics Tip',
          message:
            'Best performing ads typically have clear CTAs and emotional appeal. Check your top performers for patterns.',
          actionable: false,
          timestamp: new Date(),
          read: false,
        });
      }

      setNotifications(generatedNotifications);
    } catch (error) {
      console.error('Error generating notifications:', error);
    }
  }, [session?.access_token, userId, context]);

  const checkForPerformanceAlerts = useCallback(
    (adData: Ad) => {
      // Real-time performance alert logic
      if (adData.views_count > 0) {
        const ctr = calculateClickRate(adData.views_count, adData.clicks_count);
        if (ctr > 10) {
          // Exceptional performance
          toast({
            title: '🚀 Exceptional Performance!',
            description: `Your ad "${adData.title}" is performing exceptionally well!`,
          });
        }
      }
    },
    [toast],
  );

  useEffect(() => {
    if (!userId || !session?.access_token) {
      setNotifications([]);
      return;
    }

    generateSmartNotifications();

    const channel = supabase
      .channel('performance-alerts')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ads',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          checkForPerformanceAlerts(payload.new as Ad);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token, userId, generateSmartNotifications, checkForPerformanceAlerts]);

  const dismissNotification = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const handleAction = async (notification: SmartNotification) => {
    if (notification.action) {
      const { InputValidator } = await import('@/components/security/InputValidator');
      switch (notification.action.type) {
        case 'navigate':
          if (notification.action.target) {
            InputValidator.safeInternalRedirect(notification.action.target);
          }
          break;
        case 'create':
          InputValidator.safeInternalRedirect('/ads/create');
          break;
        case 'optimize':
          toast({
            title: 'Optimization Suggestions',
            description: 'Check our AI assistant for detailed optimization recommendations.',
          });
          break;
      }
    }
    dismissNotification(notification.id);
  };

  const getIcon = (type: string, priority: string) => {
    switch (type) {
      case 'performance':
        return priority === 'high' ? (
          <TrendingUp className="h-5 w-5 text-green-500" />
        ) : (
          <TrendingDown className="h-5 w-5 text-red-500" />
        );
      case 'opportunity':
        return <Target className="h-5 w-5 text-blue-500" />;
      case 'alert':
        return <AlertTriangle className="h-5 w-5 text-orange-500" />;
      case 'achievement':
        return <CheckCircle className="h-5 w-5 text-green-500" />;
      case 'billing':
        return <DollarSign className="h-5 w-5 text-purple-500" />;
      default:
        return <Bell className="h-5 w-5 text-blue-500" />;
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20';
      case 'medium':
        return 'border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-900/20';
      case 'low':
        return 'border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-900/20';
      default:
        return 'border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900/20';
    }
  };

  if (!notifications.length) {
    return null;
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-5 w-5" />
          Smart Notifications
          {notifications.length > 0 && <Badge variant="secondary">{notifications.length}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {notifications.map((notification) => (
            <Alert key={notification.id} className={getPriorityColor(notification.priority)}>
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3">
                  {getIcon(notification.type, notification.priority)}
                  <div className="flex-1">
                    <h4 className="font-medium text-sm">{notification.title}</h4>
                    <AlertDescription className="text-sm mt-1">
                      {notification.message}
                    </AlertDescription>
                    {notification.actionable && notification.action && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-2"
                        onClick={() => handleAction(notification)}
                      >
                        {notification.action.label}
                      </Button>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => dismissNotification(notification.id)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </Alert>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default SmartNotifications;
