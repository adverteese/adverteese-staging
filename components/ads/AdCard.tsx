import Image from 'next/image';
import type { MouseEvent } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SubscriptionBadge } from '@/components/ui/subscription-badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Eye,
  MessageCircle,
  ExternalLink,
  Star,
  Share2,
  Heart,
  Bookmark,
  MoreHorizontal,
} from 'lucide-react';
import { useAdAnalytics } from '@/hooks/useAdAnalytics';
import { isFeatureActive, remainingFeatureDays } from '@/utils/featuredAds';
import type { GalleryMedia } from '@/components/ads/ImageGallery';
import { FreeTierWatermark } from '@/components/ads/FreeTierWatermark';
import { CustomVideoPlayer } from '@/components/ads/CustomVideoPlayer';

interface AdCardProps {
  ad: {
    id: string;
    title: string;
    description: string;
    image_url?: string;
    cta_text?: string;
    cta_url?: string;
    views_count: number;
    clicks_count: number;
    created_at: string;
    services?: string[];
    unique_slug: string;
    user_id: string;
    video_url?: string | null;
    audience_label?: string | null;
    is_featured?: boolean;
    featured_until?: string | null;
    advertiser_profiles?: {
      first_name?: string;
      last_name?: string;
      avatar_url?: string;
    };
    ad_categories: {
      name: string;
      slug: string;
    };
    user_subscriptions?: {
      status: string;
      subscription_plans: {
        tier: string;
        name: string;
      };
    }[];
    ad_images?: GalleryMedia[];
  };
  onView: (adId: string) => void;
  onCTAClick: (adId: string, ctaUrl: string) => void;
  onShare: (ad: AdCardProps['ad']) => void;
  onToggleLove: (ad: AdCardProps['ad']) => void;
  onToggleBookmark: (ad: AdCardProps['ad']) => void;
  isLoved?: boolean;
  isBookmarked?: boolean;
  className?: string;
}

export const AdCard = ({
  ad,
  onView,
  onCTAClick,
  onShare,
  onToggleLove,
  onToggleBookmark,
  isLoved = false,
  isBookmarked = false,
  className,
}: AdCardProps) => {
  const analytics = useAdAnalytics();
  const localMetrics = analytics.getMetrics(ad.id);
  const isFeatured = isFeatureActive(ad.featured_until ?? null);
  const featureDaysRemaining = remainingFeatureDays(ad.featured_until ?? null);
  const featureEndsAt = ad.featured_until ? new Date(ad.featured_until) : null;
  const isImageMedia = (item: GalleryMedia) => item.type === 'image' || item.bucket === 'ad-images';
  const combinedClassName = `overflow-hidden border border-border/80 bg-card transition-all duration-200 cursor-pointer group hover:shadow-sm hover:border-border ${className ?? ''}`;
  const mediaItems = ad.ad_images ?? [];
  const primaryMedia =
    mediaItems.find((item) => item.is_primary) ??
    mediaItems.find((item) => isImageMedia(item)) ??
    mediaItems[0] ??
    null;
  const fallbackSrc = ad.image_url ?? ad.video_url ?? '';
  const primarySrc = primaryMedia?.url ?? primaryMedia?.image_url ?? fallbackSrc;

  const isVideoUrl = (url: string) => {
    if (!url) return false;
    try {
      const parsed = new URL(url);
      return /\.(mp4|webm)$/iu.test(parsed.pathname);
    } catch {
      return /\.(mp4|webm)(?:$|\?)/iu.test(url);
    }
  };

  const primaryIsVideo = primaryMedia
    ? primaryMedia.type === 'video' || primaryMedia.bucket === 'ad-videos'
    : Boolean(fallbackSrc && (fallbackSrc === ad.video_url || isVideoUrl(fallbackSrc)));

  const extraMediaCount =
    primaryMedia && mediaItems.length > 0 ? Math.max(mediaItems.length - 1, 0) : mediaItems.length;
  const showMedia = Boolean(primarySrc);

  const handleCardClick = () => {
    analytics.incrementViews(ad.id);
    onView(ad.id);
  };

  const handleCTAClick = (event: MouseEvent) => {
    event.stopPropagation();
    if (ad.cta_url) {
      analytics.incrementClicks(ad.id);
      onCTAClick(ad.id, ad.cta_url);
    }
  };

  const handleShareClick = (event: MouseEvent) => {
    event.stopPropagation();
    onShare(ad);
  };

  const handleLoveClick = (event: MouseEvent) => {
    event.stopPropagation();
    onToggleLove(ad);
  };

  const handleBookmarkClick = (event: MouseEvent) => {
    event.stopPropagation();
    onToggleBookmark(ad);
  };

  const handleViewDetailsClick = (event: MouseEvent) => {
    event.stopPropagation();
    handleCardClick();
  };

  const displayViews = localMetrics?.views || ad.views_count;
  const displayClicks = localMetrics?.clicks || ad.clicks_count;
  const firstSubscription = ad.user_subscriptions?.[0];
  const isAdmin = Boolean(
    ad.user_subscriptions?.some((sub) => sub.subscription_plans?.tier === 'admin'),
  );
  const activePaidSubscription = ad.user_subscriptions?.find(
    (sub) =>
      sub.status === 'active' &&
      sub.subscription_plans?.tier &&
      sub.subscription_plans.tier !== 'free',
  );

  const isFreeAd = !isAdmin && !activePaidSubscription;
  const advertiserName =
    ad.advertiser_profiles?.first_name && ad.advertiser_profiles?.last_name
      ? `${ad.advertiser_profiles.first_name} ${ad.advertiser_profiles.last_name}`
      : 'Advertiser';

  const serviceTagCount = ad.services?.length ?? 0;
  const primaryService = serviceTagCount > 0 ? ad.services?.[0] : null;

  return (
    <Card className={combinedClassName} onClick={handleCardClick}>
      {showMedia && (
        <div className="aspect-video relative overflow-hidden bg-muted">
          {isFeatured && (
            <Badge className="absolute left-3 top-3 z-10 flex items-center gap-1 bg-primary text-primary-foreground shadow-md shadow-primary/30">
              <Star className="h-3 w-3" />
              Featured
            </Badge>
          )}
          {isFeatured && featureEndsAt && (
            <span className="absolute right-3 top-3 z-10 rounded bg-black/65 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
              {featureDaysRemaining > 0
                ? `${featureDaysRemaining} day${featureDaysRemaining === 1 ? '' : 's'} left`
                : `Ends ${featureEndsAt.toLocaleDateString()}`}
            </span>
          )}

          {primaryIsVideo ? (
            <div className="h-full w-full" onClick={(event) => event.stopPropagation()}>
              <CustomVideoPlayer
                src={primarySrc}
                poster={primaryMedia?.image_url ?? ad.image_url ?? null}
                className="h-full w-full transition-transform duration-200 group-hover:scale-[1.01]"
              />
            </div>
          ) : (
            <Image
              unoptimized
              width={1200}
              height={800}
              src={primarySrc}
              alt={ad.title}
              className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform duration-200"
            />
          )}

          {isFreeAd && <FreeTierWatermark variant={primaryIsVideo ? 'compact' : 'default'} />}

          {extraMediaCount > 0 && (
            <span className="absolute right-3 bottom-3 z-10 rounded bg-black/65 px-2 py-0.5 text-xs font-medium text-white">
              +{extraMediaCount}
            </span>
          )}
        </div>
      )}

      <CardContent className="p-4 space-y-4">
        <div className="space-y-2">
          <h3 className="font-semibold text-base leading-tight line-clamp-2 group-hover:text-foreground/90 transition-colors">
            {ad.title}
          </h3>
          <p className="text-muted-foreground text-sm line-clamp-2">{ad.description}</p>
          {ad.audience_label && (
            <p className="text-xs font-medium text-muted-foreground">{ad.audience_label}</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary" className="font-normal">
              {ad.ad_categories?.name}
            </Badge>
            <span>{new Date(ad.created_at).toLocaleDateString()}</span>
            <span className="truncate max-w-[120px]">{advertiserName}</span>
            <SubscriptionBadge
              isActive={firstSubscription?.status === 'active' || isAdmin}
              planTier={isAdmin ? 'admin' : firstSubscription?.subscription_plans?.tier}
              planName={firstSubscription?.subscription_plans?.name}
            />
          </div>

          {primaryService && (
            <div className="flex items-center gap-2 text-xs">
              <Badge variant="outline" className="font-normal">
                {primaryService}
              </Badge>
              {serviceTagCount > 1 && (
                <Badge variant="outline" className="font-normal text-muted-foreground">
                  +{serviceTagCount - 1} tags
                </Badge>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" />
              {displayViews}
            </div>
            <div className="flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5" />
              {displayClicks}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleViewDetailsClick}>
              View details
            </Button>

            <div onClick={(event) => event.stopPropagation()}>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    aria-label={`More actions for ${ad.title}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={handleShareClick}>
                    <Share2 className="mr-2 h-4 w-4" />
                    Share
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={handleLoveClick}
                    className={isLoved ? 'text-destructive focus:text-destructive' : ''}
                  >
                    <Heart className={`mr-2 h-4 w-4 ${isLoved ? 'fill-current' : ''}`} />
                    {isLoved ? 'Unlove' : 'Love'}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={handleBookmarkClick}
                    className={isBookmarked ? 'text-primary focus:text-primary' : ''}
                  >
                    <Bookmark className={`mr-2 h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
                    {isBookmarked ? 'Remove bookmark' : 'Bookmark'}
                  </DropdownMenuItem>
                  {ad.cta_text && ad.cta_url && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={handleCTAClick}>
                        <ExternalLink className="mr-2 h-4 w-4" />
                        {ad.cta_text}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
