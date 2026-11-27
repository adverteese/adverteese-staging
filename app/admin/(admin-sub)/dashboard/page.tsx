'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { SimplifiedAdminDashboard } from '@/components/admin/SimplifiedAdminDashboard';
import { AdminErrorBoundary } from '@/components/admin/ErrorBoundary';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  RefreshCw,
  BarChart3,
  CreditCard,
  Mail,
  MessageSquare,
  Settings,
  Activity,
  FileText,
} from 'lucide-react';
import { Link } from '@/lib/navigation';
import { useAuth } from '@/hooks/useAuth';

export default function AdminDashboard() {
  const { userProfile } = useAuth();
  const isSubAdmin = userProfile?.role === 'sub_admin';
  const handleRefresh = () => {
    window.location.reload();
  };

  return (
    <DashboardLayout
      title="Admin Dashboard"
      subtitle="Manage users, content, and platform integrations"
      actions={
        <Button onClick={handleRefresh} variant="outline" size="sm">
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      }
    >
      <div className="space-y-8">
        <AdminErrorBoundary>
          <SimplifiedAdminDashboard />
        </AdminErrorBoundary>

        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Explore admin tools</h2>
            <p className="text-sm text-muted-foreground">
              Access detailed analytics and management pages for every aspect of the platform.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[
              {
                title: 'Platform Analytics',
                description: 'Monitor cross-channel performance and campaign trends.',
                icon: BarChart3,
                href: '/admin/platform-analytics',
              },
              {
                title: 'Content Management',
                description: 'Curate categories, announcements, and blog structure.',
                icon: FileText,
                href: '/admin/content',
              },
              {
                title: 'Subscription Plans',
                description: 'Create, update, and analyse pricing plans in depth.',
                icon: CreditCard,
                href: '/admin/subscription-plans',
              },
              {
                title: 'Newsletter Subscribers',
                description: 'Review and manage mailing list growth and activity.',
                icon: Mail,
                href: '/admin/subscribers',
              },
              {
                title: 'Testimonials',
                description: 'Curate social proof and highlight customer success.',
                icon: MessageSquare,
                href: '/admin/testimonials',
              },
              {
                title: 'Platform Settings',
                description: 'Configure integrations, automation, and global defaults.',
                icon: Settings,
                href: '/admin/platform-settings',
              },
              {
                title: 'System Health',
                description: 'Run diagnostics and monitor the stability of services.',
                icon: Activity,
                href: '/admin/system-health',
              },
            ]
              .filter((item) => {
                if (!isSubAdmin) return true;
                return item.href === '/admin/platform-analytics' || item.href === '/admin/content';
              })
              .map((item) => (
              <Card key={item.title} className="flex flex-col">
                <CardHeader className="flex flex-row items-center gap-3 pb-3">
                  <div className="rounded-full bg-primary/10 p-2 text-primary">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{item.title}</CardTitle>
                    <CardDescription>{item.description}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="mt-auto pt-0">
                  <Button asChild variant="secondary" className="w-full">
                    <Link to={item.href}>Open {item.title}</Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}

