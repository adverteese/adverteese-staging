/**
 * How it works: platform adapters transform canonical ad data into payloads that
 * resemble specific advertising API requirements while performing guard-rail checks.
 * How to run: import PlatformAdapter and call formatForPlatform with validated inputs.
 * Assumptions: adData contains already-sanitised strings and optional media metadata.
 * Limits: payload shapes are simplified facsimiles and may need extension per API.
 */

// Platform adapters for formatting ads for different advertising platforms
import { computeCreativeScore, calculateReadingEase } from '@/utils/creativeScore';
import { lintAdContent, logPolicyViolations } from '@/utils/policyLint';

export interface BusinessHours {
  [day: string]: { open: string; close: string };
}

export interface SocialLinks {
  [platform: string]: string;
}

export interface AdData {
  title: string;
  description: string;
  imageUrl?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  ctaText?: string;
  ctaUrl?: string;
  businessHours?: BusinessHours;
  socialLinks?: SocialLinks;
  services?: string[];
  category?: string;
  mediaType?: 'image' | 'video' | 'mixed';
}

export type PlatformKey =
  | 'google_ads'
  | 'facebook_ads'
  | 'instagram_ads'
  | 'tiktok_ads'
  | 'youtube_ads';

export interface PlatformAdapterConfig {
  platform: PlatformKey;
  adData: AdData;
  budget?: number;
  duration?: number;
  targetAudience?: string;
}

export interface PlatformRequirements {
  titleMaxLength: number;
  descriptionMaxLength: number;
  imageAspectRatio: string;
  imageMinWidth: number;
  imageMinHeight: number;
  supportsVideo: boolean;
  requiredFields: (keyof AdData)[];
}

// Platform-specific requirements and formatting
export const PLATFORM_REQUIREMENTS: Record<PlatformKey, PlatformRequirements> = {
  google_ads: {
    titleMaxLength: 30,
    descriptionMaxLength: 90,
    imageAspectRatio: '1.91:1',
    imageMinWidth: 600,
    imageMinHeight: 314,
    supportsVideo: false,
    requiredFields: ['title', 'description', 'ctaUrl'],
  },
  facebook_ads: {
    titleMaxLength: 40,
    descriptionMaxLength: 125,
    imageAspectRatio: '1.91:1',
    imageMinWidth: 1200,
    imageMinHeight: 628,
    supportsVideo: true,
    requiredFields: ['title', 'description', 'imageUrl'],
  },
  instagram_ads: {
    titleMaxLength: 30,
    descriptionMaxLength: 125,
    imageAspectRatio: '1:1',
    imageMinWidth: 1080,
    imageMinHeight: 1080,
    supportsVideo: true,
    requiredFields: ['imageUrl'],
  },
  tiktok_ads: {
    titleMaxLength: 35,
    descriptionMaxLength: 80,
    imageAspectRatio: '9:16',
    imageMinWidth: 540,
    imageMinHeight: 960,
    supportsVideo: true,
    requiredFields: ['title', 'videoUrl'],
  },
  youtube_ads: {
    titleMaxLength: 100,
    descriptionMaxLength: 5000,
    imageAspectRatio: '16:9',
    imageMinWidth: 1280,
    imageMinHeight: 720,
    supportsVideo: true,
    requiredFields: ['title', 'description', 'videoUrl'],
  },
};

export interface Demographics {
  ageRange?: [number, number];
  gender?: 'MALE' | 'FEMALE';
}

export interface GoogleAdsPayload {
  campaignName: string;
  description: string;
  finalUrl: string;
  callToActionText: string;
  headlines: string[];
  descriptions: string[];
  images: { url: string }[];
  budget: { dailyBudget: number; currency: string };
  targeting: { keywords: string[]; demographics?: Demographics };
}

export interface FacebookAdsPayload {
  name: string;
  body: string;
  link_url?: string;
  call_to_action: { type: string; value: { link?: string } };
  image_url?: string;
  video_url?: string;
  thumbnail_url?: string;
  object_story_spec: {
    page_id: string;
    link_data: {
      name: string;
      description: string;
      link?: string;
      image_url?: string;
      video_url?: string;
      thumbnail_url?: string;
      call_to_action: { type: string };
    };
  };
  daily_budget: number;
  billing_event: string;
  optimization_goal: string;
}

export interface InstagramAdsPayload {
  media_type: 'IMAGE' | 'VIDEO';
  image_url?: string;
  video_url?: string;
  caption: string;
  hashtags: string[];
  call_to_action?: string;
  link_url?: string;
  thumbnail_url?: string;
}

export interface TikTokAdsPayload {
  ad_name: string;
  ad_text: string;
  landing_page_url?: string;
  call_to_action: string;
  creative_material_mode: 'SINGLE_IMAGE' | 'SINGLE_VIDEO';
  image_source_url?: string;
  video_source_url?: string;
  thumbnail_source_url?: string;
  budget: number;
  budget_mode: 'BUDGET_MODE_DAY' | 'BUDGET_MODE_TOTAL';
  objective_type: string;
  optimization_goal: string;
  billing_event: string;
  placement_type: 'PLACEMENT_TYPE_AUTOMATIC' | 'PLACEMENT_TYPE_NORMAL';
}

export interface YouTubeAdsPayload {
  name: string;
  description: string;
  final_urls: string[];
  youtube_video_ad: {
    video?: string;
    headline: string;
    description1: string;
    description2: string;
    thumbnail?: string;
    durationSeconds?: number;
  };
  budget: number;
  bidding_strategy: string;
}

export type PlatformPayload =
  | GoogleAdsPayload
  | FacebookAdsPayload
  | InstagramAdsPayload
  | TikTokAdsPayload
  | YouTubeAdsPayload;

export class PlatformAdapter {
  static formatForPlatform(config: PlatformAdapterConfig): PlatformPayload {
    const requirements = PLATFORM_REQUIREMENTS[config.platform];

    this.validateRequiredFields(config, requirements);
    this.validateMediaAssets(config, requirements);

    switch (config.platform) {
      case 'google_ads':
        return this.formatForGoogleAds(config, requirements);
      case 'facebook_ads':
        return this.formatForFacebookAds(config, requirements);
      case 'instagram_ads':
        return this.formatForInstagramAds(config, requirements);
      case 'tiktok_ads':
        return this.formatForTikTokAds(config, requirements);
      case 'youtube_ads':
        return this.formatForYouTubeAds(config, requirements);
      default:
        throw new Error(`Unsupported platform: ${config.platform}`);
    }
  }

  private static formatForGoogleAds(
    config: PlatformAdapterConfig,
    requirements: PlatformRequirements,
  ): GoogleAdsPayload {
    const { adData, budget, targetAudience } = config;

    return {
      campaignName: this.truncateText(adData.title, requirements.titleMaxLength),
      description: this.truncateText(adData.description, requirements.descriptionMaxLength),
      finalUrl: adData.ctaUrl || '#',
      callToActionText: adData.ctaText || 'Learn More',
      headlines: [
        this.truncateText(adData.title, 30),
        this.truncateText(`${adData.title} - ${adData.services?.[0] || 'Services'}`, 30),
        this.truncateText(`Professional ${adData.services?.[0] || 'Services'}`, 30),
      ],
      descriptions: [
        this.truncateText(adData.description, 90),
        this.truncateText(`${adData.description} Contact us today!`, 90),
      ],
      images: adData.imageUrl ? [{ url: adData.imageUrl }] : [],
      budget: {
        dailyBudget: budget ?? 0,
        currency: 'USD',
      },
      targeting: {
        keywords: this.generateKeywords(adData),
        demographics: targetAudience ? this.parseTargetAudience(targetAudience) : undefined,
      },
    };
  }

  private static formatForFacebookAds(
    config: PlatformAdapterConfig,
    requirements: PlatformRequirements,
  ): FacebookAdsPayload {
    const { adData, budget } = config;
    const isVideo = this.isVideoCreative(adData);

    return {
      name: this.truncateText(adData.title, requirements.titleMaxLength),
      body: this.truncateText(adData.description, requirements.descriptionMaxLength),
      link_url: adData.ctaUrl,
      call_to_action: {
        type: this.mapCTAToFacebook(adData.ctaText),
        value: { link: adData.ctaUrl },
      },
      image_url: isVideo ? (adData.thumbnailUrl ?? adData.imageUrl) : adData.imageUrl,
      video_url: isVideo ? adData.videoUrl : undefined,
      thumbnail_url: isVideo ? (adData.thumbnailUrl ?? adData.imageUrl) : undefined,
      object_story_spec: {
        page_id: '{{PAGE_ID}}', // Would be configured per user
        link_data: {
          name: adData.title,
          description: adData.description,
          link: adData.ctaUrl,
          image_url: isVideo ? (adData.thumbnailUrl ?? adData.imageUrl) : adData.imageUrl,
          video_url: isVideo ? adData.videoUrl : undefined,
          thumbnail_url: isVideo ? (adData.thumbnailUrl ?? adData.imageUrl) : undefined,
          call_to_action: {
            type: this.mapCTAToFacebook(adData.ctaText),
          },
        },
      },
      daily_budget: (budget ?? 0) * 100, // Facebook uses cents
      billing_event: 'IMPRESSIONS',
      optimization_goal: 'REACH',
    };
  }

  private static formatForInstagramAds(
    config: PlatformAdapterConfig,
    requirements: PlatformRequirements,
  ): InstagramAdsPayload {
    const { adData } = config;
    const isVideo = this.isVideoCreative(adData);
    const caption = this.truncateText(
      this.formatInstagramCaption(adData),
      requirements.descriptionMaxLength,
    );

    return {
      media_type: isVideo ? 'VIDEO' : 'IMAGE',
      image_url: isVideo ? (adData.thumbnailUrl ?? adData.imageUrl) : adData.imageUrl,
      video_url: isVideo ? adData.videoUrl : undefined,
      thumbnail_url: isVideo ? (adData.thumbnailUrl ?? adData.imageUrl) : undefined,
      caption,
      hashtags: this.generateHashtags(adData),
      call_to_action: adData.ctaText,
      link_url: adData.ctaUrl,
    };
  }

  private static formatForTikTokAds(
    config: PlatformAdapterConfig,
    requirements: PlatformRequirements,
  ): TikTokAdsPayload {
    const { adData, budget } = config;
    const isVideo = this.isVideoCreative(adData);

    return {
      ad_name: this.truncateText(adData.title, requirements.titleMaxLength),
      ad_text: this.truncateText(adData.description, requirements.descriptionMaxLength),
      landing_page_url: adData.ctaUrl,
      call_to_action: this.mapCTAToTikTok(adData.ctaText),
      creative_material_mode: isVideo ? 'SINGLE_VIDEO' : 'SINGLE_IMAGE',
      image_source_url: adData.imageUrl,
      video_source_url: isVideo ? adData.videoUrl : undefined,
      thumbnail_source_url: isVideo ? adData.thumbnailUrl ?? adData.imageUrl : undefined,
      budget: budget ?? 0,
      budget_mode: 'BUDGET_MODE_DAY',
      objective_type: 'TRAFFIC',
      optimization_goal: isVideo ? 'VIDEO_VIEW' : 'CLICK',
      billing_event: isVideo ? 'CPV' : 'CPC',
      placement_type: 'PLACEMENT_TYPE_AUTOMATIC',
    };
  }

  private static formatForYouTubeAds(
    config: PlatformAdapterConfig,
    requirements: PlatformRequirements,
  ): YouTubeAdsPayload {
    const { adData, budget } = config;
    const isVideo = this.isVideoCreative(adData);

    return {
      name: this.truncateText(adData.title, requirements.titleMaxLength),
      description: this.truncateText(adData.description, requirements.descriptionMaxLength),
      final_urls: [adData.ctaUrl || ''],
      youtube_video_ad: {
        video: isVideo ? adData.videoUrl : adData.imageUrl,
        headline: this.truncateText(adData.title, 30),
        description1: this.truncateText(adData.description, 35),
        description2: this.truncateText(`${adData.services?.[0] || 'Services'} - Contact us!`, 35),
        thumbnail: isVideo ? (adData.thumbnailUrl ?? adData.imageUrl) : undefined,
        durationSeconds: isVideo ? adData.durationSeconds : undefined,
      },
      budget: budget ?? 0,
      bidding_strategy: 'TARGET_CPM',
    };
  }

  // Helper methods
  private static truncateText(text: string, maxLength: number): string {
    if (!text) return '';
    return text.length > maxLength ? text.substring(0, maxLength - 3) + '...' : text;
  }

  private static generateKeywords(adData: AdData): string[] {
    const keywords = [];

    // Add title words
    if (adData.title) {
      keywords.push(
        ...adData.title
          .toLowerCase()
          .split(' ')
          .filter((word) => word.length > 2),
      );
    }

    // Add services
    if (adData.services) {
      keywords.push(...adData.services.map((service) => service.toLowerCase()));
    }

    // Add category
    if (adData.category) {
      keywords.push(adData.category.toLowerCase());
    }

    return [...new Set(keywords)].slice(0, 20); // Limit to 20 unique keywords
  }

  private static generateHashtags(adData: AdData): string[] {
    const hashtags = ['#business', '#services'];

    if (adData.services) {
      hashtags.push(
        ...adData.services.map((service) => `#${service.toLowerCase().replace(/\s+/g, '')}`),
      );
    }

    if (adData.category) {
      hashtags.push(`#${adData.category.toLowerCase().replace(/\s+/g, '')}`);
    }

    return hashtags.slice(0, 10);
  }

  private static formatInstagramCaption(adData: AdData): string {
    let caption = '';

    if (adData.title) {
      caption += `${adData.title}\n\n`;
    }

    if (adData.description) {
      caption += `${adData.description}\n\n`;
    }

    if (adData.ctaText && adData.ctaUrl) {
      caption += `${adData.ctaText} - Link in bio`;
    }

    return caption;
  }

  private static mapCTAToFacebook(ctaText?: string): string {
    if (!ctaText) return 'LEARN_MORE';

    const cta = ctaText.toLowerCase();
    if (cta.includes('shop') || cta.includes('buy')) return 'SHOP_NOW';
    if (cta.includes('sign up') || cta.includes('register')) return 'SIGN_UP';
    if (cta.includes('download')) return 'DOWNLOAD';
    if (cta.includes('book') || cta.includes('appointment')) return 'BOOK_TRAVEL';
    if (cta.includes('contact') || cta.includes('call')) return 'CONTACT_US';

    return 'LEARN_MORE';
  }

  private static mapCTAToTikTok(ctaText?: string): string {
    if (!ctaText) return 'LEARN_MORE';

    const cta = ctaText.toLowerCase();
    if (cta.includes('shop') || cta.includes('buy')) return 'SHOP_NOW';
    if (cta.includes('download')) return 'DOWNLOAD';
    if (cta.includes('sign up')) return 'SIGN_UP';
    if (cta.includes('contact')) return 'CONTACT_US';

    return 'LEARN_MORE';
  }

  private static validateRequiredFields(
    config: PlatformAdapterConfig,
    requirements: PlatformRequirements,
  ) {
    const isVideo = this.isVideoCreative(config.adData);
    const missing = requirements.requiredFields.filter((field) => {
      if (isVideo && field === 'imageUrl') {
        return false;
      }
      const value = config.adData[field];
      if (typeof value === 'string') return value.trim().length === 0;
      if (Array.isArray(value)) return value.length === 0;
      return value === undefined || value === null;
    });

    if (missing.length > 0) {
      throw new Error(`Missing required ad fields for ${config.platform}: ${missing.join(', ')}`);
    }
  }

  private static validateMediaAssets(
    config: PlatformAdapterConfig,
    requirements: PlatformRequirements,
  ) {
    const { adData } = config;
    const isVideo = this.isVideoCreative(adData);

    if (isVideo) {
      if (!requirements.supportsVideo) {
        throw new Error(`Platform ${config.platform} does not support video creatives.`);
      }
      if (!adData.videoUrl) {
        throw new Error('Video creatives require a videoUrl to be provided.');
      }
    }

    if (!isVideo && !adData.imageUrl && requirements.requiredFields.includes('imageUrl')) {
      throw new Error('Image creatives require an imageUrl to be provided.');
    }
  }

  private static isVideoCreative(adData: AdData): boolean {
    if (adData.mediaType === 'video') return true;
    if (adData.mediaType === 'image') return false;
    return Boolean(adData.videoUrl);
  }

  private static parseTargetAudience(targetAudience: string): Demographics {
    // Simple parsing - in production, this would be more sophisticated
    const demographics: Demographics = {};

    if (targetAudience.includes('18-25')) demographics.ageRange = [18, 25];
    else if (targetAudience.includes('26-35')) demographics.ageRange = [26, 35];
    else if (targetAudience.includes('36-45')) demographics.ageRange = [36, 45];
    else if (targetAudience.includes('46+')) demographics.ageRange = [46, 65];

    if (targetAudience.toLowerCase().includes('male')) demographics.gender = 'MALE';
    else if (targetAudience.toLowerCase().includes('female')) demographics.gender = 'FEMALE';

    return demographics;
  }

  // Validation methods
  static validateAdForPlatform(
    platform: PlatformKey,
    adData: AdData,
  ): { valid: boolean; errors: string[] } {
    const requirements = PLATFORM_REQUIREMENTS[platform];
    const errors: string[] = [];

    // Check required fields
    for (const field of requirements.requiredFields) {
      if (!adData[field as keyof AdData]) {
        errors.push(`${field} is required for ${platform}`);
      }
    }

    // Check title length
    if (adData.title && adData.title.length > requirements.titleMaxLength) {
      errors.push(`Title too long for ${platform} (max ${requirements.titleMaxLength} characters)`);
    }

    // Check description length
    if (adData.description && adData.description.length > requirements.descriptionMaxLength) {
      errors.push(
        `Description too long for ${platform} (max ${requirements.descriptionMaxLength} characters)`,
      );
    }

    // Check image requirements
    if (
      [...requirements.requiredFields].includes('imageUrl') &&
      !this.isVideoCreative(adData) &&
      !adData.imageUrl
    ) {
      errors.push(`Image is required for ${platform}`);
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  static getPlatformPreview(platform: PlatformKey, adData: AdData) {
    const formatted = this.formatForPlatform({ platform, adData });
    const requirements = PLATFORM_REQUIREMENTS[platform];
    const lint = lintAdContent(`${adData.title} ${adData.description}`, platform);
    if (lint.violations.length) {
      logPolicyViolations(lint.violations);
    }
    const readingEase = calculateReadingEase(adData.description || '');
    const score = computeCreativeScore({
      hookStrength: adData.title ? 1 : 0,
      valueClarity: adData.description ? 1 : 0,
      visualContrast: adData.imageUrl ? 1 : 0.5,
      ctaVisibility: adData.ctaText ? 1 : 0,
      claimRisk: lint.violations.filter((v) => v.type === 'forbidden_claim').length ? 1 : 0,
      policyRisk: lint.violations.length ? 1 : 0,
      readingEase,
    });

    return {
      platform,
      formatted,
      requirements,
      preview: {
        title: this.truncateText(adData.title || '', requirements.titleMaxLength),
        description: this.truncateText(adData.description || '', requirements.descriptionMaxLength),
        imageUrl: adData.imageUrl,
        aspectRatio: requirements.imageAspectRatio,
      },
      analysis: { score: score.score, breakdown: score.breakdown, violations: lint.violations },
    };
  }
}

const PLATFORM_LABELS: Record<PlatformKey, string> = {
  google_ads: 'Google Ads',
  facebook_ads: 'Facebook Ads',
  instagram_ads: 'Instagram Ads',
  tiktok_ads: 'TikTok Ads',
  youtube_ads: 'YouTube Ads',
};

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  ctaUrl: 'Call-to-Action URL',
  imageUrl: 'Image',
  videoUrl: 'Video',
};

export function validateAdDataForPlatforms(
  adData: AdData,
  platforms: PlatformKey[],
): {
  valid: boolean;
  errors: Record<string, string[]>;
  scores: Record<string, number>;
  policyViolations: Record<string, string[]>;
} {
  const errors: Record<string, string[]> = {};
  const scores: Record<string, number> = {};
  const policyViolations: Record<string, string[]> = {};

  platforms.forEach((platform) => {
    const req = PLATFORM_REQUIREMENTS[platform];
    const platformName = PLATFORM_LABELS[platform];

    req.requiredFields.forEach((field) => {
      if (!adData[field as keyof AdData]) {
        const key = field as keyof typeof FIELD_LABELS;
        errors[field] = errors[field] || [];
        errors[field].push(`${FIELD_LABELS[key] || field} is required for ${platformName}`);
      }
    });

    if (adData.title && adData.title.length > req.titleMaxLength) {
      errors.title = errors.title || [];
      errors.title.push(`Title exceeds ${req.titleMaxLength} characters for ${platformName}`);
    }

    if (adData.description && adData.description.length > req.descriptionMaxLength) {
      errors.description = errors.description || [];
      errors.description.push(
        `Description exceeds ${req.descriptionMaxLength} characters for ${platformName}`,
      );
    }

    const hasImageUrl = req.requiredFields.some((field) => field === 'imageUrl');
    if (hasImageUrl && !adData.imageUrl) {
      errors.imageUrl = errors.imageUrl || [];
      errors.imageUrl.push(`Image is required for ${platformName}`);
    }

    const hasVideoUrl = req.requiredFields.some((field) => field === 'videoUrl');
    if (hasVideoUrl && !adData.videoUrl) {
      errors.videoUrl = errors.videoUrl || [];
      errors.videoUrl.push(`Video is required for ${platformName}`);
    }

    const lint = lintAdContent(`${adData.title} ${adData.description}`, platform);
    if (lint.violations.length) {
      errors.policy = errors.policy || [];
      lint.violations.forEach((v) => errors.policy.push(`${v.message} (${platformName})`));
      policyViolations[platform] = lint.violations.map((v) => v.message);
      logPolicyViolations(lint.violations);
    }
    const readingEase = calculateReadingEase(adData.description || '');
    const score = computeCreativeScore({
      hookStrength: adData.title ? 1 : 0,
      valueClarity: adData.description ? 1 : 0,
      visualContrast: adData.imageUrl ? 1 : 0.5,
      ctaVisibility: adData.ctaText ? 1 : 0,
      claimRisk: lint.violations.filter((v) => v.type === 'forbidden_claim').length ? 1 : 0,
      policyRisk: lint.violations.length ? 1 : 0,
      readingEase,
    });
    scores[platform] = score.score;
  });

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    scores,
    policyViolations,
  };
}

const SUPPORTED_PLACEHOLDERS = ['brand_name', 'offer', 'cta', 'cta_url'];

export function validatePlatformText(platform: PlatformKey, content: Partial<AdData>): string[] {
  const req = PLATFORM_REQUIREMENTS[platform];
  const errors: string[] = [];

  const check = (text: string | undefined, field: string, limit: number) => {
    if (!text) return;
    if (text.length > limit) errors.push(`${field} exceeds ${limit} characters for ${platform}`);
    const matches = text.match(/\{[^}]+\}/g) || [];
    matches.forEach((m) => {
      const key = m.slice(1, -1);
      if (!SUPPORTED_PLACEHOLDERS.includes(key)) {
        errors.push(`Unsupported placeholder ${m} in ${field}`);
      }
    });
  };

  check(content.title, 'title', req.titleMaxLength);
  check(content.description, 'description', req.descriptionMaxLength);
  check(content.ctaText, 'ctaText', 20);

  return errors;
}

