/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type GalleryMedia = any;

export type AdImage = GalleryMedia;

export type Day = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

export type BusinessHours = Partial<Record<Day, DayHours>>;

export interface SocialLinks {
  website?: string;
  phone?: string;
  email?: string;
  address?: string;
  facebook?: string;
  twitter?: string;
  instagram?: string;
  linkedin?: string;
}

export interface Ad {
  id: string;
  title: string;
  description: string;
  image_url: string | null;
  video_url?: string | null;
  cta_text?: string;
  cta_url?: string;
  services?: string[];
  business_hours?: BusinessHours;
  social_links?: SocialLinks;
  views_count: number;
  clicks_count: number;
  created_at: string;
  status: string;
  user_id: string;
  unique_slug: string;
  ad_categories?: { name: string } | null;
  category_id?: string | null;
  ad_images?: AdImage[];
}

export interface AdvertiserProfile {
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
}

export interface AdvertiserSubscription {
  status?: string;
  tier?: string;
  name?: string;
}

export interface AdvertiserInfo {
  profile: AdvertiserProfile | null;
  subscription: AdvertiserSubscription | null;
}

export interface RelatedAd {
  id: string;
  title: string;
  image_url: string | null;
  video_url?: string | null;
  unique_slug: string;
  views_count: number;
  clicks_count: number;
  ad_categories?: { name: string } | null;
}
