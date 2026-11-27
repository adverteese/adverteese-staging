import Image from 'next/image';
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from '@/lib/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import TextToSpeech from '@/components/blog/TextToSpeech';
import AuthorBioCard from '@/components/blog/AuthorBioCard';
import BlogSidebar from '@/components/blog/BlogSidebar';
import { sanitizeHtml } from '@/utils/htmlSanitizer';
import logger from '@/lib/logger';
import {
  Calendar,
  Clock,
  Eye,
  Tag,
  BookOpen,
  ArrowLeft,
  Heart,
  Facebook,
  Linkedin,
  Copy,
  ChevronUp,
  Star,
  TrendingUp,
} from 'lucide-react';
import { XLogo } from '@/components/ui/X';

interface BlogPost {
  id: string;
  title: string;
  slug: string;
  content: string;
  excerpt: string;
  category: string;
  tags: string[];
  featured_image_url?: string;
  views_count: number;
  created_at: string;
  published_at: string;
  is_featured: boolean;
  author: {
    first_name: string;
    last_name: string;
    avatar_url?: string;
    bio?: string;
    posts_count?: number;
  };
}

interface RelatedPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  featured_image_url?: string;
  published_at: string;
  views_count: number;
}

const EnhancedBlogDetail: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [relatedPosts, setRelatedPosts] = useState<RelatedPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [readingProgress, setReadingProgress] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [showTableOfContents, setShowTableOfContents] = useState(false);
  const [tocItems, setTocItems] = useState<{ id: string; text: string; level: number }[]>([]);
  const [sanitizedContent, setSanitizedContent] = useState('');

  const loadRelatedPosts = useCallback(async (category: string, currentPostId: string) => {
    try {
      const { data, error } = await supabase
        .from('blog_posts')
        .select('id, title, slug, excerpt, featured_image_url, published_at, views_count')
        .eq('category', category)
        .eq('is_published', true)
        .neq('id', currentPostId)
        .limit(3);

      if (error) throw error;
      setRelatedPosts(data || []);
    } catch (error) {
      logger.error('Error loading related posts', error);
    }
  }, []);

  const loadBlogPost = useCallback(async () => {
    try {
      setIsLoading(true);

      logger.debug('Loading blog post', { slug });

      // Fetch blog post
      const { data: postData, error: postError } = await supabase
        .from('blog_posts')
        .select('*')
        .eq('slug', slug)
        .eq('is_published', true)
        .maybeSingle();

      if (postError) {
        logger.error('Database error', postError);
        throw postError;
      }

      logger.debug('Blog post query executed');

      if (!postData) {
        logger.warn('No blog post found for slug', slug);
        navigate('/blog');
        return;
      }

      // Fetch author data and statistics
      let authorData = null;
      let authorPostsCount = 0;
      if (postData.author_id) {
        const { data: authorResult, error: authorError } = await supabase
          .from('advertiser_profiles')
          .select('first_name, last_name, avatar_url')
          .eq('user_id', postData.author_id)
          .maybeSingle();

        if (authorError) {
          logger.warn('Error fetching author', authorError);
        } else {
          authorData = authorResult;
          const { count } = await supabase
            .from('blog_posts')
            .select('id', { count: 'exact', head: true })
            .eq('author_id', postData.author_id)
            .eq('is_published', true);
          authorPostsCount = count || 0;
        }
      }

      const transformedPost: BlogPost = {
        ...postData,
        author: authorData
          ? {
              first_name: authorData.first_name || 'Adverteese',
              last_name: authorData.last_name || 'Team',
              avatar_url: authorData.avatar_url || '/assets/logo.png',
              posts_count: authorPostsCount,
            }
          : {
              first_name: 'Adverteese',
              last_name: 'Team',
              avatar_url: '/assets/logo.png',
            },
      };

      setPost(transformedPost);
      setLikesCount(Math.floor(Math.random() * 50) + 10); // Mock likes for demo

      // Load related posts
      if (postData.category) {
        loadRelatedPosts(postData.category, postData.id);
      }
    } catch (error) {
      logger.error('Error loading blog post', error);
      toast({
        title: 'Error',
        description: 'Failed to load blog post',
        variant: 'destructive',
      });
      navigate('/blog');
    } finally {
      setIsLoading(false);
    }
  }, [slug, navigate, toast, loadRelatedPosts]);

  const updateViewCount = useCallback(async () => {
    try {
      const { data: currentPost } = await supabase
        .from('blog_posts')
        .select('views_count')
        .eq('slug', slug)
        .single();

      if (currentPost) {
        const { error } = await supabase
          .from('blog_posts')
          .update({
            views_count: currentPost.views_count + 1,
          })
          .eq('slug', slug);

        if (error) throw error;
      }
    } catch (error) {
      logger.error('Error updating view count', error);
    }
  }, [slug]);

  useEffect(() => {
    if (slug) {
      loadBlogPost();
      updateViewCount();
    }
  }, [slug, loadBlogPost, updateViewCount]);

  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.pageYOffset;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const scrollPercent = (scrollTop / docHeight) * 100;
      setReadingProgress(Math.min(scrollPercent, 100));
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!post?.content) return;

    const sanitized = sanitizeHtml(post.content);
    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitized, 'text/html');
    const headings = doc.querySelectorAll('h1, h2, h3, h4, h5, h6');
    const tables = doc.querySelectorAll('table');

    const toc = Array.from(headings).map((heading, index) => {
      const id = `heading-${index}`;
      heading.id = id;
      return {
        id,
        text: heading.textContent || '',
        level: parseInt(heading.tagName.substring(1)),
      };
    });

    tables.forEach((table) => {
      const wrapper = doc.createElement('div');
      wrapper.className = 'blog-table-wrapper';
      const parent = table.parentNode;
      if (parent) {
        parent.insertBefore(wrapper, table);
        wrapper.appendChild(table);
      }
    });

    setTocItems(toc);
    setShowTableOfContents(toc.length > 3);
    setSanitizedContent(doc.body.innerHTML);
  }, [post?.content]);

  const handleShare = async (platform: string) => {
    const url = window.location.href;
    const text = `Check out this article: ${post?.title}`;

    try {
      switch (platform) {
        case 'copy':
          await navigator.clipboard.writeText(url);
          toast({
            title: 'Success',
            description: 'Link copied to clipboard!',
          });
          break;
        case 'twitter':
          window.open(
            `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
          );
          break;
        case 'facebook':
          window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`);
          break;
        case 'linkedin':
          window.open(
            `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
          );
          break;
      }
    } catch (error) {
      logger.error('Error sharing article', error);
      toast({
        title: 'Error',
        description: 'Failed to share article',
        variant: 'destructive',
      });
    }
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToHeading = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      const headerOffset = 100;
      const elementPosition = element.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      });
    }
  };

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-12 max-w-7xl">
        <div className="animate-pulse space-y-8">
          {/* Header skeleton */}
          <div className="text-center">
            <div className="h-12 bg-muted rounded w-3/4 mx-auto mb-4"></div>
            <div className="h-6 bg-muted rounded w-1/2 mx-auto mb-8"></div>
          </div>

          {/* Two-column layout skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            <div className="lg:col-span-3 space-y-6">
              <div className="h-96 bg-muted rounded-2xl"></div>
              <div className="space-y-4">
                <div className="h-4 bg-muted rounded"></div>
                <div className="h-4 bg-muted rounded"></div>
                <div className="h-4 bg-muted rounded w-3/4"></div>
              </div>
            </div>
            <div className="lg:col-span-1 space-y-6">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-32 bg-muted rounded-lg"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="container mx-auto px-4 py-12 max-w-7xl text-center">
        <div className="max-w-md mx-auto">
          <h1 className="text-3xl font-bold mb-4">Blog post not found</h1>
          <p className="text-muted-foreground mb-6">
            The article you're looking for doesn't exist or has been removed.
          </p>
          <Link to="/blog">
            <Button size="lg" className="bg-gradient-to-r from-primary to-primary/80">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Blog
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const publishedDate = format(new Date(post.published_at || post.created_at), 'MMM dd, yyyy');
  const readingTime = Math.max(1, Math.ceil(post.content.length / 1000));
  const formattedViews = new Intl.NumberFormat('en-US').format(post.views_count || 0);
  const detailHighlights = [
    { label: 'Published', value: publishedDate, icon: Calendar },
    { label: 'Category', value: post.category || 'Insights', icon: Tag },
    { label: 'Reading Time', value: `${readingTime} min`, icon: Clock },
    { label: 'Total Views', value: formattedViews, icon: Eye },
  ];

  const hasTableOfContents = showTableOfContents && tocItems.length > 0;

  const renderTableOfContents = () => (
    <Card className="border border-border/40 bg-card/90 shadow-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="h-5 w-5" />
          Table of Contents
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {tocItems.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant="ghost"
            onClick={() => scrollToHeading(item.id)}
            className="block w-full text-left px-3 py-2 rounded-lg text-sm hover:bg-muted transition-colors"
            style={{ paddingLeft: `${(item.level - 1) * 12 + 12}px` }}
          >
            {item.text}
          </Button>
        ))}
      </CardContent>
    </Card>
  );

  return (
    <div className="relative min-h-screen bg-background font-inter overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/5 via-background to-background" />
      <div className="pointer-events-none absolute -top-32 right-0 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-0 h-64 w-64 rounded-full bg-secondary/10 blur-3xl" />
      {/* Reading Progress Bar */}
      <div className="fixed top-0 left-0 w-full h-1 bg-muted/20 z-50 backdrop-blur-sm">
        <div
          className="h-full bg-gradient-to-r from-primary to-primary/80 transition-all duration-300 ease-out shadow-sm"
          style={{ width: `${readingProgress}%` }}
        />
      </div>

      {/* Main Content Container - Matching blog list layout */}
      <div className="relative container mx-auto px-4 py-12 max-w-7xl">
        {/* Back to Blog Link */}
        <Link
          to="/blog"
          className="inline-flex items-center text-muted-foreground hover:text-primary mb-8 transition-colors duration-200 group"
        >
          <ArrowLeft className="h-4 w-4 mr-2 group-hover:-translate-x-1 transition-transform duration-200" />
          Back to Blog
        </Link>

        {/* Two-column layout matching blog list */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-3 space-y-8">
            <article>
              {/* Header */}
              <header className="mb-12 space-y-8">
                <div className="relative overflow-hidden rounded-[32px] border border-border/40 bg-gradient-to-br from-primary/10 via-background to-secondary/10 p-6 sm:p-10 lg:p-12 shadow-hero">
                  <div className="absolute inset-0 opacity-40 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.25),_transparent_55%)]" />
                  <div className="relative flex flex-col items-center text-center gap-6">
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      {post.category && (
                        <Badge className="rounded-full border border-white/30 bg-white/10 text-foreground/80 uppercase tracking-wide text-xs px-4 py-1">
                          {post.category}
                        </Badge>
                      )}
                      {post.is_featured && (
                        <Badge className="rounded-full bg-gradient-to-r from-primary to-primary/80 text-primary-foreground border-none shadow-glow px-4 py-1.5">
                          <Star className="h-3 w-3 mr-1.5 fill-current" />
                          Featured Article
                        </Badge>
                      )}
                    </div>

                    <h1 className="text-3xl lg:text-5xl font-bold bg-gradient-to-r from-foreground to-foreground/80 bg-clip-text text-transparent leading-tight max-w-4xl">
                      {post.title}
                    </h1>

                    {post.excerpt && (
                      <p className="text-lg lg:text-xl text-muted-foreground/90 leading-relaxed max-w-3xl font-light">
                        {post.excerpt}
                      </p>
                    )}

                    {/* Post Meta */}
                    <div className="flex flex-wrap items-center justify-center gap-4 text-sm text-muted-foreground/90">
                      <div className="flex items-center gap-3 rounded-full bg-black/5 px-4 py-2 backdrop-blur dark:bg-white/5">
                        <Avatar className="h-10 w-10 ring-2 ring-primary/20">
                          <AvatarImage src={post.author.avatar_url} />
                          <AvatarFallback className="bg-gradient-to-br from-primary to-primary/80 text-primary-foreground">
                            {post.author.first_name[0]}
                            {post.author.last_name[0]}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium text-foreground">
                          {post.author.first_name} {post.author.last_name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Calendar className="h-4 w-4" />
                        {publishedDate}
                      </div>
                      <div className="flex items-center gap-1">
                        <Eye className="h-4 w-4" />
                        {formattedViews} views
                      </div>
                      <div className="flex items-center gap-1">
                        <Clock className="h-4 w-4" />
                        {readingTime} min read
                      </div>
                    </div>

                    {/* Tags */}
                    {post.tags && post.tags.length > 0 && (
                      <div className="flex flex-wrap justify-center gap-3">
                        {post.tags.map((tag) => (
                          <Badge
                            key={tag}
                            variant="outline"
                            className="rounded-full border-white/30 bg-white/5 text-foreground/80 px-4 py-1.5 uppercase tracking-wide text-xs flex items-center gap-1 hover:border-primary/50 hover:text-primary transition-colors"
                          >
                            <Tag className="h-3 w-3" />
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
                      {detailHighlights.map(({ label, value, icon: Icon }) => (
                        <div
                          key={label}
                          className="flex items-center gap-3 rounded-2xl border border-white/20 bg-white/5 px-4 py-3 text-left backdrop-blur-sm dark:bg-gray-900/30"
                        >
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-primary">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="text-xs uppercase tracking-wide text-muted-foreground/80">
                              {label}
                            </p>
                            <p className="text-sm font-semibold text-foreground">{value}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Featured Image */}
                {post.featured_image_url && (
                  <div className="group relative overflow-hidden rounded-[32px] border border-border/40 shadow-hero">
                    <div className="absolute inset-0 bg-gradient-to-r from-primary/30 via-transparent to-secondary/30 opacity-70" />
                    <Image unoptimized width={1200} height={800}
                      src={post.featured_image_url}
                      alt={post.title}
                      className="relative w-full h-64 lg:h-[420px] object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                )}

              </header>

              {hasTableOfContents && (
                <div className="sticky top-20 lg:top-24 z-30 mt-6">{renderTableOfContents()}</div>
              )}

              {/* Article Content */}
              <Card className="mb-10 border border-border/40 shadow-card bg-card/90 backdrop-blur">
                <CardContent className="px-4 sm:px-8 lg:px-12 py-10">
                  <div
                    className="blog-content prose prose-base sm:prose-lg prose-gray dark:prose-invert max-w-none 
                    prose-headings:scroll-mt-24 prose-headings:font-bold prose-headings:text-foreground
                    prose-h1:text-3xl sm:prose-h1:text-4xl prose-h1:mb-6 prose-h1:mt-8
                    prose-h2:text-2xl sm:prose-h2:text-3xl prose-h2:mb-5 prose-h2:mt-8 prose-h2:border-b prose-h2:border-border/30 prose-h2:pb-2
                    prose-h3:text-xl sm:prose-h3:text-2xl prose-h3:mb-4 prose-h3:mt-6
                    prose-h4:text-lg sm:prose-h4:text-xl prose-h4:mb-3 prose-h4:mt-5
                    prose-p:leading-relaxed prose-p:text-foreground/90 prose-p:mb-6 prose-p:text-base sm:prose-p:text-lg
                    prose-img:rounded-xl prose-img:shadow-lg prose-img:mx-auto prose-img:my-8
                    prose-a:text-primary prose-a:no-underline hover:prose-a:text-primary/80 hover:prose-a:underline prose-a:font-medium
                    prose-blockquote:border-l-4 prose-blockquote:border-primary prose-blockquote:bg-muted/30 prose-blockquote:rounded-r-lg prose-blockquote:py-4 prose-blockquote:px-6 prose-blockquote:italic prose-blockquote:text-foreground/80
                    prose-code:bg-muted prose-code:px-2 prose-code:py-1 prose-code:rounded prose-code:text-sm prose-code:font-mono prose-code:text-primary
                    prose-pre:bg-muted prose-pre:border prose-pre:border-border prose-pre:rounded-lg prose-pre:p-4 prose-pre:overflow-x-auto
                    prose-ul:my-6 prose-ol:my-6 prose-li:my-2 prose-li:leading-relaxed
                    prose-strong:text-foreground prose-strong:font-semibold
                    prose-em:text-foreground/80
                    prose-hr:border-border/50 prose-hr:my-8
                    prose-table:border-collapse prose-table:border prose-table:border-border/50 prose-table:rounded-lg prose-table:overflow-hidden
                    prose-th:bg-muted prose-th:p-3 prose-th:border prose-th:border-border/50 prose-th:font-semibold
                    prose-td:p-3 prose-td:border prose-td:border-border/30"
                    dangerouslySetInnerHTML={{ __html: sanitizedContent }}
                  />
                </CardContent>
              </Card>

              {/* Article Actions */}
              <Card className="border border-border/40 bg-gradient-to-r from-muted/40 via-transparent to-muted/20 shadow-card">
                <CardContent className="flex flex-wrap items-center justify-between gap-6 px-6 py-6">
                  <div className="flex items-center gap-4">
                    <Button
                      variant={isLiked ? 'default' : 'outline'}
                      size="lg"
                      onClick={() => setIsLiked(!isLiked)}
                      className={`rounded-full px-6 transition-all duration-200 ${
                        isLiked
                          ? 'bg-gradient-to-r from-primary to-primary/80 shadow-lg scale-105 text-primary-foreground'
                          : 'hover:scale-105'
                      }`}
                    >
                      <Heart
                        className={`h-5 w-5 mr-2 ${isLiked ? 'fill-current animate-pulse' : ''}`}
                      />
                      Appreciate ({likesCount + (isLiked ? 1 : 0)})
                    </Button>
                    <TextToSpeech text={post.content} />
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground font-semibold">
                      Share
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleShare('twitter')}
                      className="h-10 w-10 rounded-full border border-border/60 bg-background/60 hover:border-primary/40 hover:text-primary transition-all duration-200"
                    >
                      <XLogo className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleShare('facebook')}
                      className="h-10 w-10 rounded-full border border-border/60 bg-background/60 hover:border-primary/40 hover:text-primary transition-all duration-200"
                    >
                      <Facebook className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleShare('linkedin')}
                      className="h-10 w-10 rounded-full border border-border/60 bg-background/60 hover:border-primary/40 hover:text-primary transition-all duration-200"
                    >
                      <Linkedin className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleShare('copy')}
                      className="h-10 w-10 rounded-full border border-border/60 bg-background/60 hover:border-primary/40 hover:text-primary transition-all duration-200"
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Author Bio */}
              <AuthorBioCard author={post.author} />

              {/* Related Posts - Simplified for main content area */}
              {relatedPosts.length > 0 && (
                <div className="mt-12">
                  <h2 className="text-2xl font-bold mb-6">Related Articles</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {relatedPosts.slice(0, 2).map((relatedPost) => (
                      <Card
                        key={relatedPost.id}
                        className="border border-border/40 bg-card/80 hover:shadow-card-hover transition-shadow"
                      >
                        <CardContent className="p-4">
                          {relatedPost.featured_image_url && (
                            <Image unoptimized width={1200} height={800}
                              src={relatedPost.featured_image_url}
                              alt={relatedPost.title}
                              className="w-full h-32 object-cover rounded mb-3"
                            />
                          )}
                          <h3 className="font-semibold mb-2 line-clamp-2">
                            <Link
                              to={`/blog/${relatedPost.slug}`}
                              className="hover:text-primary transition-colors"
                            >
                              {relatedPost.title}
                            </Link>
                          </h3>
                          <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
                            {relatedPost.excerpt}
                          </p>
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span>{format(new Date(relatedPost.published_at), 'MMM dd')}</span>
                            <span>{relatedPost.views_count} views</span>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </article>
          </div>

          {/* Sidebar with BlogSidebar integration */}
          <div className="lg:col-span-1 space-y-6">
            {/* Blog Sidebar */}
            <div>
              <BlogSidebar
                searchTerm=""
                onSearchChange={() => {}}
                selectedCategory=""
                onCategoryChange={() => {}}
                categories={[post.category].filter(Boolean)}
                tags={post.tags || []}
                onTagSelect={() => {}}
              />
            </div>

            {/* Related Posts Sidebar */}
            {relatedPosts.length > 0 && (
              <Card className="border border-border/40 bg-card/90 shadow-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5" />
                    More Related Articles
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {relatedPosts.map((relatedPost) => (
                    <div key={relatedPost.id} className="group">
                      <Link
                        to={`/blog/${relatedPost.slug}`}
                        className="block hover:bg-muted rounded-lg p-3 transition-colors"
                      >
                        {relatedPost.featured_image_url && (
                          <Image unoptimized width={1200} height={800}
                            src={relatedPost.featured_image_url}
                            alt={relatedPost.title}
                            className="w-full h-20 object-cover rounded mb-2"
                          />
                        )}
                        <h4 className="font-semibold text-sm mb-1 line-clamp-2 group-hover:text-primary transition-colors">
                          {relatedPost.title}
                        </h4>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>{format(new Date(relatedPost.published_at), 'MMM dd')}</span>
                          <span>•</span>
                          <span>{relatedPost.views_count} views</span>
                        </div>
                      </Link>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        {/* Scroll to Top Button */}
        <Button
          aria-label="Scroll to top"
          className="fixed bottom-8 right-8 rounded-full h-12 w-12 p-0 shadow-lg z-40 bg-gradient-to-br from-primary to-primary/80 text-primary-foreground hover:scale-110 transition-all duration-200"
          onClick={scrollToTop}
          style={{
            opacity: readingProgress > 20 ? 1 : 0,
            pointerEvents: readingProgress > 20 ? 'auto' : 'none',
          }}
        >
          <ChevronUp className="h-5 w-5" />
        </Button>
      </div>
    </div>
  );
};

export default EnhancedBlogDetail;


