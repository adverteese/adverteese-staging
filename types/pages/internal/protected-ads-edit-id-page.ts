/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type BusinessHourInput = any;
type CampaignObjective = any;
type FullDay = any;
type GalleryMedia = any;
type PlatformKey = any;

export type AdImage = GalleryMedia;

export type UiBusinessHoursKey = FullDay | Capitalize<FullDay>;

export type UiBusinessHours = Partial<Record<UiBusinessHoursKey, BusinessHourInput>>;

export type BusinessDay = Capitalize<FullDay>;

export type PlatformConfigField = {
  key: keyof PublishPlatformSettings;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'select';
  placeholder?: string;
  helper?: string;
  options?: { label: string; value: string }[];
};

export interface SocialLinks {
  [platform: string]: string;
}

export interface Ad {
  id: string;
  title: string;
  description: string;
  user_id?: string;
  cta_text?: string | null;
  cta_url?: string | null;
  services?: string[];
  budget?: number | null;
  audience_demographics?: string | null;
  business_hours?: UiBusinessHours;
  social_links?: SocialLinks;
  image_url?: string | null;
  video_url?: string | null;
  publishing_platforms?: PlatformKey[] | null;
  status?: string;
  objective?: CampaignObjective;
  views_count?: number;
  clicks_count?: number;
  created_at?: string;
  unique_slug?: string;
}

export type PublishPlatformSettings = {
  budget?: number | string;
  audience?: string;
  placement?: string;
  minAge?: number | string;
  maxAge?: number | string;
  locations?: string;
  interests?: string;
  keywords?: string;
  gender?: 'all' | 'male' | 'female';
  startDate?: string;
  endDate?: string;
};

export interface EditAdFormData {
  title: string;
  description: string;
  objective: CampaignObjective;
  cta_text: string;
  cta_url: string;
  services: string[];
  budget: number;
  audience_demographics: string;
  show_audience_label: boolean;
  business_hours: UiBusinessHours;
  social_links: SocialLinks;
}

export type HoursEntry = { open?: string; close?: string; closed?: boolean };
