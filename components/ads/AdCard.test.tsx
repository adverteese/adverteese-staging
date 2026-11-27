import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdCard } from './AdCard';

vi.mock('next/image', () => ({
  default: ({ alt, ...props }: any) => <img alt={alt} {...props} />,
}));

vi.mock('@/components/ads/CustomVideoPlayer', () => ({
  CustomVideoPlayer: ({ src }: { src: string }) => <video data-testid="custom-video" src={src} />,
}));

vi.mock('@/components/ads/FreeTierWatermark', () => ({
  FreeTierWatermark: () => <div data-testid="free-tier-watermark" />,
}));

const incrementViewsMock = vi.fn();
const incrementClicksMock = vi.fn();

vi.mock('@/hooks/useAdAnalytics', () => ({
  useAdAnalytics: () => ({
    incrementViews: incrementViewsMock,
    incrementClicks: incrementClicksMock,
    getMetrics: vi.fn().mockReturnValue(null),
    isUpdating: false,
  }),
}));

const createAd = (overrides: Record<string, unknown> = {}) => ({
  id: 'ad-1',
  title: 'Clean Design Campaign',
  description: 'A premium campaign card with clearer hierarchy.',
  image_url: 'https://example.com/image.jpg',
  views_count: 12,
  clicks_count: 4,
  created_at: '2026-01-15T12:00:00.000Z',
  services: ['Branding', 'Creative Direction', 'Strategy'],
  unique_slug: 'clean-design-campaign',
  user_id: 'user-1',
  featured_until: null,
  advertiser_profiles: {
    first_name: 'Alex',
    last_name: 'Rivera',
  },
  ad_categories: { name: 'Marketing', slug: 'marketing' },
  user_subscriptions: [
    {
      status: 'active',
      subscription_plans: {
        tier: 'premium',
        name: 'Premium',
      },
    },
  ],
  ...overrides,
});

describe('AdCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders core content and primary action', () => {
    render(
      <AdCard
        ad={createAd() as any}
        onView={vi.fn()}
        onCTAClick={vi.fn()}
        onShare={vi.fn()}
        onToggleLove={vi.fn()}
        onToggleBookmark={vi.fn()}
      />,
    );

    expect(screen.getByText('Clean Design Campaign')).toBeTruthy();
    expect(screen.getByText('A premium campaign card with clearer hierarchy.')).toBeTruthy();
    expect(screen.getByText('Marketing')).toBeTruthy();
    expect(screen.getByRole('button', { name: /view details/i })).toBeTruthy();
  });

  it('calls onView when card container is clicked', () => {
    const onView = vi.fn();

    render(
      <AdCard
        ad={createAd() as any}
        onView={onView}
        onCTAClick={vi.fn()}
        onShare={vi.fn()}
        onToggleLove={vi.fn()}
        onToggleBookmark={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Clean Design Campaign'));

    expect(onView).toHaveBeenCalledWith('ad-1');
    expect(incrementViewsMock).toHaveBeenCalledWith('ad-1');
  });

  it('clicking primary action triggers view only once', () => {
    const onView = vi.fn();

    render(
      <AdCard
        ad={createAd() as any}
        onView={onView}
        onCTAClick={vi.fn()}
        onShare={vi.fn()}
        onToggleLove={vi.fn()}
        onToggleBookmark={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /view details/i }));

    expect(onView).toHaveBeenCalledTimes(1);
    expect(onView).toHaveBeenCalledWith('ad-1');
  });

  it('overflow menu exposes secondary actions and triggers callbacks', () => {
    const onShare = vi.fn();
    const onToggleLove = vi.fn();
    const onToggleBookmark = vi.fn();

    render(
      <AdCard
        ad={createAd() as any}
        onView={vi.fn()}
        onCTAClick={vi.fn()}
        onShare={onShare}
        onToggleLove={onToggleLove}
        onToggleBookmark={onToggleBookmark}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /more actions for clean design campaign/i }));

    fireEvent.click(screen.getByText('Share'));
    fireEvent.click(screen.getByRole('button', { name: /more actions for clean design campaign/i }));
    fireEvent.click(screen.getByText('Love'));
    fireEvent.click(screen.getByRole('button', { name: /more actions for clean design campaign/i }));
    fireEvent.click(screen.getByText('Bookmark'));

    expect(onShare).toHaveBeenCalledWith(expect.objectContaining({ id: 'ad-1' }));
    expect(onToggleLove).toHaveBeenCalledWith(expect.objectContaining({ id: 'ad-1' }));
    expect(onToggleBookmark).toHaveBeenCalledWith(expect.objectContaining({ id: 'ad-1' }));
  });

  it('shows featured badge when featured is active', () => {
    render(
      <AdCard
        ad={createAd({ featured_until: '2099-01-01T00:00:00.000Z' }) as any}
        onView={vi.fn()}
        onCTAClick={vi.fn()}
        onShare={vi.fn()}
        onToggleLove={vi.fn()}
        onToggleBookmark={vi.fn()}
      />,
    );

    expect(screen.getByText('Featured')).toBeTruthy();
  });

  it('shows CTA only in overflow and triggers CTA callback', () => {
    const onCTAClick = vi.fn();

    render(
      <AdCard
        ad={createAd({ cta_text: 'Visit Website', cta_url: 'https://example.com' }) as any}
        onView={vi.fn()}
        onCTAClick={onCTAClick}
        onShare={vi.fn()}
        onToggleLove={vi.fn()}
        onToggleBookmark={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /visit website/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /more actions for clean design campaign/i }));
    fireEvent.click(screen.getByText('Visit Website'));

    expect(incrementClicksMock).toHaveBeenCalledWith('ad-1');
    expect(onCTAClick).toHaveBeenCalledWith('ad-1', 'https://example.com');
  });

  it('does not render CTA menu item when CTA is missing', () => {
    render(
      <AdCard
        ad={createAd() as any}
        onView={vi.fn()}
        onCTAClick={vi.fn()}
        onShare={vi.fn()}
        onToggleLove={vi.fn()}
        onToggleBookmark={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /more actions for clean design campaign/i }));
    expect(screen.queryByText('Visit Website')).not.toBeInTheDocument();
  });
});
