import React, { useState, useEffect } from 'react';
import { SimpleAdminMetrics } from './SimpleAdminMetrics';
import { AdminUserOverview } from './AdminUserOverview';
import { AdminRevenueTracking } from './AdminRevenueTracking';
import { AdminSystemStatus } from './AdminSystemStatus';
import { AdminAdApproval } from './AdminAdApproval';
import { AdminNotifications } from './AdminNotifications';
import { AdminAnalyticsDashboard } from './AdminAnalyticsDashboard';
import { AdminPublishingLog } from '@/components/dashboard/AdminPublishingLog';
import { AdminQuickActions } from '@/components/dashboard/AdminQuickActions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/lib/navigation';
import { FileText, BookOpen, BarChart3 } from 'lucide-react';

export function SimplifiedAdminDashboard() {
  const { session, userProfile } = useAuth();
  const [pendingAdsCount, setPendingAdsCount] = useState(0);
  const isSubAdmin = userProfile?.role === 'sub_admin';

  useEffect(() => {
    if (!session?.access_token) {
      setPendingAdsCount(0);
      return;
    }

    const fetchPendingCount = async () => {
      try {
        const { count, error } = await supabase
          .from('ads')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending_approval');

        if (error) throw error;
        setPendingAdsCount(count ?? 0);
      } catch (error) {
        console.error('Error fetching pending ads count:', error);
      }
    };

    fetchPendingCount();

    const channel = supabase
      .channel('admin-pending-ads-count')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ads' }, fetchPendingCount)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token]);

  const handleAdApproved = () => {
    setPendingAdsCount((prev) => Math.max(0, prev - 1));
  };

  const quickActionLinks = isSubAdmin
    ? ['/admin/content', '/admin/blog', '/admin/platform-analytics']
    : undefined;

  const overviewContent = (
    <div className="grid grid-cols-1 gap-6">
      <AdminUserOverview />
      <div>
        <AdminRevenueTracking />
      </div>
    </div>
  );

  const approvalsContent = (
    <div className="space-y-6">
      <AdminAdApproval onAdApproved={handleAdApproved} />
    </div>
  );

  const notificationsContent = (
    <div className="space-y-6">
      <AdminNotifications />
    </div>
  );

  const systemContent = (
    <div className="space-y-6">
      <AdminSystemStatus />
    </div>
  );

  const contentResources = [
    {
      title: 'Content Management',
      description: 'Maintain ad and blog categories, announcements, and assets.',
      href: '/admin/content',
      icon: FileText,
    },
    {
      title: 'Blog Management',
      description: 'Create, edit, and schedule articles for the public site.',
      href: '/admin/blog',
      icon: BookOpen,
    },
  ];

  const contentManagementContent = (
    <div className="grid gap-4 md:grid-cols-2">
      {contentResources.map((resource) => (
        <Card key={resource.title} className="flex flex-col">
          <CardHeader className="flex flex-row items-center gap-3 pb-3">
            <div className="rounded-full bg-primary/10 p-2 text-primary">
              <resource.icon className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">{resource.title}</CardTitle>
              <CardDescription>{resource.description}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="mt-auto pt-0">
            <Button asChild variant="secondary" className="w-full">
              <Link to={resource.href}>Open {resource.title}</Link>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  const analyticsContent = (
    <div className="space-y-6">
      <AdminAnalyticsDashboard />
      {isSubAdmin && (
        <Card className="border-dashed">
          <CardHeader className="flex flex-row items-center gap-3 pb-3">
            <div className="rounded-full bg-primary/10 p-2 text-primary">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base">Platform Analytics</CardTitle>
              <CardDescription>Jump into the full analytics workspace.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="mt-auto pt-0">
            <Button asChild variant="outline" className="w-full">
              <Link to="/admin/platform-analytics">Open Platform Analytics</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );

  const publishingContent = (
    <div className="space-y-6">
      <AdminPublishingLog />
    </div>
  );

  const defaultTabs = [
    { value: 'overview', label: 'Overview', content: overviewContent },
    { value: 'approvals', label: 'Approvals', content: approvalsContent },
    { value: 'notifications', label: 'Notifications', content: notificationsContent },
    { value: 'publishing', label: 'Publishing', content: publishingContent },
    { value: 'analytics', label: 'Analytics', content: analyticsContent },
    { value: 'system', label: 'System', content: systemContent },
  ];

  const subAdminTabs = [
    { value: 'content', label: 'Content', content: contentManagementContent },
    { value: 'publishing', label: 'Publishing', content: publishingContent },
    { value: 'analytics', label: 'Analytics', content: analyticsContent },
  ];

  const tabsConfig = isSubAdmin ? subAdminTabs : defaultTabs;
  const defaultTabValue = tabsConfig[0]?.value ?? 'overview';

  return (
    <div className="space-y-6">
      {/* Quick Admin Metrics */}
      <SimpleAdminMetrics />

      {/* Quick Actions */}
      <AdminQuickActions
        pendingAds={pendingAdsCount}
        unreadMessages={0}
        systemAlerts={0}
        visibleLinks={quickActionLinks}
      />

      {/* Admin Dashboard Tabs */}
      <Tabs defaultValue={defaultTabValue} className="space-y-4">
        <TabsList className="w-full flex-wrap gap-2 sm:flex-nowrap">
          {tabsConfig.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="flex-1 basis-1/2 sm:basis-auto sm:flex-none"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {tabsConfig.map((tab) => (
          <TabsContent key={tab.value} value={tab.value} className="space-y-6">
            {tab.content}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

