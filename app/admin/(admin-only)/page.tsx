import type { Metadata } from 'next';
import AdminDashboardPageClient from './AdminDashboardPageClient';

export const metadata: Metadata = {
  title: 'Admin Dashboard',
  description: 'Admin dashboard page for Adverteese.',
};

export default function Page() {
  return <AdminDashboardPageClient />;
}
