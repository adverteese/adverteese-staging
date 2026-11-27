/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type GalleryMedia = any;
type T = any;

export interface Ad {
  id: string;
  title: string;
  description: string;
  image_url?: string | null;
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
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  children?: Category[];
}

export interface RecentAd {
  id: string;
  title: string;
  created_at: string;
  unique_slug: string;
  ad_categories?: {
    name: string;
  };
}

export type FilterableQuery<T> = {
  eq: (column: string, value: unknown) => T;
  or: (filters: string) => T;
};

export type SortableQuery<T> = {
  order: (column: string, options?: { ascending?: boolean }) => T;
};
