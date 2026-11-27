import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import {
  FileText,
  Eye,
  TrendingUp,
  Star,
  Calendar,
  Users,
  BarChart3,
  BookOpen,
} from 'lucide-react';

interface BlogAnalytics {
  totalPosts: number;
  publishedPosts: number;
  draftPosts: number;
  featuredPosts: number;
  totalViews: number;
  averageViews: number;
  recentPosts: number;
  topCategories: Array<{ category: string; count: number }>;
}

const BlogAnalyticsCards: React.FC = () => {
  const [analytics, setAnalytics] = useState<BlogAnalytics>({
    totalPosts: 0,
    publishedPosts: 0,
    draftPosts: 0,
    featuredPosts: 0,
    totalViews: 0,
    averageViews: 0,
    recentPosts: 0,
    topCategories: [],
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async () => {
    try {
      setIsLoading(true);

      // Get all blog posts
      const { data: posts, error } = await supabase.from('blog_posts').select('*');

      if (error) throw error;

      const now = new Date();
      const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      // Calculate analytics
      const totalPosts = posts?.length || 0;
      const publishedPosts = posts?.filter((p) => p.is_published).length || 0;
      const draftPosts = posts?.filter((p) => !p.is_published).length || 0;
      const featuredPosts = posts?.filter((p) => p.is_featured).length || 0;
      const totalViews = posts?.reduce((sum, p) => sum + (p.views_count || 0), 0) || 0;
      const averageViews = totalPosts > 0 ? Math.round(totalViews / totalPosts) : 0;
      const recentPosts = posts?.filter((p) => new Date(p.created_at) >= lastWeek).length || 0;

      // Top categories
      const categoryMap = new Map<string, number>();
      posts?.forEach((post) => {
        if (post.category) {
          categoryMap.set(post.category, (categoryMap.get(post.category) || 0) + 1);
        }
      });

      const topCategories = Array.from(categoryMap.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      setAnalytics({
        totalPosts,
        publishedPosts,
        draftPosts,
        featuredPosts,
        totalViews,
        averageViews,
        recentPosts,
        topCategories,
      });
    } catch (error) {
      console.error('Error loading blog analytics:', error);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="animate-pulse">
                <div className="h-4 bg-muted rounded w-3/4 mb-2"></div>
                <div className="h-8 bg-muted rounded w-1/2"></div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total Posts</p>
                <p className="text-2xl font-bold">{analytics.totalPosts}</p>
                <p className="text-xs text-muted-foreground">All time</p>
              </div>
              <BookOpen className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Published</p>
                <p className="text-2xl font-bold text-green-600">{analytics.publishedPosts}</p>
                <p className="text-xs text-muted-foreground">Live posts</p>
              </div>
              <Eye className="h-8 w-8 text-green-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Drafts</p>
                <p className="text-2xl font-bold text-yellow-600">{analytics.draftPosts}</p>
                <p className="text-xs text-muted-foreground">Unpublished</p>
              </div>
              <FileText className="h-8 w-8 text-yellow-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Featured</p>
                <p className="text-2xl font-bold text-purple-600">{analytics.featuredPosts}</p>
                <p className="text-xs text-muted-foreground">Highlighted</p>
              </div>
              <Star className="h-8 w-8 text-purple-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Engagement Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total Views</p>
                <p className="text-2xl font-bold">{analytics.totalViews.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">All posts</p>
              </div>
              <TrendingUp className="h-8 w-8 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Avg. Views</p>
                <p className="text-2xl font-bold">{analytics.averageViews}</p>
                <p className="text-xs text-muted-foreground">Per post</p>
              </div>
              <BarChart3 className="h-8 w-8 text-green-500" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Recent Posts</p>
                <p className="text-2xl font-bold">{analytics.recentPosts}</p>
                <p className="text-xs text-muted-foreground">Last 7 days</p>
              </div>
              <Calendar className="h-8 w-8 text-orange-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Categories */}
      {analytics.topCategories.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Top Categories
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {analytics.topCategories.map((category, index) => (
                <div key={category.category} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Badge variant="outline">#{index + 1}</Badge>
                    <span className="font-medium">{category.category}</span>
                  </div>
                  <Badge variant="secondary">{category.count} posts</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default BlogAnalyticsCards;
