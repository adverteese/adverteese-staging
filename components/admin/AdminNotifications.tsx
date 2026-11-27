// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Bell,
  Users,
  Target,
  DollarSign,
  AlertTriangle,
  CheckCircle,
  Clock,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

type Notification = {
  id: string;
  message: string;
  read: boolean;
};

interface AdminNotification extends Notification {
  type: 'user_signup' | 'ad_submitted' | 'payment_received' | 'system_alert';
  title: string;
  timestamp: Date;
  priority: 'low' | 'medium' | 'high';
  data?: Notification | null;
}

interface RawAdminNotification extends Partial<Notification> {
  id: string;
  type: AdminNotification['type'];
  title: string;
  message?: string;
  content?: string;
  timestamp?: string;
  created_at?: string;
  read?: boolean;
  is_read?: boolean;
  priority?: AdminNotification['priority'];
  metadata?: Notification | null;
}

export function AdminNotifications() {
  const { session } = useAuth();
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const addNotification = useCallback(
    (notificationData: Omit<AdminNotification, 'id' | 'timestamp' | 'read'>) => {
      const newNotification: AdminNotification = {
        ...notificationData,
        // Use a UUID to ensure keys remain unique across re-renders
        // and avoid collisions with server-provided IDs in tests.
        id: crypto.randomUUID(),
        timestamp: new Date(),
        read: false,
      };
      setNotifications((prev) => {
        const updated = [newNotification, ...prev].slice(0, 20);
        setUnreadCount(updated.filter((n) => !n.read).length);
        return updated;
      });
    },
    [],
  );

  const initializeNotifications = useCallback(async () => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const { data, error } = await supabase
        .from('admin_notifications')
        .select('id, timestamp, read, type, title, message, priority, metadata')
        .order('timestamp', { ascending: false })
        .limit(20);

      if (error) throw error;

      const formatted = (data || []).map((n: RawAdminNotification) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        message: n.message ?? n.content ?? '',
        timestamp: new Date(n.timestamp || n.created_at || Date.now()),
        read: n.read ?? n.is_read ?? false,
        priority: (n.priority ?? n.metadata?.priority ?? 'low') as AdminNotification['priority'],
        data: n.metadata ?? null,
      }));

      setNotifications(formatted);
      setUnreadCount(formatted.filter((n) => !n.read).length);
    } catch (err: unknown) {
      console.error('Error fetching admin notifications:', err as Error);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  const setupRealTimeMonitoring = useCallback(() => {
    if (!session?.access_token) return undefined;

    const profilesChannel = supabase
      .channel('admin-notifications-profiles')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'profiles',
        },
        (payload) => {
          addNotification({
            type: 'user_signup',
            title: 'New User Registration',
            message: `${payload.new.email} has joined the platform`,
            priority: 'low',
          });
        },
      )
      .subscribe();

    const adsChannel = supabase
      .channel('admin-notifications-ads')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ads',
        },
        (payload) => {
          addNotification({
            type: 'ad_submitted',
            title: 'New Ad Submitted',
            message: `"${payload.new.title}" is pending approval`,
            priority: 'medium',
          });
        },
      )
      .subscribe();

    const paymentsChannel = supabase
      .channel('admin-notifications-payments')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'payments',
        },
        (payload) => {
          if (payload.new.status === 'completed') {
            addNotification({
              type: 'payment_received',
              title: 'Payment Processed',
              message: `${payload.new.payment_gateway} payment of $${payload.new.amount} received`,
              priority: 'medium',
            });
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(profilesChannel);
      supabase.removeChannel(adsChannel);
      supabase.removeChannel(paymentsChannel);
    };
  }, [session?.access_token, addNotification]);

  useEffect(() => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    initializeNotifications();
    const cleanup = setupRealTimeMonitoring();
    return cleanup;
  }, [session?.access_token, initializeNotifications, setupRealTimeMonitoring]);

  const markAsRead = (id: string) => {
    if (!session?.access_token) return;
    setNotifications((prev) =>
      prev.map((notification) =>
        notification.id === id ? { ...notification, read: true } : notification,
      ),
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  };

  const markAllAsRead = () => {
    if (!session?.access_token) return;
    setNotifications((prev) => prev.map((notification) => ({ ...notification, read: true })));
    setUnreadCount(0);
  };

  const removeNotification = (id: string) => {
    if (!session?.access_token) return;
    const notification = notifications.find((n) => n.id === id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (notification && !notification.read) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
  };

  const getNotificationIcon = (type: AdminNotification['type']) => {
    switch (type) {
      case 'user_signup':
        return <Users className="h-4 w-4 text-primary" />;
      case 'ad_submitted':
        return <Target className="h-4 w-4 text-warning" />;
      case 'payment_received':
        return <DollarSign className="h-4 w-4 text-success" />;
      case 'system_alert':
        return <AlertTriangle className="h-4 w-4 text-destructive" />;
      default:
        return <Bell className="h-4 w-4 text-muted-foreground" />;
    }
  };

  const getPriorityBadge = (priority: AdminNotification['priority']) => {
    switch (priority) {
      case 'high':
        return <Badge variant="destructive">High</Badge>;
      case 'medium':
        return <Badge variant="secondary">Medium</Badge>;
      case 'low':
        return <Badge variant="outline">Low</Badge>;
    }
  };

  const formatTimestamp = (timestamp: Date) => {
    const now = new Date();
    const diffInMinutes = Math.floor((now.getTime() - timestamp.getTime()) / (1000 * 60));

    if (diffInMinutes < 1) return 'Just now';
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours}h ago`;
    return timestamp.toLocaleDateString();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-5 w-5" />
          Admin Notifications
          {unreadCount > 0 && (
            <Badge variant="default" className="ml-2">
              {unreadCount}
            </Badge>
          )}
        </CardTitle>
        {unreadCount > 0 && (
          <Button variant="ghost" size="sm" onClick={markAllAsRead}>
            Mark all read
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-4 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="h-8 w-8 bg-muted rounded" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-muted rounded w-3/4" />
                  <div className="h-3 bg-muted rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-8">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">
              Failed to load notifications
            </h3>
            <p className="text-muted-foreground mb-4">{error}</p>
            <Button variant="outline" size="sm" onClick={initializeNotifications}>
              Retry
            </Button>
          </div>
        ) : notifications.length === 0 ? (
          <div className="text-center py-8">
            <CheckCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">All caught up!</h3>
            <p className="text-muted-foreground">No new notifications at the moment.</p>
          </div>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto">
            {notifications.map((notification) => (
              <div
                key={notification.id}
                className={`flex items-start gap-3 p-3 border rounded-lg transition-colors ${
                  notification.read
                    ? 'bg-background border-border'
                    : 'bg-muted/30 border-primary/20'
                }`}
              >
                <div className="mt-1">{getNotificationIcon(notification.type)}</div>
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-medium text-foreground">{notification.title}</h4>
                    <div className="flex items-center gap-2">
                      {getPriorityBadge(notification.priority)}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeNotification(notification.id)}
                        className="h-6 w-6 p-0"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">{notification.message}</p>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatTimestamp(notification.timestamp)}
                    </span>
                    {!notification.read && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => markAsRead(notification.id)}
                        className="text-xs h-6"
                      >
                        Mark read
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
