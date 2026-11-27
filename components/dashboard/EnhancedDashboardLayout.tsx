import React, { ReactNode, useEffect, useState, Suspense } from 'react';
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { DashboardSidebar } from './DashboardSidebar';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { AlertTriangle, Bell, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NotificationSystem } from '@/components/notifications/NotificationSystem';
import { useNavigate } from '@/lib/navigation';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import { AdminFooter } from './AdminFooter';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

interface DashboardLayoutProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  title,
  subtitle,
  actions,
}) => {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const navigate = useNavigate();
  const { settings } = useSystemSettings();
  const { user } = useAuth();


  const executeSearch = () => {
    const query = searchQuery.trim();
    if (query) {
      navigate(`/dashboard/search?query=${encodeURIComponent(query)}`);
      setSearchQuery('');
    }
  };

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    executeSearch();
  };

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    let isActive = true;

    const syncUnreadCount = async () => {
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);

      if (error || !isActive) {
        return;
      }

      setUnreadNotifications(count ?? 0);
    };

    syncUnreadCount();

    const channel = supabase
      .channel(`dashboard-notification-dot-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          syncUnreadCount();
        },
      )
      .subscribe();

    return () => {
      isActive = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <DashboardSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          {settings?.maintenanceMode && (
            <div className="bg-yellow-500 text-black text-center py-2 text-sm flex items-center justify-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              Maintenance mode is enabled. Some features may be unavailable.
            </div>
          )}
          {/* Top Header */}
          <header className="h-14 sm:h-16 border-b sticky top-0 z-10 border-border bg-card flex items-center justify-between px-4 sm:px-6">
            <div className="flex items-center space-x-2 sm:space-x-4 flex-1">
              <SidebarTrigger />
              <form
                onSubmit={handleSearch}
                className="hidden lg:flex items-center space-x-2 bg-muted rounded-md px-3 py-2 flex-1 max-w-sm"
              >
                <Search className="w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search"
                  className="border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </form>
              <Button variant="ghost" size="sm" className="lg:hidden" onClick={executeSearch}>
                <Search className="w-4 h-4" />
              </Button>
            </div>

            <div className="flex items-center space-x-2 sm:space-x-4">
              <ThemeToggle />
              <Popover open={notificationsOpen} onOpenChange={setNotificationsOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="relative h-9 w-9 rounded-full text-foreground dark:text-white"
                    aria-label="Open notifications"
                  >
                    <Bell className="h-5 w-5 text-current" />
                    {user?.id && unreadNotifications > 0 ? (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-card" />
                    ) : null}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0" align="end">
                  <Suspense fallback={<div className="p-4 text-center">Loading...</div>}>
                    <NotificationSystem onClose={() => setNotificationsOpen(false)} />
                  </Suspense>
                </PopoverContent>
              </Popover>
            </div>
          </header>

          {/* Page Header */}
          {(title || actions) && (
            <div className="border-b border-border bg-card px-4 sm:px-6 py-3 sm:py-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-0">
                <div className="min-w-0">
                  {title && (
                    <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">
                      {title}
                    </h1>
                  )}
                  {subtitle && (
                    <p className="text-muted-foreground mt-1 text-sm sm:text-base">{subtitle}</p>
                  )}
                </div>
                {actions && (
                  <div className="flex items-center space-x-2 flex-shrink-0">{actions}</div>
                )}
              </div>
            </div>
          )}

          {/* Main Content */}
          <main className="flex-1 min-w-0 p-3 sm:p-4 lg:p-6 bg-muted/30 overflow-y-auto">
            {children}
          </main>
          <AdminFooter />
        </div>
      </div>
    </SidebarProvider>
  );
};

