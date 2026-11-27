'use client';

import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { AdminErrorBoundary } from '@/components/admin/ErrorBoundary';
import { TestimonialsManagement } from '@/components/admin/TestimonialsManagement';

const AdminTestimonials = () => {
  return (
    <DashboardLayout
      title="Testimonials"
      subtitle="Collect, review, and publish customer success stories"
    >
      <AdminErrorBoundary>
        <TestimonialsManagement />
      </AdminErrorBoundary>
    </DashboardLayout>
  );
};

export default AdminTestimonials;
