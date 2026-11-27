'use client';

import Image from 'next/image';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from '@/lib/navigation';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SubscriptionBadge } from '@/components/ui/subscription-badge';
import { Separator } from '@/components/ui/separator';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { ContactForm } from '@/components/ads/ContactForm';
import {
  Eye,
  MousePointer,
  Calendar,
  User,
  ExternalLink,
  Clock,
  Globe,
  Phone,
  Mail,
  MapPin,
  Facebook,
  Instagram,
  Linkedin,
  Share2,
  Heart,
  Bookmark,
  Play,
  Maximize2,
  MoreHorizontal,
} from 'lucide-react';
import { XLogo } from '@/components/ui/X';
import { toast } from 'sonner';
import {
  normalizeBusinessHours,
  BusinessHours as RawBusinessHours,
} from '@/utils/normalizeBusinessHours';
import {
  type GalleryMedia,
  normalizeGalleryMedia,
} from '@/components/ads/ImageGallery';
import { FreeTierWatermark } from '@/components/ads/FreeTierWatermark';
import { CustomVideoPlayer } from '@/components/ads/CustomVideoPlayer';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { incrementAdMetrics, recordContactTap, recordSourceVisit } from '@/utils/adMetrics';
import { cleanSource } from '@/utils/shareLinks';
import { tagWebsiteLink } from '@/utils/linkTagging';
import type { AppAdsSlugPageBusinessHours as BusinessHours, AppAdsSlugPageAd as Ad, AppAdsSlugPageAdvertiserInfo as AdvertiserInfo, AppAdsSlugPageRelatedAd as RelatedAd } from '@/types/pages/ads';

const LOVED_STORAGE_KEY = 'adverteese-loved-ad-details';
const BOOKMARK_STORAGE_KEY = 'adverteese-bookmarked-ad-details';

const isVideoMedia = (media?: GalleryMedia | null) =>
  Boolean(media && (media.type === 'video' || media.bucket === 'ad-videos'));

const AdDetail = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [ad, setAd] = useState<Ad | null>(null);
  const [relatedAds, setRelatedAds] = useState<RelatedAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMediaIndex, setSelectedMediaIndex] = useState(0);
  const [lightboxMedia, setLightboxMedia] = useState<GalleryMedia | null>(null);
  const [advertiser, setAdvertiser] = useState<AdvertiserInfo | null>(null);
  const [isLoved, setIsLoved] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);


  const fetchRelatedAds = useCallback(async (categoryId: string | null, currentAdId: string) => {
    if (!categoryId) return;
    try {
      const { data, error } = await supabase
        .from('ads')
        .select(
          `
          id, title, image_url, video_url, unique_slug, views_count, clicks_count,
          ad_categories (name)
        `,
        )
        .eq('category_id', categoryId)
        .eq('status', 'approved')
        .neq('id', currentAdId)
        .limit(3);

      if (error) throw error;
      setRelatedAds((data || []) as unknown as RelatedAd[]);
    } catch (error) {
      console.error('Error fetching related ads:', error);
    }
  }, []);

  const fetchAd = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('ads')
        .select(
          `
          *,
          ad_categories (name),
          ad_images (
            id,
            image_url,
            is_primary,
            display_order,
            media_type,
            bucket,
            mime_type,
            file_size
          )
        `,
        )
        .eq('unique_slug', slug!)
        .eq('status', 'approved')
        .single();

      if (error) throw error;
      if (!data) throw new Error('Ad not found');

      const normalizedMedia = normalizeGalleryMedia((data as Ad).ad_images ?? []);
      const primaryVideo =
        normalizedMedia.find((item) => item.type === 'video' && item.is_primary) ??
        normalizedMedia.find((item) => item.type === 'video');
      const primaryImage =
        normalizedMedia.find((item) => item.type === 'image' && item.is_primary) ??
        normalizedMedia.find((item) => item.type === 'image');

      const sanitizedAd: Ad = {
        ...(data as Ad),
        ad_images: normalizedMedia,
        video_url: (data as Ad).video_url ?? primaryVideo?.url ?? null,
        image_url:
          (data as Ad).image_url ?? primaryImage?.url ?? primaryVideo?.url ?? (data as Ad).image_url ?? null,
      };

      setAd(sanitizedAd);

      try {
        const { data: advertiserData, error: advertiserError } =
          await supabase.functions.invoke<AdvertiserInfo>('get-advertiser-info', {
            body: { user_id: data.user_id },
          });

        if (advertiserError) throw advertiserError;
        setAdvertiser(advertiserData);
      } catch (advertiserError) {
        console.error('Error fetching advertiser info:', advertiserError);
      }

      const newViewCount = (sanitizedAd.views_count || 0) + 1;
      setAd((prev) => (prev ? { ...prev, views_count: newViewCount } : prev));
      void incrementAdMetrics(sanitizedAd.id, { views: 1 });
      try {
        const from = cleanSource(new URLSearchParams(window.location.search).get('from'));
        if (from) void recordSourceVisit(sanitizedAd.id, from);
      } catch {
        // A missing label must never affect the page.
      }

      fetchRelatedAds(sanitizedAd.category_id ?? null, sanitizedAd.id);
    } catch (error) {
      console.error('Error fetching ad:', error);
      toast.error('Ad not found');
      navigate('/ads');
    } finally {
      setLoading(false);
    }
  }, [slug, navigate, fetchRelatedAds]);

  useEffect(() => {
    if (slug) {
      fetchAd();
    }
  }, [slug, fetchAd]);

  useEffect(() => {
    if (!ad?.id || typeof window === 'undefined') return;
    try {
      const lovedRaw = window.localStorage.getItem(LOVED_STORAGE_KEY);
      const bookmarkedRaw = window.localStorage.getItem(BOOKMARK_STORAGE_KEY);
      const lovedIds = lovedRaw ? (JSON.parse(lovedRaw) as string[]) : [];
      const bookmarkedIds = bookmarkedRaw ? (JSON.parse(bookmarkedRaw) as string[]) : [];
      setIsLoved(lovedIds.includes(ad.id));
      setIsBookmarked(bookmarkedIds.includes(ad.id));
    } catch (error) {
      console.error('Failed to load ad interaction state', error);
      setIsLoved(false);
      setIsBookmarked(false);
    }
  }, [ad?.id]);

  const handleCTAClick = async () => {
    if (ad?.cta_url && ad.id) {
      // Increment click count and update local state immediately
      const newClickCount = (ad.clicks_count || 0) + 1;
      setAd((prev) => (prev ? { ...prev, clicks_count: newClickCount } : null));

      await incrementAdMetrics(ad.id, { clicks: 1 });
      window.open(
        tagWebsiteLink(ad.cta_url, { medium: 'ads_page', campaign: ad.unique_slug ?? ad.title }) ?? ad.cta_url,
        '_blank',
      );
    }
  };

  const handleShare = async () => {
    if (typeof window === 'undefined' || !ad) {
      toast.error('Sharing is not available right now');
      return;
    }

    const shareUrl = `${window.location.origin}/ads/${ad.unique_slug}`;
    const shareData = {
      title: ad.title,
      text: ad.description,
      url: shareUrl,
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share(shareData);
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        toast.success('Link copied to clipboard!');
        return;
      }

      if (typeof document !== 'undefined') {
        const textarea = document.createElement('textarea');
        textarea.value = shareUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'absolute';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        toast.success('Link copied to clipboard!');
        return;
      }
    } catch (error) {
      console.error('Error sharing:', error);
    }

    toast.error('Unable to share this ad right now');
  };

  const handleToggleLove = () => {
    if (!ad?.id || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(LOVED_STORAGE_KEY);
      const current = raw ? (JSON.parse(raw) as string[]) : [];
      const exists = current.includes(ad.id);
      const next = exists ? current.filter((id) => id !== ad.id) : [...current, ad.id];
      window.localStorage.setItem(LOVED_STORAGE_KEY, JSON.stringify(next));
      setIsLoved(!exists);
      if (exists) {
        toast.info('Removed from loved ads');
      } else {
        toast.success('Loved this ad');
      }
    } catch (error) {
      console.error('Failed to persist love state', error);
      toast.error('Unable to update loved ads right now');
    }
  };

  const handleToggleBookmark = () => {
    if (!ad?.id || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(BOOKMARK_STORAGE_KEY);
      const current = raw ? (JSON.parse(raw) as string[]) : [];
      const exists = current.includes(ad.id);
      const next = exists ? current.filter((id) => id !== ad.id) : [...current, ad.id];
      window.localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(next));
      setIsBookmarked(!exists);
      if (exists) {
        toast.info('Removed bookmark');
      } else {
        toast.success('Saved to bookmarks');
      }
    } catch (error) {
      console.error('Failed to persist bookmark state', error);
      toast.error('Unable to update bookmarks right now');
    }
  };

  const formatBusinessHours = (hours: BusinessHours) => {
    if (!hours) return null;

    const normalized = normalizeBusinessHours(hours as RawBusinessHours);
    const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

    return days
      .map((day, index) => {
        const dayHours = normalized[day as keyof typeof normalized];
        if (!dayHours) return null;

        return (
          <div key={day} className="flex justify-between text-sm">
            <span className="font-medium">{dayNames[index]}</span>
            <span className="text-muted-foreground">
              {dayHours.closed ? 'Closed' : `${dayHours.open} - ${dayHours.close}`}
            </span>
          </div>
        );
      })
      .filter(Boolean);
  };

  const displayMedia = useMemo(() => {
    if (ad?.ad_images && ad.ad_images.length > 0) {
      return ad.ad_images;
    }
    const fallback: Partial<GalleryMedia>[] = [];
    if (ad?.image_url) {
      fallback.push({
        id: 'fallback-image',
        url: ad.image_url,
        image_url: ad.image_url,
        is_primary: fallback.length === 0,
        display_order: fallback.length,
        type: 'image',
        bucket: 'ad-images',
      });
    }
    if (ad?.video_url) {
      fallback.push({
        id: 'fallback-video',
        url: ad.video_url,
        image_url: ad.video_url,
        is_primary: fallback.length === 0,
        display_order: fallback.length,
        type: 'video',
        bucket: 'ad-videos',
        media_type: 'video',
      });
    }
    if (fallback.length === 0) {
      return [];
    }
    return normalizeGalleryMedia(fallback);
  }, [ad?.ad_images, ad?.image_url, ad?.video_url]);
  const selectedMedia = displayMedia[selectedMediaIndex] ?? displayMedia[0] ?? null;
  const isSelectedMediaVideo = isVideoMedia(selectedMedia);
  const servicesPreview = ad?.services?.slice(0, 3) ?? [];
  const remainingServicesCount = Math.max((ad?.services?.length ?? 0) - servicesPreview.length, 0);
  const detailMeta = {
    category: ad?.ad_categories?.name ?? null,
    postedDate: ad ? new Date(ad.created_at).toLocaleDateString() : null,
    views: ad?.views_count ?? 0,
    clicks: ad?.clicks_count ?? 0,
  };
  const mapAddress = ad?.social_links?.address?.trim() ?? '';
  const hasMapAddress = mapAddress.length > 0;
  const encodedAddress = hasMapAddress ? encodeURIComponent(mapAddress) : '';
  const googleMapsPlaceUrl = hasMapAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodedAddress}`
    : null;
  const googleEmbedUrl =
    hasMapAddress
      ? `https://maps.google.com/maps?q=${encodedAddress}&t=&z=15&ie=UTF8&iwloc=&output=embed`
      : null;
  const subscriptionTier = advertiser?.subscription?.tier ?? null;
  const subscriptionStatus = advertiser?.subscription?.status ?? null;
  const hasPaidSubscription =
    subscriptionTier === 'admin' ||
    (subscriptionStatus === 'active' &&
      subscriptionTier !== null &&
      subscriptionTier !== 'free');
  const isFreeAd = !hasPaidSubscription;
  const handleOpenLightbox = () => {
    if (selectedMedia && !isSelectedMediaVideo) {
      setLightboxMedia(selectedMedia);
    }
  };

  useEffect(() => {
    if (displayMedia.length === 0) {
      if (selectedMediaIndex !== 0) {
        setSelectedMediaIndex(0);
      }
      return;
    }

    if (selectedMediaIndex >= displayMedia.length) {
      setSelectedMediaIndex(0);
    }
  }, [displayMedia.length, selectedMediaIndex]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navigation />
        <div className="container mx-auto px-4 py-8">
          <div className="animate-pulse space-y-8">
            <div className="h-8 w-32 bg-muted rounded" />
            <div className="h-64 bg-muted rounded-lg" />
            <div className="space-y-4">
              <div className="h-8 w-3/4 bg-muted rounded" />
              <div className="h-20 bg-muted rounded" />
            </div>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  if (!ad) {
    return (
      <div className="min-h-screen bg-background">
        <Navigation />
        <div className="container mx-auto px-4 py-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">Ad Not Found</h1>
            <p className="text-muted-foreground mb-8">
              The advertisement you're looking for doesn't exist or has been removed.
            </p>
            <Button onClick={() => navigate('/ads')}>View All Ads</Button>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Breadcrumb */}
      <div className="border-b">
        <div className="container mx-auto px-4 py-4">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink href="/">Home</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink href="/ads">Ads</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{ad.title}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Main Content */}
          <div className="space-y-6 lg:col-span-8">
            {/* Media Gallery */}
            {displayMedia.length > 0 && (
              <Card>
                <CardContent className="p-0">
                  <div className="relative">
                    {selectedMedia ? (
                      isSelectedMediaVideo ? (
                        <CustomVideoPlayer
                          key={selectedMedia.url}
                          src={selectedMedia.url}
                          poster={selectedMedia.image_url ?? ad.image_url ?? null}
                          className="h-64 w-full md:h-96"
                        />
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={handleOpenLightbox}
                          className="relative block h-64 w-full overflow-hidden rounded-lg p-0 focus-visible:ring-2 focus-visible:ring-primary/60 md:h-96"
                          aria-label={`View full-size image of ${ad.title}`}
                        >
                          <Image unoptimized width={1200} height={800}
                            src={selectedMedia.url}
                            alt={ad.title}
                            className="h-full w-full object-cover"
                          />
                          <span className="sr-only">View full-size image</span>
                        </Button>
                      )
                    ) : (
                      <div className="h-64 w-full rounded-lg bg-muted md:h-96" />
                    )}
                    {isFreeAd && selectedMedia && (
                      <FreeTierWatermark variant={isSelectedMediaVideo ? 'compact' : 'default'} />
                    )}
                    {isSelectedMediaVideo && (
                      <Badge className="absolute left-4 top-4 z-10 bg-black/70 text-white flex items-center gap-2 px-3 py-1">
                        <Play className="w-4 h-4" />
                        Video
                      </Badge>
                    )}
                    {!isSelectedMediaVideo && selectedMedia && (
                      <div className="pointer-events-none absolute bottom-4 right-4 z-20 hidden items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-xs text-white sm:flex">
                        <Maximize2 className="h-3.5 w-3.5" />
                        View full size
                      </div>
                    )}
                    {displayMedia.length > 1 && (
                      <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 flex gap-2 bg-black/50 rounded-lg p-2">
                        {displayMedia.map((_, index) => (
                          <Button
                            key={`media-dot-${index}`}
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setSelectedMediaIndex(index)}
                            className={`h-3 w-3 rounded-full p-0 ${
                              index === selectedMediaIndex ? 'bg-white' : 'bg-white/50'
                            }`}
                            aria-label={`Show media ${index + 1}`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  {displayMedia.length > 1 && (
                    <div className="grid grid-cols-4 gap-2 p-4">
                      {displayMedia.map((media, index) => {
                        const mediaIsVideo = isVideoMedia(media);
                        return (
                          <Button
                            key={media.id ?? `${media.url}-${index}`}
                            type="button"
                            variant="ghost"
                            onClick={() => setSelectedMediaIndex(index)}
                            className={`aspect-square h-auto overflow-hidden rounded-lg border-2 p-0 transition-colors ${
                              index === selectedMediaIndex ? 'border-primary' : 'border-transparent'
                            }`}
                            aria-label={`Select media ${index + 1}`}
                          >
                            {mediaIsVideo ? (
                              <div className="relative h-full w-full">
                                <video
                                  src={media.url}
                                  playsInline
                                  preload="metadata"
                                  crossOrigin="anonymous"
                                  className="h-full w-full object-cover"
                                />
                                {isFreeAd && <FreeTierWatermark variant="compact" />}
                                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                                  <Play className="h-6 w-6 text-white" />
                                </div>
                              </div>
                            ) : (
                              <div className="relative h-full w-full">
                                <Image unoptimized width={1200} height={800}
                                  src={media.url}
                                  alt={`${ad.title} ${index + 1}`}
                                  className="h-full w-full object-cover"
                                />
                                {isFreeAd && <FreeTierWatermark variant="compact" />}
                              </div>
                            )}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Ad Content */}
            <Card>
              <CardHeader>
                <div className="space-y-3">
                  <CardTitle className="text-2xl leading-tight md:text-3xl">{ad.title}</CardTitle>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    {detailMeta.category && <Badge variant="secondary">{detailMeta.category}</Badge>}
                    {detailMeta.postedDate && (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-4 w-4" />
                        {detailMeta.postedDate}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      <Eye className="h-4 w-4" />
                      {detailMeta.views}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MousePointer className="h-4 w-4" />
                      {detailMeta.clicks}
                    </span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                <div>
                  <h3 className="mb-3 text-base font-semibold">Description</h3>
                  <p className="whitespace-pre-wrap text-base leading-7 text-foreground/90">{ad.description}</p>
                </div>

                {servicesPreview.length > 0 && (
                  <div>
                    <h3 className="mb-3 text-base font-semibold">Services/Products</h3>
                    <div className="flex flex-wrap gap-2">
                      {servicesPreview.map((service, index) => (
                        <Badge key={`${service}-${index}`} variant="outline" className="font-normal">
                          {service}
                        </Badge>
                      ))}
                      {remainingServicesCount > 0 && (
                        <Badge variant="outline" className="font-normal text-muted-foreground">
                          +{remainingServicesCount} more
                        </Badge>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex gap-3 pt-4">
                  {ad.cta_text && ad.cta_url && (
                    <Button onClick={handleCTAClick} variant="outline">
                      {ad.cta_text}
                      <ExternalLink className="w-4 h-4 ml-2" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/80 shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <MapPin className="h-5 w-5" />
                    Location
                  </CardTitle>
                  {googleMapsPlaceUrl && (
                    <Button variant="outline" size="sm" asChild>
                      <a href={googleMapsPlaceUrl} target="_blank" rel="noopener noreferrer">
                        Open in Google Maps
                        <ExternalLink className="ml-2 h-4 w-4" />
                      </a>
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {googleEmbedUrl ? (
                  <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/30">
                    <iframe
                      title={`Map for ${ad.title}`}
                      src={googleEmbedUrl}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      allowFullScreen
                      className="aspect-video h-full w-full border-0"
                    />
                  </div>
                ) : (
                  <div className="rounded-lg border border-border/70 bg-muted/20 p-4">
                    <p className="text-sm text-muted-foreground">
                      No address was provided for this ad, so a map preview is unavailable.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Sidebar */}
          <div className="space-y-6 lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
            {/* Advertiser Info */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <User className="h-5 w-5" />
                    Advertiser
                  </CardTitle>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" aria-label="More actions">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={handleShare}>
                        <Share2 className="mr-2 h-4 w-4" />
                        Share
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleToggleLove}>
                        <Heart className={`mr-2 h-4 w-4 ${isLoved ? 'fill-current' : ''}`} />
                        {isLoved ? 'Unlove' : 'Love'}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleToggleBookmark}>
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
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <Avatar>
                      <AvatarImage src={advertiser?.profile?.avatar_url ?? undefined} />
                      <AvatarFallback>
                        {(advertiser?.profile?.first_name?.[0] || '') +
                          (advertiser?.profile?.last_name?.[0] || '') || 'AT'}
                      </AvatarFallback>
                    </Avatar>
                    <p className="font-medium">
                      {advertiser?.profile?.first_name && advertiser?.profile?.last_name
                        ? `${advertiser.profile.first_name} ${advertiser.profile.last_name}`
                        : advertiser?.subscription?.tier === 'admin'
                          ? 'Admin'
                          : 'Advertiser'}
                    </p>
                  </div>
                  <SubscriptionBadge
                    isActive={
                      advertiser?.subscription?.status === 'active' ||
                      advertiser?.subscription?.tier === 'admin'
                    }
                    planTier={advertiser?.subscription?.tier}
                    planName={
                      advertiser?.subscription?.tier === 'admin'
                        ? 'Admin Access'
                        : advertiser?.subscription?.name
                    }
                  />
                  <ContactForm
                    adId={ad.id}
                    adTitle={ad.title}
                    recipientId={ad.user_id}
                    triggerElement={
                      <Button className="w-full">
                        Contact advertiser
                      </Button>
                    }
                  />
                </div>
              </CardContent>
            </Card>

            {/* Contact Information */}
            {(ad.social_links || ad.business_hours) && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {ad.social_links?.website && (
                    <a
                      href={
                        tagWebsiteLink(ad.social_links?.website, {
                          medium: 'ads_page',
                          campaign: ad.unique_slug ?? ad.title,
                        }) ?? ad.social_links?.website
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-sm hover:text-primary transition-colors"
                    >
                      <Globe className="w-4 h-4" />
                      Website
                    </a>
                  )}
                  {ad.social_links?.phone && (
                    <a
                      href={`tel:${ad.social_links?.phone}`}
                      onClick={() => void recordContactTap(ad.id, 'call')}
                      className="flex items-center gap-2 text-sm hover:text-primary transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                      {ad.social_links?.phone}
                    </a>
                  )}
                  {ad.social_links?.email && (
                    <a
                      href={`mailto:${ad.social_links?.email}`}
                      onClick={() => void recordContactTap(ad.id, 'email')}
                      className="flex items-center gap-2 text-sm hover:text-primary transition-colors"
                    >
                      <Mail className="w-4 h-4" />
                      {ad.social_links?.email}
                    </a>
                  )}
                  {ad.social_links?.address && (
                    <div className="flex items-start gap-2 text-sm">
                      <MapPin className="w-4 h-4 mt-0.5" />
                      <span>{ad.social_links?.address}</span>
                    </div>
                  )}

                  {/* Social Media Links */}
                  {(ad.social_links?.facebook ||
                    ad.social_links?.twitter ||
                    ad.social_links?.instagram ||
                    ad.social_links?.linkedin) && (
                    <div className="pt-3">
                      <Separator className="mb-3" />
                      <div className="flex gap-3">
                        {ad.social_links?.facebook && (
                          <a
                            href={ad.social_links?.facebook}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Facebook className="w-5 h-5 text-muted-foreground hover:text-primary transition-colors" />
                          </a>
                        )}
                        {ad.social_links?.twitter && (
                          <a
                            href={ad.social_links?.twitter}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Follow us on X (formerly Twitter)"
                          >
                            <XLogo className="w-5 h-5 text-muted-foreground hover:text-primary transition-colors" />
                          </a>
                        )}
                        {ad.social_links?.instagram && (
                          <a
                            href={ad.social_links?.instagram}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Instagram className="w-5 h-5 text-muted-foreground hover:text-primary transition-colors" />
                          </a>
                        )}
                        {ad.social_links?.linkedin && (
                          <a
                            href={ad.social_links?.linkedin}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Linkedin className="w-5 h-5 text-muted-foreground hover:text-primary transition-colors" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {ad.business_hours && (
                    <>
                      <Separator className="my-3" />
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Clock className="h-4 w-4" />
                          Business Hours
                        </div>
                        <div className="space-y-1.5">{formatBusinessHours(ad.business_hours!)}</div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            )}

          </div>
        </div>

        <Card className="mt-10">
          <CardContent className="flex flex-col items-start gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold">Made with Adverteese</p>
              <p className="text-sm text-muted-foreground">
                Small businesses use Adverteese to create and run ads like this in minutes.
              </p>
            </div>
            <Button
              onClick={() => {
                try {
                  window.location.href = `/signup?from=ad-page&ad=${encodeURIComponent(
                    String(ad?.unique_slug ?? ''),
                  )}`;
                } catch {
                  navigate('/signup');
                }
              }}
            >
              Create your own ad
            </Button>
          </CardContent>
        </Card>

        {relatedAds.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 text-lg font-semibold">Related Ads</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {relatedAds.map((relatedAd) => (
                <Card
                  key={relatedAd.id}
                  className="cursor-pointer border-border/80 shadow-sm transition-colors hover:bg-muted/30"
                  onClick={() => navigate(`/ads/${relatedAd.unique_slug}`)}
                >
                  <CardContent className="p-4">
                    <div className="flex gap-3">
                      {(relatedAd.image_url || relatedAd.video_url) && (
                        relatedAd.image_url ? (
                          <Image unoptimized width={1200} height={800}
                            src={relatedAd.image_url}
                            alt={relatedAd.title}
                            className="h-16 w-16 rounded-md object-cover"
                          />
                        ) : (
                          <div className="relative h-16 w-16 overflow-hidden rounded-md bg-black/80">
                            <video
                              src={relatedAd.video_url ?? undefined}
                              playsInline
                              preload="metadata"
                              crossOrigin="anonymous"
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                              <Play className="h-4 w-4 text-white" />
                            </div>
                          </div>
                        )
                      )}
                      <div className="min-w-0 flex-1">
                        <h4 className="line-clamp-2 text-sm font-medium">{relatedAd.title}</h4>
                        <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="h-3 w-3" />
                            {relatedAd.views_count}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MousePointer className="h-3 w-3" />
                            {relatedAd.clicks_count}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}
      </div>

      <Footer />
      <Dialog
        open={Boolean(lightboxMedia)}
        onOpenChange={(open) => {
          if (!open) {
            setLightboxMedia(null);
          }
        }}
      >
        {lightboxMedia && (
          <DialogContent className="max-w-5xl w-full border-none bg-background p-4 sm:p-6">
            <div className="flex max-h-[80vh] items-center justify-center overflow-hidden rounded-md bg-black/95 p-2">
              <Image unoptimized width={1200} height={800}
                src={lightboxMedia.url}
                alt={`${ad.title} full-size preview`}
                className="max-h-[75vh] w-full object-contain"
              />
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
};

export default AdDetail;




