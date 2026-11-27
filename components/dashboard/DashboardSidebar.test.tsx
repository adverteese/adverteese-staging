import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SidebarProvider } from '@/components/ui/sidebar';
import { DashboardSidebar } from './DashboardSidebar';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { email: 'admin@example.com' },
    userProfile: { role: 'admin', first_name: 'Admin', last_name: 'User' },
    signOut: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}));

const mockUseSubscriptionStatus = vi.fn();

vi.mock('@/hooks/useSubscriptionStatus', () => ({
  useSubscriptionStatus: () => mockUseSubscriptionStatus(),
}));

const renderWithPath = (path: string) =>
  render(
    <SidebarProvider>
      <MemoryRouter initialEntries={[path]}>
        <DashboardSidebar />
      </MemoryRouter>
    </SidebarProvider>,
  );

describe('DashboardSidebar route visibility', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    mockUseSubscriptionStatus.mockReturnValue({
      subscriptionStatus: {
        plan: { tier: 'enterprise', name: 'Elite' },
        isActive: true,
        isExpired: false,
        maxPlatforms: -1,
        allowedPlatforms: [],
        hasAdvancedFeatures: true,
        hasAIGeneration: true,
        adLimit: -1,
        adsCreated: 0,
        expiresAt: null,
        expiredPlan: null,
      },
      loading: false,
      error: null,
      canEditAds: () => true,
      getReadOnlyReason: () => null,
      canCreateAd: () => true,
      refetch: vi.fn(),
    });
  });

  it('renders admin sections only on /admin routes', () => {
    renderWithPath('/admin/dashboard');
    expect(screen.getByRole('link', { name: /admin dashboard/i })).toBeDefined();
    expect(screen.queryByRole('link', { name: /^dashboard$/i })).toBeNull();
  });

  it('shows user sections and hides admin sections on non-admin routes', () => {
    renderWithPath('/dashboard');
    expect(screen.getByRole('link', { name: /^dashboard$/i })).toBeDefined();
    expect(screen.getAllByRole('link', { name: /my ads/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /messages/i })).toBeDefined();
    expect(screen.getByRole('link', { name: /billing/i })).toBeDefined();
    expect(screen.queryByRole('link', { name: /admin dashboard/i })).toBeNull();
  });

  it('shows Generative AI link for eligible plans', () => {
    renderWithPath('/dashboard');
    expect(screen.getByRole('link', { name: /generative ai/i })).toBeDefined();
  });

  it('hides Generative AI link for lower tiers', () => {
    mockUseSubscriptionStatus.mockReturnValue({
      subscriptionStatus: {
        plan: { tier: 'basic', name: 'Basic' },
        isActive: true,
        isExpired: false,
        maxPlatforms: 0,
        allowedPlatforms: [],
        hasAdvancedFeatures: false,
        hasAIGeneration: false,
        adLimit: 10,
        adsCreated: 0,
        expiresAt: null,
        expiredPlan: null,
      },
      loading: false,
      error: null,
      canEditAds: () => true,
      getReadOnlyReason: () => null,
      canCreateAd: () => true,
      refetch: vi.fn(),
    });
    renderWithPath('/dashboard');
    expect(screen.queryByRole('link', { name: /generative ai/i })).toBeNull();
  });
});
