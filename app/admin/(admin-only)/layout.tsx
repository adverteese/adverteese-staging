'use client';

import type { ReactNode } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

export default function AdminOnlyLayout({ children }: { children: ReactNode }) {
  return <ProtectedRoute requireRole='admin'>{children}</ProtectedRoute>;
}
