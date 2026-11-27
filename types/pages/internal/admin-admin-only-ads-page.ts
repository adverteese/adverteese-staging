/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type BusinessHours = Record<string, { open: string; close: string; closed: boolean }>;
type SocialLinks = Record<string, string>;

export type AdFormData = {
  title: string;
  description: string;
  cta_text?: string;
  cta_url?: string;
  services?: string;
  business_hours?: BusinessHours;
  social_links?: SocialLinks;
  target_audience?: string;
  budget?: string;
  audience_demographics?: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'paused' | 'expired';
  rejection_reason?: string;
};

export interface AdImage {
  id: string;
  image_url: string;
  display_order: number;
  is_primary: boolean;
}

export interface AdPlatformPublication {
  id: string;
  platform: string;
  status: 'pending' | 'publishing' | 'published' | 'failed' | 'paused' | 'expired';
  platform_ad_id?: string;
  published_at?: string;
  expires_at?: string;
  error_message?: string;
  metadata?: PublicationMetadata;
}

export interface PublicationMetadata {
  published_url?: string;
  performance?: {
    impressions?: number;
    clicks?: number;
    cost?: number;
    [key: string]: number | undefined;
  };
  [key: string]: unknown;
}

export interface Ad {
  id: string;
  user_id: string;
  title: string;
  description: string;
  image_url?: string;
  video_url?: string | null;
  category_id?: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'paused' | 'expired';
  views_count: number;
  clicks_count: number;
  cta_text?: string;
  cta_url?: string;
  services?: string[];
  business_hours?: BusinessHours;
  social_links?: SocialLinks;
  target_audience?: string;
  budget?: number;
  audience_demographics?: string;
  rejection_reason?: string;
  // Result of the deterministic ad-copy checks (see
  // supabase/functions/_shared/ad-copy-checks.ts) — read defensively,
  // shape isn't guaranteed for older/legacy ads.
  compliance_flags?: unknown;
  created_at: string;
  updated_at: string;
  expires_at?: string;
  profiles?: {
    first_name: string;
    last_name: string;
    email: string;
    role?: string;
  };
  user_subscriptions?: {
    status: string;
    subscription_plans: {
      tier: string;
      name: string;
    };
  }[];
  ad_images?: AdImage[];
  ad_platform_publications?: AdPlatformPublication[];
  is_featured?: boolean;
  featured_until?: string | null;
  featured_days?: number | null;
  featured_payment_status?: string | null;
  featured_payment_reference?: string | null;
  featured_purchased_at?: string | null;
}
