/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type GalleryMedia = any;

export type AdImage = GalleryMedia;

export interface Ad {
  id: string;
  title: string;
  description: string;
  status: string;
  views_count: number;
  clicks_count: number;
  created_at: string;
  expires_at: string | null;
  image_url?: string | null;
  video_url?: string | null;
  unique_slug: string;
  publishing_platforms?: string[] | null;
  duration_days?: number;
  ad_images?: AdImage[];
  is_featured?: boolean;
  featured_until?: string | null;
  featured_days?: number | null;
  featured_payment_status?: string | null;
  featured_payment_reference?: string | null;
  featured_purchased_at?: string | null;
}

export type FeatureNotificationSnapshot = Record<
  string,
  {
    active: boolean;
    status: string | null;
    notified: boolean;
  }
>;
