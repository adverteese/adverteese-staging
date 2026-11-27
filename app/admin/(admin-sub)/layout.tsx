'use client';

import type { ReactNode } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

export default function AdminSubLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute requireRole='admin' allowedRoles={['sub_admin']}>
      {children}
    </ProtectedRoute>
  );
}
