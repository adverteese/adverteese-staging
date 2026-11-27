/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export type EdgeError = Error & { context?: { response?: Response } };

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  content?: string;
  excerpt?: string;
  featured_image_url?: string;
  tags?: string[];
  is_published: boolean;
  is_featured: boolean;
  views_count: number;
  published_at: string;
  created_at: string;
  category: string;
  scheduled_for?: string | null;
  author: {
    first_name: string;
    last_name: string;
  };
}

export interface BlogStats {
  totalPosts: number;
  publishedPosts: number;
  draftPosts: number;
  totalViews: number;
}

export interface RawBlogPost {
  id: string;
  title: string;
  slug: string;
  content?: string;
  excerpt?: string;
  featured_image_url?: string;
  tags?: string[];
  is_published: boolean;
  is_featured: boolean;
  views_count: number;
  published_at: string;
  created_at: string;
  category?: string;
  scheduled_for?: string | null;
  profiles?: {
    first_name?: string;
    last_name?: string;
  };
}

export interface BlogPostPayload {
  title: string;
  slug: string;
  content?: string;
  excerpt?: string;
  category?: string;
  is_published: boolean;
  is_featured: boolean;
  featured_image_url?: string;
  tags?: string[];
  scheduled_for?: string | null;
}

export type PostStatus = 'published' | 'scheduled' | 'draft';
