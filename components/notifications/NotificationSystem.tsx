import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Bell, CheckCircle, AlertTriangle, Info, X } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

interface Notification {
  id: string;
  title: string;
  content: string;
  type: string;
  is_read: boolean;
  created_at: string;
  user_id: string;
  metadata?: NotificationMetadata;
}

interface NotificationMetadata {
  announcement_id?: string;
  senderName?: string;
  senderEmail?: string;
  senderPhone?: string;
  priority?: string;
  [key: string]: unknown;
}

interface NotificationSystemProps {
  onClose?: () => void;
}

export const NotificationSystem = ({ onClose }: NotificationSystemProps) => {
  const { user, session } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const fetchNotifications = useCallback(async () => {
    if (!user?.id || !session?.access_token) {
      setLoading(false);
      return;
    }
    try {
      const now = new Date();
      const [notifRes, annRes] = await Promise.all([
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', user?.id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('announcements').select('*').eq('is_active', true),
      ]);

      if (notifRes.error) {
        console.error('Error fetching notifications:', notifRes.error);
        toast.error('Failed to load notifications');
        return;
      }

      let items = notifRes.data || [];
      if (!annRes.error && annRes.data) {
        const existingIds = new Set(items.map((n) => n.metadata?.announcement_id));
        const activeAnns = annRes.data
          .filter(
            (a) =>
              (!a.starts_at || new Date(a.starts_at) <= now) &&
              (!a.ends_at || new Date(a.ends_at) >= now),
          )
          .filter((a) => !existingIds.has(a.id))
          .map((a) => ({
            id: `announcement-${a.id}`,
            title: a.title,
            content: a.content,
            type: a.type,
            is_read: false,
            created_at: a.created_at,
            user_id: user!.id,
          }));
        items = [...activeAnns, ...items];
      }

      setNotifications(items);
      setUnreadCount(items.filter((n) => !n.is_read).length);
    } catch (error) {
      console.error('Error fetching notifications:', error);
      toast.error('Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, user]);

  const setupRealtimeSubscription = useCallback(() => {
    if (!user?.id || !session?.access_token) return undefined;

    const channel = supabase
      .channel('notifications-changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const newNotification = payload.new as Notification;
          setNotifications((prev) => [newNotification, ...prev]);
          setUnreadCount((prev) => prev + 1);

          // Show toast with sender details for message notifications
          if (newNotification.type === 'message' && newNotification.metadata?.senderName) {
            toast.info(`New message from ${newNotification.metadata.senderName}`);
          } else {
            toast.info('New notification received');
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token, user]);

  useEffect(() => {
    if (!user || !session?.access_token) {
      setLoading(false);
      return;
    }

    fetchNotifications();
    const cleanup = setupRealtimeSubscription();
    return () => {
      cleanup?.();
    };
  }, [session?.access_token, user, fetchNotifications, setupRealtimeSubscription]);

  const markAsRead = async (notificationId: string) => {
    if (!session?.access_token) return;
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId);

      if (error) throw error;

      setNotifications((prev) =>
        prev.map((notification) =>
          notification.id === notificationId ? { ...notification, is_read: true } : notification,
        ),
      );

      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const markAllAsRead = async () => {
    if (!session?.access_token || !user?.id) return;
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', user?.id)
        .eq('is_read', false);

      if (error) throw error;

      setNotifications((prev) => prev.map((notification) => ({ ...notification, is_read: true })));
      setUnreadCount(0);
      toast.success('All notifications marked as read');
    } catch (error) {
      console.error('Error marking all notifications as read:', error);
      toast.error('Failed to mark notifications as read');
    }
  };

  const deleteNotification = async (notificationId: string) => {
    if (!session?.access_token) return;
    try {
      const { error } = await supabase.from('notifications').delete().eq('id', notificationId);

      if (error) throw error;

      const notification = notifications.find((n) => n.id === notificationId);
      if (notification && !notification.is_read) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }

      setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
      toast.success('Notification deleted');
    } catch (error) {
      console.error('Error deleting notification:', error);
      toast.error('Failed to delete notification');
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'success':
        return <CheckCircle className="w-4 h-4 text-green-600" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-yellow-600" />;
      case 'error':
        return <AlertTriangle className="w-4 h-4 text-red-600" />;
      default:
        return <Info className="w-4 h-4 text-blue-600" />;
    }
  };

  if (loading) {
    return (
      <Card className="w-80">
        <CardContent className="p-4">
          <div className="flex items-center justify-center">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-80 max-h-96">
      <CardHeader className="p-4 pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Bell className="w-4 h-4" />
            <CardTitle className="text-base">Notifications</CardTitle>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="text-xs">
                {unreadCount}
              </Badge>
            )}
          </div>
          <div className="flex items-center space-x-1">
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={markAllAsRead}
                className="text-xs h-7 px-2"
              >
                Mark all read
              </Button>
            )}
            {onClose && (
              <Button variant="ghost" size="sm" onClick={onClose} className="h-7 w-7 p-0">
                <X className="w-3 h-3" />
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <Separator />

      <CardContent className="p-0">
        <ScrollArea className="h-80">
          {notifications.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground">
              <Bell className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p>No notifications yet</p>
            </div>
          ) : (
            <div className="divide-y">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`p-4 hover:bg-muted/50 cursor-pointer ${
                    !notification.is_read ? 'bg-primary/5' : ''
                  }`}
                  onClick={() => !notification.is_read && markAsRead(notification.id)}
                >
                  <div className="flex items-start justify-between space-x-2">
                    <div className="flex items-start space-x-2 flex-1 min-w-0">
                      {getIcon(notification.type)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center space-x-2 mb-1">
                          <p className="text-sm font-medium truncate">{notification.title}</p>
                          {!notification.is_read && (
                            <div className="w-2 h-2 bg-primary rounded-full flex-shrink-0"></div>
                          )}
                        </div>

                        {/* Show sender details for message notifications */}
                        {notification.type === 'message' && notification.metadata?.senderName && (
                          <div className="mb-2 p-2 bg-muted/30 rounded text-xs">
                            <p className="font-medium text-foreground">
                              From: {notification.metadata.senderName}
                            </p>
                            {notification.metadata.senderEmail && (
                              <p className="text-muted-foreground">
                                Email: {notification.metadata.senderEmail}
                              </p>
                            )}
                            {notification.metadata.senderPhone && (
                              <p className="text-muted-foreground">
                                Phone: {notification.metadata.senderPhone}
                              </p>
                            )}
                          </div>
                        )}

                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {notification.content}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {format(new Date(notification.created_at), 'MMM dd, h:mm a')}
                        </p>

                        {/* Show action button for message notifications */}
                        {notification.type === 'message' && (
                          <Button
                            variant="link"
                            size="sm"
                            className="p-0 h-auto text-xs mt-1"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const { InputValidator } = await import(
                                '@/components/security/InputValidator'
                              );
                              InputValidator.safeInternalRedirect('/messages');
                            }}
                          >
                            View Messages
                          </Button>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteNotification(notification.id);
                      }}
                      className="h-6 w-6 p-0 opacity-50 hover:opacity-100"
                    >
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
};

export default NotificationSystem;
