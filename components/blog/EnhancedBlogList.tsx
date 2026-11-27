// @ts-nocheck
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import BlogSidebar from '@/components/blog/BlogSidebar';
import ModernBlogCard from '@/components/blog/ModernBlogCard';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { BookOpen, Filter, Grid3X3, List } from 'lucide-react';

interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  is_published: boolean;
  is_featured: boolean;
  views_count: number;
  created_at: string;
  published_at: string;
  featured_image_url?: string;
  author_id: string;
  author?: {
    first_name: string;
    last_name: string;
    avatar_url?: string;
  };
}

const EnhancedBlogList: React.FC = () => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [filteredPosts, setFilteredPosts] = useState<BlogPost[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<string>('desc');
  const [showFeaturedOnly, setShowFeaturedOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [categories, setCategories] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const postsPerPage = 9;

  const generateExcerpt = useCallback((content: string, title: string): string => {
    if (!content) return 'Click to read more about this article.';

    // Remove HTML tags and clean up the content
    const textContent = content
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    // Check for repetitive content (common in poor quality posts)
    const words = textContent.split(' ');
    const uniqueWords = new Set(words.map((w) => w.toLowerCase()));

    // If content is too repetitive, use title as basis for excerpt
    if (words.length > 10 && uniqueWords.size < words.length * 0.3) {
      return `Learn more about ${title.toLowerCase()}. Get expert insights and practical tips.`;
    }

    // Generate normal excerpt
    const excerpt =
      textContent.length > 150
        ? textContent.substring(0, 150).replace(/\s+\S*$/, '') + '...'
        : textContent;

    return excerpt || `Discover insights about ${title.toLowerCase()}.`;
  }, []);

  const loadBlogPosts = useCallback(async () => {
    try {
      setIsLoading(true);

      // Fetch blog posts and author data separately to avoid join issues
      const { data: postsData, error: postsError } = await supabase
        .from('blog_posts')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false });

      if (postsError) throw postsError;

      // Get unique author IDs
      const authorIds = [...new Set(postsData?.map((post) => post.author_id).filter(Boolean))];

      // Fetch author data
      const { data: authorsData, error: authorsError } = await supabase
        .from('advertiser_profiles')
        .select('user_id, first_name, last_name, avatar_url')
        .in('user_id', authorIds);

      if (authorsError) console.warn('Error fetching authors:', authorsError);

      // Create author lookup map
      const authorsMap = new Map((authorsData || []).map((author) => [author.user_id, author]));

      const blogPosts = (postsData || []).map((post) => {
        const author = authorsMap.get(post.author_id);

        return {
          ...post,
          // Generate excerpt if missing or poor quality
          excerpt:
            post.excerpt && post.excerpt.trim() && post.excerpt.length > 10
              ? post.excerpt
              : generateExcerpt(post.content, post.title),
          // Add author data
          // Default to Adverteese Team when author information is unavailable
          author: author
            ? {
                first_name: author.first_name || 'Adverteese',
                last_name: author.last_name || 'Team',
                avatar_url: author.avatar_url || null,
              }
            : {
                first_name: 'Adverteese',
                last_name: 'Team',
                avatar_url: null,
              },
        };
      });

      setPosts(blogPosts);

      // Extract unique categories and tags
      const uniqueCategories = [...new Set(blogPosts.map((post) => post.category).filter(Boolean))];
      const uniqueTags = [...new Set(blogPosts.flatMap((post) => post.tags || []))];

      setCategories(uniqueCategories);
      setTags(uniqueTags);
    } catch (error) {
      console.error('Error loading blog posts:', error);
    } finally {
      setIsLoading(false);
    }
  }, [generateExcerpt]);

  const filterAndSortPosts = useCallback(() => {
    let filtered = [...posts];

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(
        (post) =>
          post.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
          post.excerpt?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          post.content.toLowerCase().includes(searchTerm.toLowerCase()),
      );
    }

    // Category filter
    if (selectedCategory) {
      filtered = filtered.filter((post) => post.category === selectedCategory);
    }

    // Tag filter
    if (selectedTag) {
      filtered = filtered.filter((post) => post.tags?.includes(selectedTag));
    }

    // Featured filter
    if (showFeaturedOnly) {
      filtered = filtered.filter((post) => post.is_featured);
    }

    // Sort
    filtered.sort((a, b) => {
      let aValue = a[sortBy as keyof BlogPost];
      let bValue = b[sortBy as keyof BlogPost];

      if (sortBy === 'views_count') {
        aValue = Number(aValue) || 0;
        bValue = Number(bValue) || 0;
      }

      if (sortOrder === 'desc') {
        return aValue > bValue ? -1 : 1;
      } else {
        return aValue < bValue ? -1 : 1;
      }
    });

    setFilteredPosts(filtered);
    setCurrentPage(1); // Reset to first page when filtering
  }, [posts, searchTerm, selectedCategory, selectedTag, sortBy, sortOrder, showFeaturedOnly]);

  useEffect(() => {
    loadBlogPosts();
  }, [loadBlogPosts]);

  useEffect(() => {
    filterAndSortPosts();
  }, [filterAndSortPosts]);

  const handleTagSelect = (tag: string) => {
    setSelectedTag(tag);
  };

  const handleCategoryChange = (category: string) => {
    setSelectedCategory(category);
  };

  // Pagination logic
  const totalPages = Math.ceil(filteredPosts.length / postsPerPage);
  const startIndex = (currentPage - 1) * postsPerPage;
  const endIndex = startIndex + postsPerPage;
  const currentPosts = filteredPosts.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const clearFilters = () => {
    setSearchTerm('');
    setSelectedCategory('');
    setSelectedTag('');
    setShowFeaturedOnly(false);
    setSortBy('created_at');
    setSortOrder('desc');
  };

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-12 max-w-7xl">
        {/* Loading skeleton with two-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          <div className="lg:col-span-3">
            {/* Header skeleton */}
            <div className="text-center mb-12">
              <div className="h-12 bg-muted rounded w-3/4 mx-auto mb-4 animate-pulse"></div>
              <div className="h-6 bg-muted rounded w-1/2 mx-auto mb-8 animate-pulse"></div>
            </div>

            {/* Posts grid skeleton */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="animate-pulse overflow-hidden">
                  <div className="aspect-[16/9] bg-muted"></div>
                  <CardContent className="p-6 space-y-4">
                    <div className="h-6 bg-muted rounded w-3/4"></div>
                    <div className="space-y-2">
                      <div className="h-4 bg-muted rounded"></div>
                      <div className="h-4 bg-muted rounded w-5/6"></div>
                    </div>
                    <div className="flex gap-2">
                      <div className="h-6 bg-muted rounded w-16"></div>
                      <div className="h-6 bg-muted rounded w-20"></div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          {/* Sidebar skeleton */}
          <div className="lg:col-span-1 space-y-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="animate-pulse">
                <CardContent className="p-6">
                  <div className="h-5 bg-muted rounded w-1/2 mb-4"></div>
                  <div className="space-y-2">
                    <div className="h-4 bg-muted rounded"></div>
                    <div className="h-4 bg-muted rounded w-3/4"></div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-12 max-w-7xl">
      {/* Header */}
      <div className="text-center mb-16">
        <h1 className="text-5xl lg:text-6xl font-bold font-poppins bg-gradient-to-r from-foreground via-foreground/80 to-foreground/60 bg-clip-text text-transparent mb-6 leading-tight">
          Blog & Insights
        </h1>
        <p className="text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed font-inter">
          Discover the latest insights, tips, and strategies for effective advertising and digital
          marketing that will transform your campaigns.
        </p>
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Main Content Area */}
        <div className="lg:col-span-3 space-y-8">
          {/* Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-muted/30 rounded-2xl p-6 backdrop-blur-sm">
            <div className="flex items-center gap-4">
              <h2 className="font-semibold font-poppins text-lg">
                {filteredPosts.length} Article
                {filteredPosts.length !== 1 ? 's' : ''}
              </h2>
              <Badge variant="secondary" className="font-inter">
                {posts.length} total
              </Badge>
            </div>

            <div className="flex items-center gap-3">
              {/* View Mode Toggle */}
              <div className="flex items-center bg-background rounded-lg p-1 border border-border/50">
                <Button
                  variant={viewMode === 'grid' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('grid')}
                  className="h-8 w-8 p-0"
                >
                  <Grid3X3 className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === 'list' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('list')}
                  className="h-8 w-8 p-0"
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>

              {/* Quick Filter */}
              <Button
                variant={showFeaturedOnly ? 'default' : 'outline'}
                size="sm"
                onClick={() => setShowFeaturedOnly(!showFeaturedOnly)}
                className="font-inter"
              >
                <Filter className="h-4 w-4 mr-2" />
                Featured
              </Button>
            </div>
          </div>

          {/* Blog Posts Grid */}
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8'
                : 'space-y-6'
            }
          >
            {currentPosts.map((post) => (
              <ModernBlogCard key={post.id} post={post} />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex justify-center pt-8">
              <Pagination>
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      onClick={() => currentPage > 1 && handlePageChange(currentPage - 1)}
                      className={
                        currentPage <= 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'
                      }
                    />
                  </PaginationItem>

                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                    if (
                      page === 1 ||
                      page === totalPages ||
                      (page >= currentPage - 1 && page <= currentPage + 1)
                    ) {
                      return (
                        <PaginationItem key={page}>
                          <PaginationLink
                            onClick={() => handlePageChange(page)}
                            isActive={currentPage === page}
                            className="cursor-pointer"
                          >
                            {page}
                          </PaginationLink>
                        </PaginationItem>
                      );
                    } else if (page === currentPage - 2 || page === currentPage + 2) {
                      return (
                        <PaginationItem key={page}>
                          <PaginationEllipsis />
                        </PaginationItem>
                      );
                    }
                    return null;
                  })}

                  <PaginationItem>
                    <PaginationNext
                      onClick={() => currentPage < totalPages && handlePageChange(currentPage + 1)}
                      className={
                        currentPage >= totalPages
                          ? 'pointer-events-none opacity-50'
                          : 'cursor-pointer'
                      }
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}

          {/* Empty State */}
          {filteredPosts.length === 0 && !isLoading && (
            <Card className="bg-gradient-to-br from-muted/30 to-muted/10 border-border/50">
              <CardContent className="p-16 text-center">
                <BookOpen className="h-16 w-16 text-muted-foreground mx-auto mb-6" />
                <h3 className="text-2xl font-semibold font-poppins mb-3">No articles found</h3>
                <p className="text-muted-foreground mb-6 font-inter text-lg max-w-md mx-auto">
                  We couldn't find any articles matching your criteria. Try adjusting your search or
                  filters.
                </p>
                <Button onClick={clearFilters} className="font-inter">
                  Clear All Filters
                </Button>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Sidebar */}
        <div className="lg:col-span-1">
          <BlogSidebar
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            selectedCategory={selectedCategory}
            onCategoryChange={handleCategoryChange}
            categories={categories}
            tags={tags}
            onTagSelect={handleTagSelect}
          />
        </div>
      </div>
    </div>
  );
};

export default EnhancedBlogList;
