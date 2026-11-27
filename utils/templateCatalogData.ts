/**
 * Shared template catalog dataset and helpers that can run in both browser
 * and edge-function runtimes. This module is intentionally dependency-free
 * so Supabase edge functions can import the catalog without relying on Vite
 * path aliases or browser-only utilities.
 */

export type TemplateKey = {
  platform: string;
  objective: string;
  placement: string;
  format: string;
};

export type TemplateMediaType = 'image' | 'video' | 'mixed';

export interface TemplateEntry {
  title: string;
  description: string;
  cta: string;
  mediaType: TemplateMediaType;
  videoUrl?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  aspectRatio?: string;
  storageObjectPath?: string;
}

export interface TemplateCatalogItem {
  id: string;
  name: string;
  summary: string;
  videoPreviewUrl: string;
  key: TemplateKey;
  template: TemplateEntry;
  defaultValues: Record<string, string>;
  suggestedServices?: string[];
}

export interface TemplateAssetUrlOptions {
  /** Allows overriding the Supabase project URL (defaults to env or project ref). */
  baseUrl?: string;
}

const keyFor = ({ platform, objective, placement, format }: TemplateKey) =>
  `${platform}|${objective}|${placement}|${format}`;

export const DEFAULT_SUPABASE_URL = 'https://xwemyroexajqexwjzbby.supabase.co';
export const PUBLIC_STORAGE_PREFIX = 'storage/v1/object/public/';

declare const process: { env?: Record<string, string | undefined> } | undefined;

export const coerceSupabaseUrl = (override?: string): string => {
  const envSupabaseUrl = (() => {
    const maybeImportMeta =
      typeof import.meta !== 'undefined'
        ? (import.meta as ImportMeta & { env?: Record<string, string | undefined> })
        : undefined;
    const fromImportMeta = maybeImportMeta?.env?.VITE_SUPABASE_URL;
    const fromProcess = typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_URL : undefined;
    return fromImportMeta ?? fromProcess;
  })();
  const explicit = override ?? envSupabaseUrl;
  const baseUrl = explicit && explicit.trim().length > 0 ? explicit : DEFAULT_SUPABASE_URL;
  try {
    const normalized = new URL(baseUrl);
    normalized.pathname = normalized.pathname.replace(/\/$/, '');
    return normalized.toString().replace(/\/$/, '');
  } catch (error) {
    throw new Error(`Invalid Supabase URL provided for template catalog assets: ${String(error)}`);
  }
};

export const splitStorageObjectPath = (storageObjectPath: string) => {
  if (!storageObjectPath) {
    throw new Error('storageObjectPath must be a non-empty string');
  }
  const trimmed = storageObjectPath.replace(/^\/+/, '').trim();
  if (trimmed.length === 0) {
    throw new Error('storageObjectPath resolved to an empty value after trimming');
  }
  const segments = trimmed.split('/');
  if (segments.length < 2) {
    throw new Error(
      `storageObjectPath must include bucket and object key. Received "${storageObjectPath}"`,
    );
  }
  const [bucket, ...objectSegments] = segments;
  const objectKey = objectSegments.join('/');
  if (!bucket || !objectKey) {
    throw new Error(
      `Invalid storageObjectPath; ensure both bucket and object key are provided. Received "${storageObjectPath}"`,
    );
  }
  return { bucket, objectKey };
};

export const encodeStorageObjectPath = (storageObjectPath: string) => {
  const { bucket, objectKey } = splitStorageObjectPath(storageObjectPath);
  const encodedObject = objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${bucket}/${encodedObject}`;
};

export const buildTemplateAssetPublicUrl = (
  storageObjectPath: string,
  options?: TemplateAssetUrlOptions,
): string => {
  const baseUrl = coerceSupabaseUrl(options?.baseUrl);
  const encodedPath = encodeStorageObjectPath(storageObjectPath);
  return `${baseUrl}/${PUBLIC_STORAGE_PREFIX}${encodedPath}`;
};

const TEMPLATE_CATALOG: TemplateCatalogItem[] = [
  {
    id: 'fb-awareness-feed-video',
    name: 'Facebook Awareness Video',
    summary: 'Short lifestyle reel geared for local awareness campaigns.',
    // Use the actual storage object path to build the preview rather than a fallback sample video.
    videoPreviewUrl: buildTemplateAssetPublicUrl('templates/fb-awareness-feed-video.mp4'),
    key: { platform: 'facebook_ads', objective: 'awareness', placement: 'feed', format: 'video' },
    template: {
      title: 'Discover {brand_name}',
      description: 'Experience {offer} today and share the excitement with friends.',
      cta: '{cta}',
      mediaType: 'video',
      storageObjectPath: 'templates/fb-awareness-feed-video.mp4',
      thumbnailUrl: 'https://dummyimage.com/1280x720/0f172a/ffffff&text=Facebook+Awareness',
    },
    defaultValues: {
      brand_name: 'Adverteese',
      offer: 'our signature service bundles',
      cta: 'Learn More',
      cta_url: 'https://example.com/learn-more',
    },
    suggestedServices: ['Social Media Strategy', 'Community Outreach'],
  },
  {
    id: 'google-sales-search-text',
    name: 'Google Sales Text',
    summary: 'Direct-response search headline and description for promos.',
    // This template is text/image-only; omit the video preview to avoid showing a fallback clip.
    videoPreviewUrl: '',
    key: { platform: 'google_ads', objective: 'sales', placement: 'search', format: 'text' },
    template: {
      title: '{brand_name} - {offer}',
      description: 'Hurry-{offer} ends soon. {cta}.',
      cta: '{cta}',
      mediaType: 'image',
      thumbnailUrl: 'https://dummyimage.com/1280x720/f3f4f6/111827&text=Google+Promo',
    },
    defaultValues: {
      brand_name: 'Adverteese',
      offer: '50% off onboarding',
      cta: 'Sign Up',
      cta_url: 'https://example.com/signup',
    },
    suggestedServices: ['Digital Advertising', 'Campaign Management'],
  },
  {
    id: 'tiktok-engagement-vertical',
    name: 'TikTok Engagement Spotlight',
    summary: 'Vertical video hook designed to drive comments and shares.',
    // Build the preview URL from the storage path instead of using a fallback sample.
    videoPreviewUrl: buildTemplateAssetPublicUrl('templates/tiktok-engagement-vertical.mp4'),
    key: { platform: 'tiktok_ads', objective: 'engagement', placement: 'stories', format: 'video' },
    template: {
      title: '{brand_name} presents',
      description: 'Tap to explore {offer} crafted for creators like you.',
      cta: '{cta}',
      mediaType: 'video',
      storageObjectPath: 'templates/tiktok-engagement-vertical.mp4',
      thumbnailUrl: 'https://dummyimage.com/1080x1920/111827/ffffff&text=TikTok+Engagement',
    },
    defaultValues: {
      brand_name: 'Adverteese',
      offer: 'exclusive creator toolkits',
      cta: 'Get Started',
      cta_url: 'https://example.com/get-started',
    },
    suggestedServices: ['Creator Partnerships', 'Short-form Video'],
  },
  {
    id: 'youtube-awareness-brand-story',
    name: 'YouTube Brand Story',
    summary: 'Narrated story arc for awareness campaigns with wide aspect ratio.',
    videoPreviewUrl: buildTemplateAssetPublicUrl('ai-templates/youtube/awareness/brand-story.mp4'),
    key: { platform: 'youtube_ads', objective: 'awareness', placement: 'video', format: 'video' },
    template: {
      title: 'Meet {brand_name}',
      description: 'Discover how {brand_name} is reshaping {offer} in your community.',
      cta: '{cta}',
      mediaType: 'video',
      videoUrl: buildTemplateAssetPublicUrl('ai-templates/youtube/awareness/brand-story.mp4'),
      thumbnailUrl: buildTemplateAssetPublicUrl('ai-templates/youtube/awareness/brand-story.jpg'),
      durationSeconds: 30,
      aspectRatio: '16:9',
      storageObjectPath: 'ai-templates/youtube/awareness/brand-story.mp4',
    },
    defaultValues: {
      brand_name: 'Adverteese',
      offer: 'local business growth',
      cta: 'Watch Now',
      cta_url: 'https://example.com/watch-now',
    },
    suggestedServices: ['Video Production', 'Brand Strategy'],
  },
];

const TEMPLATE_LOOKUP_BY_KEY = new Map<string, TemplateEntry>();
const TEMPLATE_LOOKUP_BY_ID = new Map<string, TemplateCatalogItem>();

TEMPLATE_CATALOG.forEach((item) => {
  TEMPLATE_LOOKUP_BY_KEY.set(keyFor(item.key), item.template);
  TEMPLATE_LOOKUP_BY_ID.set(item.id, item);
});

export function listTemplateCatalog(): TemplateCatalogItem[] {
  return TEMPLATE_CATALOG.map((item) => ({ ...item }));
}

export function getTemplateById(id: string): TemplateCatalogItem | undefined {
  const entry = TEMPLATE_LOOKUP_BY_ID.get(id);
  return entry ? { ...entry, defaultValues: { ...entry.defaultValues } } : undefined;
}

export function getTemplate(key: TemplateKey): TemplateEntry | undefined {
  return TEMPLATE_LOOKUP_BY_KEY.get(keyFor(key));
}

export function applyTemplate(
  template: TemplateEntry,
  values: Record<string, string>,
): TemplateEntry {
  const replace = (text: string) => text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
  return {
    ...template,
    title: replace(template.title),
    description: replace(template.description),
    cta: replace(template.cta),
    videoUrl: template.videoUrl ? replace(template.videoUrl) : template.videoUrl,
    thumbnailUrl: template.thumbnailUrl ? replace(template.thumbnailUrl) : template.thumbnailUrl,
    storageObjectPath: template.storageObjectPath
      ? replace(template.storageObjectPath)
      : template.storageObjectPath,
  };
}
