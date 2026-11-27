'use client';

import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { AdminErrorBoundary } from '@/components/admin/ErrorBoundary';
import { PlatformAnalytics } from '@/components/admin/PlatformAnalytics';

const AdminPlatformAnalytics = () => {
  return (
    <DashboardLayout
      title="Platform Analytics"
      subtitle="Track performance across every advertising channel"
    >
      <AdminErrorBoundary>
        <PlatformAnalytics />
      </AdminErrorBoundary>
    </DashboardLayout>
  );
};

export default AdminPlatformAnalytics;
