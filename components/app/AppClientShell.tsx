// @ts-nocheck
'use client';

import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSystemSettings } from '@/hooks/useSystemSettings';
import Maintenance from '@/components/app/MaintenanceView';
import CookieConsent from '@/components/ui/CookieConsent';
import { PageLoadingProvider } from '@/hooks/usePageLoading';

const HIDDEN_ASSISTANT_PREFIXES = [
  '/auth',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/confirm-email',
  '/maintenance',
  '/videv',
];

const resolveAssistantPage = (pathname: string) => {
  if (pathname.startsWith('/dashboard') || pathname.startsWith('/ads/manage')) return 'dashboard';
  if (pathname.startsWith('/analytics')) return 'analytics';
  if (pathname.startsWith('/ads/create') || pathname.startsWith('/ads/edit')) return 'create-ad';
  if (pathname.startsWith('/pricing')) return 'pricing';
  return undefined;
};

const AssistantPortal = () => {
  const pathname = usePathname().toLowerCase();
  const { user } = useAuth();
  const [AIAssistantWidget, setAIAssistantWidget] = useState<null | ComponentType<{ context: { page?: string; userId?: string } }>>(null);

  useEffect(() => {
    let mounted = true;
    import('@/components/ai/AIAssistant').then((mod) => {
      if (mounted) setAIAssistantWidget(() => mod.default);
    });
    return () => {
      mounted = false;
    };
  }, []);

  if (!user || !AIAssistantWidget) return null;
  if (HIDDEN_ASSISTANT_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;

  const pageContext = resolveAssistantPage(pathname);
  const context: { page?: string; userId?: string } = { userId: user.id };
  if (pageContext) context.page = pageContext;

  return <AIAssistantWidget context={context} />;
};

export default function AppClientShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { settings } = useSystemSettings();
  const [bypass, setBypass] = useState(false);

  useEffect(() => {
    setBypass(window.localStorage.getItem('maintenanceBypass') === '1');
  }, [pathname]);

  const showMaintenance = Boolean(settings?.maintenanceMode && !bypass && pathname !== '/Videv');

  return (
    <PageLoadingProvider>
      {showMaintenance ? <Maintenance /> : children}
      <AssistantPortal />
      <CookieConsent />
    </PageLoadingProvider>
  );
}
