import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { PlatformPublishingSelector } from '@/components/ads/PlatformPublishingSelector';

vi.mock('@/lib/navigation', () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

describe('PlatformPublishingSelector default connected accounts', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const baseProps = {
    selectedPlatforms: ['facebook_ads'],
    onPlatformsChange: vi.fn(),
    maxPlatforms: 3,
    allowedPlatforms: ['facebook_ads', 'google_ads'],
    visiblePlatforms: ['facebook_ads', 'google_ads'],
    connectedPlatforms: ['facebook_ads', 'google_ads'],
    platformsLoading: false,
  };

  it('shows default account rows with billing badge for selected platforms', () => {
    render(
      <PlatformPublishingSelector
        {...baseProps}
        defaultConnections={{
          facebook_ads: {
            accountName: 'Acme Facebook Account',
            billingStatus: 'verified',
            hasDefault: true,
          },
        }}
      />,
    );

    expect(screen.getByText('Default Connected Accounts')).toBeDefined();
    expect(screen.getByText('Acme Facebook Account')).toBeDefined();
    expect(screen.getByText('Billing verified')).toBeDefined();
  });

  it('shows warning and social connections link when selected platform has no default account', () => {
    render(
      <PlatformPublishingSelector
        {...baseProps}
        selectedPlatforms={['google_ads']}
        defaultConnections={{
          google_ads: {
            accountName: null,
            billingStatus: 'unknown',
            hasDefault: false,
          },
        }}
      />,
    );

    expect(screen.getByText('No default account connected for this platform.')).toBeDefined();
    expect(screen.getByText('Manage in Social Connections')).toBeDefined();
  });

  it('does not render default connected accounts section when no platforms are selected', () => {
    render(
      <PlatformPublishingSelector
        {...baseProps}
        selectedPlatforms={[]}
        defaultConnections={{}}
      />,
    );

    expect(screen.queryByText('Default Connected Accounts')).toBeNull();
  });

  it('hides billing badges when billing status display is disabled', () => {
    render(
      <PlatformPublishingSelector
        {...baseProps}
        defaultConnections={{
          facebook_ads: {
            accountName: 'Acme Facebook Account',
            billingStatus: 'verified',
            hasDefault: true,
          },
        }}
        showBillingStatus={false}
      />,
    );

    expect(screen.getAllByText('Acme Facebook Account').length).toBeGreaterThan(0);
    expect(screen.queryByText('Billing verified')).toBeNull();
  });

  it('allows enterprise platform-wallet selection without connected accounts', () => {
    const onPlatformsChange = vi.fn();
    render(
      <PlatformPublishingSelector
        {...baseProps}
        selectedPlatforms={[]}
        onPlatformsChange={onPlatformsChange}
        connectedPlatforms={[]}
        defaultConnections={{
          facebook_ads: {
            accountName: null,
            billingStatus: 'unknown',
            hasDefault: false,
          },
        }}
        requireConnectedAccounts={false}
      />,
    );

    const firstEnabledCheckbox = screen
      .getAllByRole('checkbox')
      .find((checkbox) => !checkbox.hasAttribute('disabled'));
    expect(firstEnabledCheckbox).toBeDefined();
    fireEvent.click(firstEnabledCheckbox!);
    expect(onPlatformsChange).toHaveBeenCalled();
    expect(
      screen.queryByText('Connect and set a default account in Social Connections'),
    ).toBeNull();
  });
});
