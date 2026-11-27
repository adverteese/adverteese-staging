'use client';

import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { AdminErrorBoundary } from '@/components/admin/ErrorBoundary';
import { PlatformSettings } from '@/components/admin/PlatformSettings';
import PlanningStepsSwitch from '@/components/admin/PlanningStepsSwitch';

const AdminPlatformSettings = () => {
  return (
    <DashboardLayout
      title="Platform Settings"
      subtitle="Configure integrations, automation, and operational defaults"
    >
      <AdminErrorBoundary>
        <PlanningStepsSwitch />
        <PlatformSettings />
      </AdminErrorBoundary>
    </DashboardLayout>
  );
};

export default AdminPlatformSettings;
