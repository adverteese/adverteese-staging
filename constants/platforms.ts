import type { PlatformKey } from '@/components/ads/PlatformAdapters';

export type PublishingPlatformMetadata = {
  id: PlatformKey;
  name: string;
  chipLabel: string;
  description: string;
  icon: string;
  reach: string;
  features: string[];
  tier_required: 'basic' | 'premium' | 'enterprise';
  hideInSelector?: boolean;
};

export const META_PRIMARY_PLATFORM: PlatformKey = 'facebook_ads';
export const META_LINKED_PLATFORMS: PlatformKey[] = [];

export const PUBLISHING_PLATFORMS: PublishingPlatformMetadata[] = [
  {
    id: 'google_ads',
    name: 'Google',
    chipLabel: 'Google',
    description: 'Reach billions across Google Search, YouTube, and partner sites',
    icon: '/icon/google-ads-icon.svg',
    reach: '4.3B+ users',
    features: ['Search ads', 'Display network', 'Shopping ads'],
    tier_required: 'basic',
  },
  {
    id: 'facebook_ads',
    name: 'Facebook',
    chipLabel: 'Facebook',
    description: 'Reach audiences on Facebook feeds, stories, and placements',
    icon: '/icon/facebook-square-icon.svg',
    reach: '3B+ users',
    features: ['Feed ads', 'Stories ads', 'Messenger ads'],
    tier_required: 'basic',
  },
  {
    id: 'instagram_ads',
    name: 'Instagram',
    chipLabel: 'Instagram',
    description: 'Stories, Reels, and feed placements optimised for short-form storytelling',
    icon: '/icon/instagram-icon.svg',
    reach: '2B+ users',
    features: ['Stories', 'Reels', 'Feed placements'],
    tier_required: 'basic',
  },
  {
    id: 'tiktok_ads',
    name: 'TikTok',
    chipLabel: 'TikTok',
    description: 'Engage with the fastest-growing social platform',
    icon: '/icon/tiktok-solo-white-icon.svg',
    reach: '1B+ users',
    features: ['Video ads', 'Spark ads', 'Collection ads'],
    tier_required: 'premium',
  },
  {
    id: 'youtube_ads',
    name: 'YouTube',
    chipLabel: 'YouTube',
    description: "Video advertising on the world's second largest search engine",
    icon: '/icon/youtube-color-icon.svg',
    reach: '2.7B+ users',
    features: ['Skippable ads', 'Non-skippable ads', 'Bumper ads'],
    tier_required: 'enterprise',
  },
];

export const ALL_PLATFORM_IDS: PlatformKey[] = PUBLISHING_PLATFORMS.map(
  (platform) => platform.id,
);
