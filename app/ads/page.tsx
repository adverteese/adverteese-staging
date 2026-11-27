'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useState, useEffect, useCallback } from 'react';
import { useDebouncedCallback } from '@/hooks/useDebounced';
import { useNavigate } from '@/lib/navigation';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { AdCard } from '@/components/ads/AdCard';
import { Search, Filter, TrendingUp, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { isFeatureActive } from '@/utils/featuredAds';
import {
  type GalleryMedia,
  normalizeGalleryMedia,
} from '@/components/ads/ImageGallery';
import type { AppAdsPageAd as Ad, AppAdsPageCategory as Category, AppAdsPageRecentAd as RecentAd, AppAdsPageFilterableQuery as FilterableQuery, AppAdsPageSortableQuery as SortableQuery } from '@/types/pages/ads';


const LOVED_STORAGE_KEY = 'adverteese-loved-ads';
const BOOKMARK_STORAGE_KEY = 'adverteese-bookmarked-ads';

const Ads = () => {
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  // Which ad platform the ad also runs on.
  const [selectedPlatform, setSelectedPlatform] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const sanitizeSearch = useCallback((term: string) => term.replace(/[^\w\s]/g, '').trim(), []);
  const debouncedSetSearchTerm = useDebouncedCallback((value: unknown) => {
    const nextValue = typeof value === 'string' ? value : '';
    setSearchTerm(sanitizeSearch(nextValue));
    setCurrentPage(1);
  }, 500);
  const [ads, setAds] = useState<Ad[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [recentAds, setRecentAds] = useState<RecentAd[]>([]);
  const [popularCategories, setPopularCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalAds, setTotalAds] = useState(0);
  const [lovedAds, setLovedAds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = window.localStorage.getItem(LOVED_STORAGE_KEY);
      return stored ? (JSON.parse(stored) as string[]) : [];
    } catch (error) {
      console.error('Failed to load loved ads from storage:', error);
      return [];
    }
  });
  const [bookmarkedAds, setBookmarkedAds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = window.localStorage.getItem(BOOKMARK_STORAGE_KEY);
      return stored ? (JSON.parse(stored) as string[]) : [];
    } catch (error) {
      console.error('Failed to load bookmarked ads from storage:', error);
      return [];
    }
  });
  const pageSize = 9;
  const navigate = useNavigate();

  const fetchAds = useCallback(async () => {
    setLoading(true);
    const sanitizedTerm = sanitizeSearch(searchTerm);
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const nowIso = new Date().toISOString();
    const selectColumns = `
      *,
      advertiser_profiles:user_id (first_name, last_name, avatar_url),
      ad_categories:category_id (name, slug),
      ad_images (
        id,
        image_url,
        display_order,
        is_primary,
        media_type,
        bucket,
        mime_type,
        file_size
      )
    `;
    const applyFilters = (query: any) => {
      let next = query;
      next = next.eq('status', 'approved');
      if (selectedCategory && selectedCategory !== 'all') {
        next = next.eq('category_id', selectedCategory);
      }
      if (selectedPlatform && selectedPlatform !== 'all') {
        next = next.contains('publishing_platforms', [selectedPlatform]);
      }
      if (sanitizedTerm) {
        next = next.or(`title.ilike.%${sanitizedTerm}%,description.ilike.%${sanitizedTerm}%`);
      }
      return next;
    };
    const applySorting = (query: any) => {
      let next = query;
      switch (sortBy) {
        case 'newest':
          next = next.order('created_at', { ascending: false });
          break;
        case 'oldest':
          next = next.order('created_at', { ascending: true });
          break;
        case 'most_viewed':
          next = next.order('views_count', { ascending: false });
          break;
        case 'most_clicked':
          next = next.order('clicks_count', { ascending: false });
          break;
        default:
          next = next.order('created_at', { ascending: false });
      }
      return next;
    };
    const normalizeAds = (
      data: Array<Ad & { ad_images?: Partial<GalleryMedia>[] }> | null,
    ): Ad[] => {
      if (!data) return [];
      return data.map((ad) => {
        const normalizedMedia = normalizeGalleryMedia(ad.ad_images ?? []);
        const primaryVideo =
          normalizedMedia.find((item) => item.type === 'video' && item.is_primary) ??
          normalizedMedia.find((item) => item.type === 'video');
        const primaryImage =
          normalizedMedia.find((item) => item.type === 'image' && item.is_primary) ??
          normalizedMedia.find((item) => item.type === 'image');

        return {
          ...ad,
          ad_images: normalizedMedia,
          video_url: ad.video_url ?? primaryVideo?.url ?? null,
          image_url: ad.image_url ?? primaryImage?.url ?? primaryVideo?.url ?? null,
        };
      });
    };

    try {
      const featuredLimit = Math.max(endIndex, pageSize);
      const { data: featuredData, error: featuredError, count: featuredCount } = await applyFilters(
        supabase
          .from('ads')
          .select(selectColumns, { count: 'exact' }),
      )
        .gt('featured_until', nowIso)
        .order('featured_until', { ascending: false })
        .limit(featuredLimit);

      if (featuredError) {
        throw featuredError;
      }

      const normalizedFeatured = normalizeAds(featuredData || []);
      const totalFeatured = featuredCount ?? normalizedFeatured.length;
      const pageFeatureCount = Math.max(
        0,
        Math.min(totalFeatured - startIndex, pageSize),
      );
      const featuredSliceStart = Math.min(startIndex, normalizedFeatured.length);
      const featuredPageSlice =
        pageFeatureCount > 0
          ? normalizedFeatured.slice(
              featuredSliceStart,
              featuredSliceStart + pageFeatureCount,
            )
          : [];
      const remainingSlots = Math.max(pageSize - pageFeatureCount, 0);
      const regularStartIndex = Math.max(0, startIndex - totalFeatured);

      let regularPageSlice: Ad[] = [];
      let regularCount = 0;

      if (remainingSlots > 0) {
        const regularTo = regularStartIndex + remainingSlots - 1;
        const {
          data: regularData,
          error: regularError,
          count: nonFeaturedCount,
        } = await applySorting(
          applyFilters(
            supabase
              .from('ads')
              .select(selectColumns, { count: 'exact' }),
          ),
        )
          .or(`featured_until.is.null,featured_until.lte.${nowIso}`)
          .range(regularStartIndex, Math.max(regularTo, regularStartIndex));

        if (regularError) {
          throw regularError;
        }

        regularCount = nonFeaturedCount ?? (regularData?.length ?? 0);
        regularPageSlice = normalizeAds(regularData || []);
      } else {
        const { count: nonFeaturedCount, error: regularCountError } = await applyFilters(
          supabase
            .from('ads')
            .select('id', { count: 'exact', head: true }),
        ).or(`featured_until.is.null,featured_until.lte.${nowIso}`);

        if (regularCountError) {
          throw regularCountError;
        }

        regularCount = nonFeaturedCount ?? 0;
      }

      const paginatedAds = [...featuredPageSlice, ...regularPageSlice];
      const totalAdsCount = totalFeatured + regularCount;

      let adsWithSubscriptions = paginatedAds;
      if (adsWithSubscriptions.length > 0) {
        try {
          const userIds = adsWithSubscriptions.map((ad) => ad.user_id);
          const { data: functionData, error: functionError } = await supabase.functions.invoke(
            'get-public-ads',
            {
              body: { userIds },
            },
          );

          if (functionError) throw functionError;

          const subscriptions = functionData?.subscriptions as {
            user_id: string;
            status: string;
            subscription_plans: { tier: string; name: string };
          }[];

          adsWithSubscriptions = adsWithSubscriptions.map((ad) => ({
            ...ad,
            user_subscriptions: subscriptions?.filter((sub) => sub.user_id === ad.user_id) || [],
          }));
        } catch (subError) {
          console.error('Error fetching subscriptions:', subError);
        }
      }

      const enhancedAds = adsWithSubscriptions.map((ad) => ({
        ...ad,
        is_featured: isFeatureActive(ad.featured_until),
      }));

      setAds(enhancedAds);
      setTotalAds(totalAdsCount);
    } catch (error) {
      console.error('Error fetching ads:', error);
      toast.error('Failed to load ads');
    } finally {
      setLoading(false);
    }
  }, [currentPage, sortBy, selectedCategory, selectedPlatform, searchTerm, sanitizeSearch]);

  const fetchCategories = async () => {
    try {
      const { data, error } = await supabase
        .from('ad_categories')
        .select('*')
        .eq('is_active', true)
        .eq('category_type', 'ad')
        .order('name');

      if (error) throw error;
      setCategories(data || []);
    } catch (error) {
      console.error('Error fetching categories:', error);
    }
  };

  const fetchRecentAds = async () => {
    try {
      const { data, error } = await supabase
        .from('ads')
        .select(
          `
          id, title, created_at, unique_slug,
          ad_categories:category_id (name)
        `,
        )
        .eq('status', 'approved')
        .order('created_at', { ascending: false })
        .limit(3);

      if (error) throw error;
      setRecentAds((data || []) as unknown as RecentAd[]);
    } catch (error) {
      console.error('Error fetching recent ads:', error);
    }
  };

  const fetchPopularCategories = async () => {
    try {
      const { data, error } = await supabase
        .from('ad_categories')
        .select(
          `
          *,
          ads!inner(id)
        `,
        )
        .eq('is_active', true)
        .eq('category_type', 'ad')
        .limit(5);

      if (error) throw error;
      setPopularCategories(data || []);
    } catch (error) {
      console.error('Error fetching popular categories:', error);
    }
  };

  useEffect(() => {
    fetchAds();
  }, [fetchAds]);


  useEffect(() => {
    fetchCategories();
    fetchRecentAds();
    fetchPopularCategories();
  }, []);

  const handleCTAClick = (adId: string, ctaUrl: string) => {
    window.open(ctaUrl, '_blank');
  };

  const handleAdView = (adId: string) => {
    navigate(`/ads/${ads.find((ad) => ad.id === adId)?.unique_slug}`);
  };

  const handleShareAd = async (ad: Ad) => {
    if (typeof window === 'undefined') {
      toast.error('Sharing is not available in this environment');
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

      toast.error('Unable to share this ad right now');
    } catch (error) {
      console.error('Error sharing ad:', error);
      toast.error('Unable to share this ad right now');
    }
  };

  const handleToggleLove = (ad: Ad) => {
    setLovedAds((prev) => {
      const isLoved = prev.includes(ad.id);
      const next = isLoved ? prev.filter((id) => id !== ad.id) : [...prev, ad.id];

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(LOVED_STORAGE_KEY, JSON.stringify(next));
        } catch (error) {
          console.error('Failed to persist loved ads:', error);
        }
      }

      if (isLoved) {
        toast.info(`Removed "${ad.title}" from loved ads`);
      } else {
        toast.success(`Loved "${ad.title}"`);
      }

      return next;
    });
  };

  const handleToggleBookmark = (ad: Ad) => {
    setBookmarkedAds((prev) => {
      const isBookmarked = prev.includes(ad.id);
      const next = isBookmarked ? prev.filter((id) => id !== ad.id) : [...prev, ad.id];

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(next));
        } catch (error) {
          console.error('Failed to persist bookmarked ads:', error);
        }
      }

      if (isBookmarked) {
        toast.info(`Removed "${ad.title}" from bookmarks`);
      } else {
        toast.success(`Saved "${ad.title}" for later`);
      }

      return next;
    });
  };

  const totalPages = Math.ceil(totalAds / pageSize);

  const resetFilters = () => {
    setSearchInput('');
    setSearchTerm('');
    setSelectedCategory('');
    setSelectedPlatform('');
    setSortBy('newest');
    setCurrentPage(1);
  };

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="bg-gradient-to-r from-primary/10 to-accent/10 py-16">
        <div className="container mx-auto px-4 text-center">
          <h1 className="text-4xl font-bold mb-4">Browse All Advertisements</h1>
          <p className="text-lg text-muted-foreground mb-8">
            Discover amazing products and services from our community
          </p>
          <div className="max-w-md mx-auto relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
            <Input
              type="text"
              placeholder="Search ads..."
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                debouncedSetSearchTerm(e.target.value);
              }}
              className="pl-10"
            />
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Sidebar */}
          <div className="lg:col-span-1">
            <div className="space-y-6 sticky top-4">
              {/* Filters Card */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Filter className="h-5 w-5" />
                    Filters
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <label className="text-sm font-medium mb-2 block">Category</label>
                    <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                      <SelectTrigger>
                        <SelectValue placeholder="All Categories" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Categories</SelectItem>
                        {categories.map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-sm font-medium mb-2 block">
                      Also runs on
                      <InfoTip term="platformFilter" />
                    </label>
                    <Select
                      value={selectedPlatform}
                      onValueChange={(value) => {
                        setSelectedPlatform(value);
                        setCurrentPage(1);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Any platform" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Any platform</SelectItem>
                        <SelectItem value="facebook_ads">Facebook</SelectItem>
                        <SelectItem value="instagram_ads">Instagram</SelectItem>
                        <SelectItem value="google_ads">Google</SelectItem>
                        <SelectItem value="youtube_ads">YouTube</SelectItem>
                        <SelectItem value="tiktok_ads">TikTok</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="text-sm font-medium mb-2 block">Sort By</label>
                    <Select value={sortBy} onValueChange={setSortBy}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="newest">Newest First</SelectItem>
                        <SelectItem value="oldest">Oldest First</SelectItem>
                        <SelectItem value="most_viewed">Most Viewed</SelectItem>
                        <SelectItem value="most_clicked">Most Clicked</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button variant="outline" onClick={resetFilters} className="w-full">
                    Reset Filters
                  </Button>
                </CardContent>
              </Card>

              {/* Popular Categories */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5" />
                    Popular Categories
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {popularCategories.map((category) => (
                      <Button
                        key={category.id}
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedCategory(category.id)}
                        className="w-full justify-start"
                      >
                        {category.name}
                      </Button>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Recent Ads */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Clock className="h-5 w-5" />
                    Recent Ads
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {recentAds.map((ad) => (
                      <div
                        key={ad.id}
                        className="cursor-pointer hover:bg-muted/50 p-2 rounded-md transition-colors"
                        onClick={() => navigate(`/ads/${ad.unique_slug}`)}
                      >
                        <h4 className="font-medium text-sm line-clamp-2">{ad.title}</h4>
                        <p className="text-xs text-muted-foreground">
                          {new Date(ad.created_at).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Main Content */}
          <div className="lg:col-span-3">
            {/* Results Header */}
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-2xl font-bold">
                  {searchTerm ? `Search Results for "${searchTerm}"` : 'All Advertisements'}
                </h2>
                <p className="text-muted-foreground">
                  Showing {ads.length} of {totalAds} ads
                </p>
              </div>
            </div>

            {/* Ads Grid */}
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Card key={i} className="animate-pulse">
                    <div className="h-48 bg-muted"></div>
                    <CardContent className="p-4">
                      <div className="h-4 bg-muted rounded mb-2"></div>
                      <div className="h-3 bg-muted rounded mb-4"></div>
                      <div className="flex justify-between">
                        <div className="h-3 bg-muted rounded w-16"></div>
                        <div className="h-3 bg-muted rounded w-20"></div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : ads.length === 0 ? (
              <div className="text-center py-12">
                <h3 className="text-lg font-semibold mb-2">No ads found</h3>
                <p className="text-muted-foreground">Try adjusting your search or filters</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 mb-8">
                  {ads.map((ad) => (
                    <AdCard
                      key={ad.id}
                      ad={{ ...ad, image_url: ad.image_url ?? undefined }}
                      onView={handleAdView}
                      onCTAClick={handleCTAClick}
                      onShare={handleShareAd}
                      onToggleLove={handleToggleLove}
                      onToggleBookmark={handleToggleBookmark}
                      isLoved={lovedAds.includes(ad.id)}
                      isBookmarked={bookmarkedAds.includes(ad.id)}
                    />
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex justify-center gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                    >
                      Previous
                    </Button>

                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      const page = i + 1;
                      return (
                        <Button
                          key={page}
                          variant={currentPage === page ? 'default' : 'outline'}
                          onClick={() => setCurrentPage(page)}
                        >
                          {page}
                        </Button>
                      );
                    })}

                    <Button
                      variant="outline"
                      onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default Ads;

