'use client';

import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { AdminErrorBoundary } from '@/components/admin/ErrorBoundary';
import { AdminHealthCheck } from '@/components/admin/AdminHealthCheck';

const AdminSystemHealth = () => {
  return (
    <DashboardLayout
      title="System Health"
      subtitle="Monitor uptime, background jobs, and third-party integrations"
    >
      <AdminErrorBoundary>
        <AdminHealthCheck />
      </AdminErrorBoundary>
    </DashboardLayout>
  );
};

export default AdminSystemHealth;
