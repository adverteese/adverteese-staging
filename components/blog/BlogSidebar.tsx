import Image from 'next/image';
import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from '@/lib/navigation';
import { supabase } from '@/integrations/supabase/client';
import { format } from 'date-fns';
import logger from '@/lib/logger';
import {
  Search,
  TrendingUp,
  Clock,
  Eye,
  Star,
  Mail,
  Send,
  Hash,
  Folder,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';

interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  tags: string[];
  views_count: number;
  featured_image_url?: string;
  published_at: string;
  is_featured: boolean;
}

interface BlogSidebarProps {
  searchTerm: string;
  onSearchChange: (term: string) => void;
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
  categories: string[];
  tags: string[];
  onTagSelect: (tag: string) => void;
}

const BlogSidebar: React.FC<BlogSidebarProps> = ({
  searchTerm,
  onSearchChange,
  selectedCategory,
  onCategoryChange,
  categories,
  tags,
  onTagSelect,
}) => {
  const [recentPosts, setRecentPosts] = useState<BlogPost[]>([]);
  const [popularPosts, setPopularPosts] = useState<BlogPost[]>([]);
  const [email, setEmail] = useState('');
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const hcaptchaRef = React.useRef<HCaptchaRef>(null);
  const navigate = useNavigate();

  useEffect(() => {
    loadSidebarData();
  }, []);

  const loadSidebarData = async () => {
    try {
      // Load recent posts
      const { data: recent } = await supabase
        .from('blog_posts')
        .select('*')
        .eq('is_published', true)
        .order('published_at', { ascending: false })
        .limit(5);

      // Load popular posts (by views)
      const { data: popular } = await supabase
        .from('blog_posts')
        .select('*')
        .eq('is_published', true)
        .order('views_count', { ascending: false })
        .limit(5);

      setRecentPosts(recent || []);
      setPopularPosts(popular || []);
    } catch (error) {
      logger.error('Error loading sidebar data', error);
    }
  };

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    if (!captchaToken) {
      toast.error('Please complete the CAPTCHA');
      return;
    }

    setIsSubscribing(true);

    try {
      const { data, error } = await supabase.functions.invoke('newsletter-subscribe', {
        body: { email, source: 'blog_sidebar', captchaToken },
      });

      if (error) throw error;

      // Show success message
      logger.info('Newsletter subscription successful');
      setEmail('');
      setCaptchaToken(null);
      hcaptchaRef.current?.resetCaptcha?.();

      // Show success toast
      const successMsg = data.message || 'Successfully subscribed to newsletter!';
      toast.success(successMsg);

      // Create temporary success indicator
      const button = document.querySelector('[type="submit"]') as HTMLButtonElement;
      if (button) {
        const originalText = button.textContent;
        button.textContent = '✓ Subscribed!';
        button.classList.add('bg-green-500');
        setTimeout(() => {
          button.textContent = originalText || 'Subscribe';
          button.classList.remove('bg-green-500');
        }, 3000);
      }
    } catch (error: unknown) {
      logger.error('Newsletter subscription error', error);
      let errorMessage = 'Failed to subscribe. Please try again.';
      if (typeof error === 'object' && error !== null) {
        if ('message' in error && typeof (error as { message?: unknown }).message === 'string') {
          errorMessage = (error as { message: string }).message;
        } else if (
          'error' in error &&
          typeof (error as { error?: { message?: unknown } }).error === 'object' &&
          (error as { error?: { message?: unknown } }).error !== null &&
          typeof (
            (error as { error?: { message?: unknown } }).error as {
              message?: unknown;
            }
          ).message === 'string'
        ) {
          errorMessage = (
            (error as { error?: { message?: unknown } }).error as {
              message: string;
            }
          ).message;
        }
      }
      toast.error(errorMessage);
    } finally {
      setIsSubscribing(false);
    }
  };

  const getTagSize = () => {
    // Simple tag cloud sizing based on frequency
    const frequency = Math.random() * 3 + 1; // Mock frequency
    if (frequency > 2.5) return 'text-base font-semibold';
    if (frequency > 2) return 'text-sm font-medium';
    return 'text-xs';
  };

  return (
    <div className="space-y-8 sticky top-24">
      {/* Search Box */}
      <Card className="bg-gradient-to-br from-background to-muted/20 border-border/50 shadow-lg">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2 font-poppins">
            <Search className="h-5 w-5 text-primary" />
            Search Articles
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              const value = (formData.get('search') as string) || '';
              onSearchChange(value);
            }}
          >
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                name="search"
                placeholder="What are you looking for?"
                value={searchTerm}
                onChange={(e) => onSearchChange(e.target.value)}
                className="pl-10 font-inter border-border/60 focus:border-primary/50 bg-background/50"
              />
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Categories */}
      <Card className="bg-gradient-to-br from-background to-muted/20 border-border/50 shadow-lg">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2 font-poppins">
            <Folder className="h-5 w-5 text-primary" />
            Categories
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            variant={selectedCategory === '' ? 'default' : 'ghost'}
            className="w-full justify-start text-sm font-inter"
            onClick={() => onCategoryChange('')}
          >
            All Categories
          </Button>
          {categories.map((category) => (
            <Button
              key={category}
              variant={selectedCategory === category ? 'default' : 'ghost'}
              className="w-full justify-start text-sm font-inter"
              onClick={() => onCategoryChange(category)}
            >
              {category}
            </Button>
          ))}
        </CardContent>
      </Card>

      {/* Popular Posts */}
      <Card className="bg-gradient-to-br from-background to-muted/20 border-border/50 shadow-lg">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2 font-poppins">
            <TrendingUp className="h-5 w-5 text-primary" />
            Popular Posts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {popularPosts.map((post) => (
            <div
              key={post.id}
              className="flex gap-3 cursor-pointer group hover:bg-muted/30 rounded-lg p-2 transition-all duration-200"
              onClick={() => navigate(`/blog/${post.slug}`)}
            >
              {post.featured_image_url && (
                <div className="flex-shrink-0">
                  <Image unoptimized width={1200} height={800}
                    src={post.featured_image_url}
                    alt={post.title}
                    className="w-12 h-12 object-cover rounded-lg group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-medium font-inter line-clamp-2 group-hover:text-primary transition-colors">
                  {post.title}
                </h4>
                <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                  <Eye className="h-3 w-3" />
                  {post.views_count}
                  {post.is_featured && <Star className="h-3 w-3 fill-current text-yellow-500" />}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Recent Posts */}
      <Card className="bg-gradient-to-br from-background to-muted/20 border-border/50 shadow-lg">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2 font-poppins">
            <Clock className="h-5 w-5 text-primary" />
            Recent Posts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {recentPosts.map((post) => (
            <div
              key={post.id}
              className="cursor-pointer group hover:bg-muted/30 rounded-lg p-2 transition-all duration-200"
              onClick={() => navigate(`/blog/${post.slug}`)}
            >
              <h4 className="text-sm font-medium font-inter line-clamp-2 group-hover:text-primary transition-colors mb-1">
                {post.title}
              </h4>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Calendar className="h-3 w-3" />
                {format(new Date(post.published_at), 'MMM d, yyyy')}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Tags Cloud */}
      <Card className="bg-gradient-to-br from-background to-muted/20 border-border/50 shadow-lg">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2 font-poppins">
            <Hash className="h-5 w-5 text-primary" />
            Popular Tags
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {tags.slice(0, 15).map((tag) => (
              <Badge
                key={tag}
                variant="secondary"
                className={`cursor-pointer hover:bg-primary hover:text-primary-foreground transition-all duration-200 hover:scale-105 ${getTagSize()} font-inter`}
                onClick={() => onTagSelect(tag)}
              >
                #{tag}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Newsletter Signup */}
      <Card className="bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20 shadow-lg">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2 font-poppins">
            <Mail className="h-5 w-5 text-primary" />
            Newsletter
          </CardTitle>
          <p className="text-sm text-muted-foreground font-inter">
            Get the latest articles delivered to your inbox
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleNewsletterSubmit} className="space-y-3">
            <Input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="font-inter border-primary/30 focus:border-primary"
            />
            <HCaptcha
              onVerify={setCaptchaToken}
              onExpire={() => setCaptchaToken(null)}
              ref={hcaptchaRef}
            />
            <Button
              type="submit"
              className="w-full bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 font-medium font-inter"
              disabled={isSubscribing || !captchaToken}
              title={!captchaToken ? 'Please complete the CAPTCHA' : undefined}
            >
              {isSubscribing ? (
                'Subscribing...'
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Subscribe
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default BlogSidebar;


