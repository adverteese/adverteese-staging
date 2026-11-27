'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { ErrorBoundary } from '@/components/notifications/ErrorBoundary';
import { AuthProvider } from '@/hooks/useAuth';
import { SystemSettingsProvider } from '@/hooks/useSystemSettings';
import { ensureCsrfToken } from '@/integrations/supabase/csrf';
import AppClientShell from '@/components/app/AppClientShell';

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    ensureCsrfToken().catch(() => undefined);

    const clearBypass = () => window.localStorage.removeItem('maintenanceBypass');
    window.addEventListener('beforeunload', clearBypass);
    return () => window.removeEventListener('beforeunload', clearBypass);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <TooltipProvider>
          <ErrorBoundary>
            <AuthProvider>
              <SystemSettingsProvider>
                <Toaster />
                <Sonner />
                <AppClientShell>{children}</AppClientShell>
              </SystemSettingsProvider>
            </AuthProvider>
          </ErrorBoundary>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
