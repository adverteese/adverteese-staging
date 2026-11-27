/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type CampaignObjective = any;
type GalleryMedia = any;
type PlatformKey = any;
type PolicyViolation = any;

export type AdMedia = GalleryMedia;

export interface Category {
  id: string;
  name: string;
}

export interface PlatformSection {
  budget?: string;
  audience?: string;
  placement?: string;
  [key: string]: unknown;
}

export interface PlatformConfig {
  budget: string;
  audience: string;
  placement: string;
  minAge?: string;
  maxAge?: string;
  locations?: string;
  interests?: string;
  frequencyCap?: string;
  frequencySchedule?: string;
  keywords?: string;
  gender?: 'all' | 'male' | 'female';
  startDate?: string;
  endDate?: string;
}

export type TikTokCampaignNameCheckState =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available' }
  | { state: 'exists'; campaignName: string }
  | { state: 'error'; message: string };

export type ScheduleWindow = {
  platform: PlatformKey;
  start: Date | null;
  end: Date | null;
};

export type TargetingFieldType = 'number' | 'text' | 'textarea' | 'select';

export interface PlatformTargetingField {
  key: keyof PlatformConfig;
  label: string;
  type: TargetingFieldType;
  required: boolean;
  helper?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  options?: { label: string; value: string }[];
}

export type LocationTokenMeta =
  | { type: 'country'; keys: Set<string> }
  | { type: 'city'; keys: Set<string>; parentKeys: Set<string> };

export type PlacementOption = { label: string; value: string; description?: string };

export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type BusinessHour = { open: string; close: string; closed: boolean };

export type BusinessHours = Record<Day, BusinessHour>;

export type BusinessHourField = keyof BusinessHour;

export interface AIGenerationResult extends Partial<AdFormData> {
  services_text?: string;
  generatedText?: Partial<Pick<AdFormData, 'title' | 'description' | 'cta_text'>>;
  content?: {
    headline?: string;
    body?: string;
    cta?: string;
    services?: string[];
    image_url?: string;
    video_url?: string;
    cta_url?: string;
    ctaUrl?: string;
  };
  images?: { url?: string; ratio?: string; source?: string }[];
  image_url?: string;
  video_url?: string;
  videos?: (
    | string
    | {
        url?: string;
        provider?: string;
        thumbnailUrl?: string;
        durationSeconds?: number;
        source?: string;
        status?: 'ready' | 'processing';
      }
  )[];
  platform_suggestions?: Record<string, PlatformSection>;
  platforms?: Record<string, PlatformSection>;
  ai_unavailable?: boolean;
  fallback_reason?: string;
  impactPercentage?: number;
  predictions?: { estimatedCTR?: number };
  targetAudience?: string;
  campaign_budget?: number;
  targeting_details?: string;
  targeting?: string;
  target_audience?: string;
  creativeScore?: number;
  creativeBreakdown?: Record<string, number>;
  policyViolations?: PolicyViolation[];
}

export interface AdFormData {
  title: string;
  description: string;
  category_id: string;
  objective: CampaignObjective;
  cta_text: string;
  cta_url: string;
  media: AdMedia[];
  budget: number;
  audience_demographics: string;
  business_hours: BusinessHours;
  services: string;
  social_links: {
    website: string;
    facebook: string;
    x: string;
    instagram: string;
    linkedin: string;
    phone: string;
    email: string;
    address: string;
  };
}
