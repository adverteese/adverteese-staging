// @ts-nocheck
/**
 * How it works: MediaGallery uploads images/videos to Supabase storage with per-type validations,
 * persists metadata in the `ad_images` table, and provides reorder/delete/primary controls.
 * How to run: Ensure Supabase env vars are set, then import <ImageGallery> in pages requiring media uploads.
 * Assumptions: Buckets `ad-images` and `ad-videos` exist and are public; captions/variants optional.
 * Limits: Images <= 2 MB (JPG/PNG/WebP), videos <= 25 MB (MP4/WebM); no transcoding or thumbnail extraction.
 */
import { useState, useRef } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import logger from '@/lib/logger';
import { PLATFORM_REQUIREMENTS } from '@/components/ads/PlatformAdapters';
import { Upload, X, Film, GripVertical, Loader2, Plus } from 'lucide-react';
import {
  buildMediaMetadata,
  extractMediaMetadata,
  type MediaProvenanceMetadata,
} from '@/utils/mediaMetadata';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB
const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25MB
const MAX_RETRIES = 3;
const ASPECT_RATIO_TOLERANCE = 0.03;

type AdImageRow = Database['public']['Tables']['ad_images']['Row'];

export type MediaBucket = 'ad-images' | 'ad-videos';

export type MediaKind = 'image' | 'video';

export interface ImageDimensionRule {
  key: string;
  minWidth: number;
  minHeight: number;
  aspectRatio?: number;
  aspectRatioLabel?: string;
  labels: string[];
}

const parseAspectRatio = (value?: string | null): number | undefined => {
  if (!value) {
    return undefined;
  }
  const parts = value.split(':');
  if (parts.length !== 2) {
    return undefined;
  }
  const numerator = Number.parseFloat(parts[0]);
  const denominator = Number.parseFloat(parts[1]);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return undefined;
  }
  return numerator / denominator;
};

const titleCasePlatform = (value: string): string =>
  value
    .split('_')
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');

const DEFAULT_IMAGE_DIMENSION_RULES: ImageDimensionRule[] = (() => {
  const ruleMap = new Map<string, ImageDimensionRule>();

  Object.entries(PLATFORM_REQUIREMENTS).forEach(([platformKey, requirements]) => {
    const ruleKey = `${requirements.imageMinWidth}x${requirements.imageMinHeight}-${requirements.imageAspectRatio}`;
    const label = titleCasePlatform(platformKey);
    const aspectRatio = parseAspectRatio(requirements.imageAspectRatio);

    const existing = ruleMap.get(ruleKey);
    if (existing) {
      existing.labels = Array.from(new Set([...existing.labels, label]));
      return;
    }

    ruleMap.set(ruleKey, {
      key: ruleKey,
      minWidth: requirements.imageMinWidth,
      minHeight: requirements.imageMinHeight,
      aspectRatio: aspectRatio ?? undefined,
      aspectRatioLabel: requirements.imageAspectRatio || undefined,
      labels: [label],
    });
  });

  return Array.from(ruleMap.values());
})();

const loadImageFromObjectUrl = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      reject(new Error('Object URL API not available.'));
      return;
    }

    const image = new window.Image();
    let objectUrl: string | null = null;

    try {
      objectUrl = URL.createObjectURL(file);
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Unable to create object URL.'));
      return;
    }

    image.onload = () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      resolve(image);
    };

    image.onerror = () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      reject(new Error('Unable to load image via object URL.'));
    };

    image.src = objectUrl;
  });

const loadImageFromDataUrl = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('FileReader API not available for image processing.'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Unable to read file contents for image processing.'));
        return;
      }
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Unable to load image via data URL.'));
      image.src = reader.result;
    };

    reader.onerror = () => {
      reject(new Error('Failed to read file for image processing.'));
    };

    reader.readAsDataURL(file);
  });

const loadImageElement = async (file: File): Promise<HTMLImageElement> => {
  try {
    return await loadImageFromObjectUrl(file);
  } catch (objectUrlError) {
    logger.debug('Falling back to FileReader for image load.', { error: objectUrlError });
    return loadImageFromDataUrl(file);
  }
};

const determineOutputMimeCandidates = (inputType: string): string[] => {
  const normalized = inputType.toLowerCase();
  if (normalized === 'image/webp') {
    return ['image/webp', 'image/jpeg'];
  }
  if (normalized === 'image/png') {
    return ['image/png', 'image/webp', 'image/jpeg'];
  }
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') {
    return ['image/jpeg', 'image/webp'];
  }
  return ['image/jpeg', 'image/webp'];
};

const MIME_EXTENSION_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const RESIZE_QUALITY_STEPS = [0.92, 0.85, 0.75, 0.65, 0.55, 0.4];

const readImageDimensions = async (file: File): Promise<{ width: number; height: number }> => {
  const image = await loadImageElement(file);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) {
    throw new Error('Unable to determine image dimensions.');
  }
  return { width, height };
};

const greatestCommonDivisor = (a: number, b: number): number => {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x || 1;
};

const toAspectRatioLabel = (width?: number, height?: number): string | undefined => {
  if (!width || !height) return undefined;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return undefined;
  if (width <= 0 || height <= 0) return undefined;
  const divisor = greatestCommonDivisor(width, height);
  const ratioWidth = Math.max(1, Math.round(width / divisor));
  const ratioHeight = Math.max(1, Math.round(height / divisor));
  return `${ratioWidth}:${ratioHeight}`;
};

const readVideoMetadata = async (
  file: File,
): Promise<{ width: number; height: number; durationSeconds?: number; aspectRatio?: string }> =>
  await new Promise((resolve, reject) => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      reject(new Error('Object URL API not available for video metadata.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.src = objectUrl;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute('src');
      try {
        video.load();
      } catch {
        // Ignore cleanup errors from browsers that restrict load calls.
      }
    };

    const onLoadedMetadata = () => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      const duration = Number.isFinite(video.duration) ? video.duration : undefined;
      cleanup();
      if (!width || !height) {
        reject(new Error('Unable to determine video dimensions.'));
        return;
      }
      resolve({
        width,
        height,
        durationSeconds: duration,
        aspectRatio: toAspectRatioLabel(width, height),
      });
    };

    const onError = () => {
      cleanup();
      reject(new Error('Unable to load video metadata.'));
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata, { once: true });
    video.addEventListener('error', onError, { once: true });
  });

const selectClosestDimensionRule = (
  width: number,
  height: number,
  rules: ImageDimensionRule[],
): ImageDimensionRule | null => {
  if (!rules.length) {
    return null;
  }

  const actualRatio = width / height;
  let bestRule: ImageDimensionRule | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const rule of rules) {
    const ratio = rule.aspectRatio ?? actualRatio;
    const ratioDelta = Math.abs(actualRatio - ratio);
    const widthPenalty = width < rule.minWidth ? (rule.minWidth - width) / rule.minWidth : 0;
    const heightPenalty = height < rule.minHeight ? (rule.minHeight - height) / rule.minHeight : 0;
    const score = ratioDelta * 10 + widthPenalty + heightPenalty;

    if (score < bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  return bestRule ?? rules[0];
};

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> =>
  new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Failed to create blob from canvas.'));
          return;
        }
        resolve(blob);
      }, type, quality);
      return;
    }

    const dataUrl = canvas.toDataURL(type, quality);
    const base64 = dataUrl.split(',')[1];
    if (!base64) {
      reject(new Error('Failed to create data URL for canvas.'));
      return;
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    resolve(new Blob([bytes], { type }));
  });

const resizeImageToRule = async (file: File, rule: ImageDimensionRule): Promise<File> => {
  if (typeof document === 'undefined') {
    throw new Error('Image resizing is not supported in this environment.');
  }

  const image = await loadImageElement(file);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;

  if (!sourceWidth || !sourceHeight) {
    throw new Error('Unable to determine original image dimensions.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = rule.minWidth;
  canvas.height = rule.minHeight;
  const context = canvas.getContext('2d');

  if (!context) {
    throw new Error('Unable to access drawing context for resizing.');
  }

  const scale = Math.max(canvas.width / sourceWidth, canvas.height / sourceHeight);
  const scaledWidth = sourceWidth * scale;
  const scaledHeight = sourceHeight * scale;
  const dx = (canvas.width - scaledWidth) / 2;
  const dy = (canvas.height - scaledHeight) / 2;

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, dx, dy, scaledWidth, scaledHeight);

  const outputMimeCandidates = determineOutputMimeCandidates(file.type);
  let lastError: Error | null = null;

  for (const mimeType of outputMimeCandidates) {
    const qualitySteps = mimeType === 'image/png' ? [undefined] : RESIZE_QUALITY_STEPS;
    for (const quality of qualitySteps) {
      try {
        const blob = await canvasToBlob(canvas, mimeType, quality);
        if (blob.size > MAX_IMAGE_BYTES) {
          lastError = new Error('Resized image exceeds maximum size.');
          continue;
        }

        const originalExtensionMatch = file.name.match(/(\.[a-z0-9]+)$/i);
        const defaultExtension = MIME_EXTENSION_MAP[mimeType] ?? '.jpg';
        const extension = originalExtensionMatch?.[1] ?? defaultExtension;
        const baseName = originalExtensionMatch
          ? file.name.slice(0, -originalExtensionMatch[1].length)
          : file.name;
        const resizedFileName = `${baseName}-${rule.minWidth}x${rule.minHeight}${extension}`;

        return new File([blob], resizedFileName, { type: mimeType, lastModified: Date.now() });
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
      }
    }
  }

  throw lastError ?? new Error('Unable to produce resized image within size limits.');
};

const formatDimensionRule = (rule: ImageDimensionRule): string => {
  const ratio = rule.aspectRatioLabel ?? (rule.aspectRatio ? `${rule.aspectRatio.toFixed(2)}:1` : '');
  const platforms = rule.labels.join(', ');
  const ratioPart = ratio ? ` (${ratio})` : '';
  const platformPart = platforms ? ` – ${platforms}` : '';
  return `${rule.minWidth}x${rule.minHeight}${ratioPart}${platformPart}`;
};

const matchesDimensionRule = (
  rule: ImageDimensionRule,
  width: number,
  height: number,
  tolerance: number,
): boolean => {
  if (width < rule.minWidth || height < rule.minHeight) {
    return false;
  }
  if (!rule.aspectRatio) {
    return true;
  }
  const actualRatio = width / height;
  const expectedRatio = rule.aspectRatio;
  return Math.abs(actualRatio - expectedRatio) <= Math.max(expectedRatio, 1) * tolerance;
};

const inferMediaKind = (item: Partial<GalleryMedia> & { media_type?: string }): MediaKind => {
  const normalizeType = (value?: string | null) => value?.toLowerCase().trim() ?? '';

  const explicitType = normalizeType(item.type);
  if (explicitType === 'video') return 'video';
  if (explicitType === 'image') return 'image';

  const mediaType = normalizeType(item.media_type);
  if (mediaType.includes('video')) return 'video';
  if (mediaType.includes('image')) return 'image';

  if (typeof item.mime_type === 'string' && item.mime_type.toLowerCase().startsWith('video/')) {
    return 'video';
  }

  if (item.bucket === 'ad-videos') {
    return 'video';
  }

  const url = item.url ?? item.image_url ?? '';
  if (url) {
    try {
      const parsed = new URL(url);
      if (/\.(mp4|webm)$/iu.test(parsed.pathname)) {
        return 'video';
      }
    } catch {
      if (/\.(mp4|webm)(?:$|\?)/iu.test(url)) {
        return 'video';
      }
    }
  }

  return 'image';
};

const toBoolean = (value: unknown): boolean => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === 'true' || normalized === '1';
  }
  if (typeof value === 'number') {
    return value !== 0;
  }
  return false;
};

export const normalizeGalleryMedia = (
  items: ReadonlyArray<Partial<GalleryMedia>>,
): GalleryMedia[] => {
  const prepared = items
    .map((item, index) => {
      const url = item.url ?? item.image_url ?? '';
      if (!url) {
        return null;
      }

      const rawMediaType = (item as Partial<GalleryMedia> & { media_type?: string }).media_type;
      const mediaKind = inferMediaKind({
        ...item,
        media_type: rawMediaType,
      });
      const displayOrder =
        typeof item.display_order === 'number' && Number.isFinite(item.display_order)
          ? item.display_order
          : index;
      const bucket = (item.bucket ??
        (item as Partial<GalleryMedia> & { bucket?: MediaBucket }).bucket ??
        (mediaKind === 'video' ? 'ad-videos' : 'ad-images')) as MediaBucket;
      const rawFileSize = (item as Partial<GalleryMedia> & { file_size?: number }).file_size;
      const mimeTypeCandidate =
        item.mime_type ??
        (typeof rawMediaType === 'string' && rawMediaType.includes('/') ? rawMediaType : undefined);

      const rawIsPrimary =
        (item as { is_primary?: unknown }).is_primary ??
        (item as { isPrimary?: unknown }).isPrimary ??
        item.is_primary;

      const rawMetadata =
        (item as { metadata?: Record<string, unknown> | null }).metadata ?? undefined;
      const derivedMetadata = extractMediaMetadata(rawMetadata, item);
      const normalizedMetadata = buildMediaMetadata({
        metadata: rawMetadata,
        ...derivedMetadata,
      });

      return {
        ...item,
        id: item.id,
        url,
        image_url: item.image_url ?? url,
        display_order: displayOrder,
        is_primary: toBoolean(rawIsPrimary),
        type: mediaKind,
        bucket,
        mime_type: mimeTypeCandidate ?? undefined,
        size_bytes: item.size_bytes ?? rawFileSize ?? undefined,
        caption: item.caption ?? undefined,
        variant: item.variant ?? undefined,
        media_type: mediaKind,
        metadata: normalizedMetadata,
        templateId: derivedMetadata.templateId,
        templateAssetId: derivedMetadata.templateAssetId,
        source: derivedMetadata.source,
        provider: derivedMetadata.provider,
        thumbnailUrl: derivedMetadata.thumbnailUrl,
        width: derivedMetadata.width,
        height: derivedMetadata.height,
        aspectRatio: derivedMetadata.aspectRatio,
        durationSeconds: derivedMetadata.durationSeconds,
        prompt: derivedMetadata.prompt,
      } as GalleryMedia;
    })
    .filter((item): item is GalleryMedia => item !== null);

  const sorted = [...prepared].sort((a, b) => a.display_order - b.display_order);

  let primarySet = false;
  const normalized = sorted.map((item, index) => {
    const shouldBePrimary =
      (item.is_primary && !primarySet) || (!primarySet && index === 0);
    if (shouldBePrimary) {
      primarySet = true;
    }
    return {
      ...item,
      display_order: index,
      is_primary: shouldBePrimary,
    };
  });

  return normalized;
};

export interface GalleryMedia extends MediaProvenanceMetadata {
  id?: string;
  url: string;
  image_url?: string; // Legacy compatibility with existing callers/DB schema
  display_order: number;
  is_primary: boolean;
  type: MediaKind;
  bucket: MediaBucket;
  mime_type?: string;
  size_bytes?: number;
  caption?: string;
  variant?: string;
  media_type?: string;
  metadata?: Record<string, unknown> | null;
}

interface MediaGalleryProps {
  adId?: string;
  media?: GalleryMedia[];
  images?: GalleryMedia[];
  onMediaChange?: (media: GalleryMedia[]) => void;
  onImagesChange?: (media: GalleryMedia[]) => void;
  maxMedia?: number;
  maxImages?: number;
  className?: string;
  captionBgColor?: string;
  imageDimensionRules?: ImageDimensionRule[];
  aspectRatioTolerance?: number;
}

const getLuminance = (hex: string) => {
  const rgb = hex
    .replace('#', '')
    .match(/.{1,2}/g)
    ?.map((c) => parseInt(c, 16) / 255) || [0, 0, 0];
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const getContrastRatio = (hex1: string, hex2: string) => {
  const l1 = getLuminance(hex1) + 0.05;
  const l2 = getLuminance(hex2) + 0.05;
  return l1 > l2 ? l1 / l2 : l2 / l1;
};

const getAccessibleTextColor = (bg: string) => {
  const white = getContrastRatio(bg, '#ffffff');
  const black = getContrastRatio(bg, '#000000');
  if (white >= 4.5 || white > black) return '#ffffff';
  return '#000000';
};

type ValidationSuccess = {
  valid: true;
  mediaType: MediaKind;
  bucket: MediaBucket;
  processedFile?: File;
  width?: number;
  height?: number;
  aspectRatio?: string;
  durationSeconds?: number;
};

type ValidationFailure = {
  valid: false;
};

type ValidationResult = ValidationSuccess | ValidationFailure;

const describeLimits = () =>
  `Supports JPG, PNG, WebP up to ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB and MP4/WebM up to ${Math.round(
    MAX_VIDEO_BYTES / 1024 / 1024,
  )}MB.`;

export const ImageGallery = ({
  adId,
  media,
  images,
  onMediaChange,
  onImagesChange,
  maxMedia = 5,
  maxImages,
  className,
  captionBgColor = '#000000',
  imageDimensionRules,
  aspectRatioTolerance,
}: MediaGalleryProps) => {
  const resolvedMedia = media ?? images ?? [];
  const limit = typeof maxImages === 'number' ? maxImages : (maxMedia ?? 5);
  const emitChange = (next: GalleryMedia[]) => {
    onMediaChange?.(next);
    onImagesChange?.(next);
  };
  const sanitizedMedia = normalizeGalleryMedia(resolvedMedia);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadStats, setUploadStats] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { user } = useAuth();
  const uploadPercent =
    uploadStats.total > 0 ? Math.round((uploadStats.completed / uploadStats.total) * 100) : 0;
  const dimensionRules =
    imageDimensionRules && imageDimensionRules.length > 0
      ? imageDimensionRules
      : DEFAULT_IMAGE_DIMENSION_RULES;
  const effectiveAspectTolerance = aspectRatioTolerance ?? ASPECT_RATIO_TOLERANCE;

  const validateFile = async (file: File): Promise<ValidationResult> => {
    if (file.type.startsWith('image/')) {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        toast({
          title: 'Unsupported image type',
          description: 'Only JPG, PNG, and WebP images are allowed.',
          variant: 'destructive',
        });
        return { valid: false };
      }
      if (file.size > MAX_IMAGE_BYTES) {
        toast({
          title: 'Image too large',
          description: 'Please upload images smaller than 2MB.',
          variant: 'destructive',
        });
        return { valid: false };
      }
      let processedImage: File | undefined;
      let resolvedWidth: number | undefined;
      let resolvedHeight: number | undefined;
      if (dimensionRules.length > 0) {
        try {
          const { width, height } = await readImageDimensions(file);
          resolvedWidth = width;
          resolvedHeight = height;
          const matchesRule = dimensionRules.some((rule) =>
            matchesDimensionRule(rule, width, height, effectiveAspectTolerance),
          );
          if (!matchesRule) {
            const resizeRule =
              selectClosestDimensionRule(width, height, dimensionRules) ?? dimensionRules[0];
            try {
              toast({
                title: 'Resizing image',
                description: `Optimizing to ${formatDimensionRule(resizeRule)}...`,
              });
              const resized = await resizeImageToRule(file, resizeRule);
              if (resized.size > MAX_IMAGE_BYTES) {
                throw new Error('Resized image exceeds maximum size.');
              }
              const resizedDimensions = await readImageDimensions(resized);
              resolvedWidth = resizedDimensions.width;
              resolvedHeight = resizedDimensions.height;
              const resizedMatches = matchesDimensionRule(
                resizeRule,
                resizedDimensions.width,
                resizedDimensions.height,
                effectiveAspectTolerance,
              );
              if (!resizedMatches) {
                throw new Error('Resized image does not satisfy target rule.');
              }
              processedImage = resized;
              toast({
                title: 'Image resized',
                description: `Adjusted to ${formatDimensionRule(resizeRule)}.`,
              });
            } catch (resizeError) {
              logger.error('Failed to resize image to required dimensions', { error: resizeError });
              toast({
                title: 'Image resizing failed',
                description: `We could not resize your image automatically. Supported sizes include: ${dimensionRules
                  .map((rule) => formatDimensionRule(rule))
                  .join('; ')}.`,
                variant: 'destructive',
              });
              return { valid: false };
            }
          }
        } catch (error) {
          logger.error('Failed to inspect image dimensions', { error });
          toast({
            title: 'Image processing failed',
            description: 'Could not read image dimensions. Please try a different file.',
            variant: 'destructive',
          });
          return { valid: false };
        }
      }
      const fileForMetadata = processedImage ?? file;
      if (!resolvedWidth || !resolvedHeight) {
        try {
          const dimensions = await readImageDimensions(fileForMetadata);
          resolvedWidth = dimensions.width;
          resolvedHeight = dimensions.height;
        } catch (error) {
          logger.warn('Failed to capture uploaded image dimensions', { error });
        }
      }

      return {
        valid: true,
        mediaType: 'image',
        bucket: 'ad-images',
        processedFile: processedImage,
        width: resolvedWidth,
        height: resolvedHeight,
        aspectRatio: toAspectRatioLabel(resolvedWidth, resolvedHeight),
      };
    }

    if (file.type.startsWith('video/')) {
      if (!ALLOWED_VIDEO_TYPES.has(file.type)) {
        toast({
          title: 'Unsupported video type',
          description: 'Only MP4 and WebM videos are allowed.',
          variant: 'destructive',
        });
        return { valid: false };
      }
      if (file.size > MAX_VIDEO_BYTES) {
        toast({
          title: 'Video too large',
          description: 'Please upload videos smaller than 25MB.',
          variant: 'destructive',
        });
        return { valid: false };
      }
      let videoMetadata:
        | { width: number; height: number; durationSeconds?: number; aspectRatio?: string }
        | undefined;
      try {
        videoMetadata = await readVideoMetadata(file);
      } catch (error) {
        logger.warn('Failed to capture uploaded video metadata', { error });
      }

      return {
        valid: true,
        mediaType: 'video',
        bucket: 'ad-videos',
        width: videoMetadata?.width,
        height: videoMetadata?.height,
        aspectRatio: videoMetadata?.aspectRatio,
        durationSeconds: videoMetadata?.durationSeconds,
      };
    }

    toast({
      title: 'Invalid file type',
      description: 'Only image or video files are supported.',
      variant: 'destructive',
    });
    return { valid: false };
  };

  const uploadMedia = async (
    file: File,
    validation: ValidationSuccess,
    attempt = 0,
  ): Promise<{ url: string; bucket: MediaBucket } | null> => {
    try {
      if (!user) {
        toast({
          title: 'Authentication required',
          description: 'You must be logged in to upload media.',
          variant: 'destructive',
        });
        return null;
      }

      const sanitizedName = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const path = `${user.id}/${Date.now()}-${sanitizedName}`;

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      let session = sessionData.session;

      if (sessionError || !session) {
        logger.debug('Session invalid, attempting refresh');
        const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
        if (refreshError || !refreshed.session) {
          if (attempt + 1 < MAX_RETRIES) {
            await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
            return uploadMedia(file, validation, attempt + 1);
          }
          throw new Error('Session expired. Please refresh the page and try again.');
        }
        session = refreshed.session;
      }

      if (!session) {
        throw new Error('Unable to establish session. Please log in again.');
      }

      const { bucket } = validation;

      const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, {
        cacheControl: '3600',
        upsert: true,
      });

      if (uploadError) {
        if (attempt + 1 < MAX_RETRIES && uploadError.message?.includes('refresh_token')) {
          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
          return uploadMedia(file, validation, attempt + 1);
        }
        throw uploadError;
      }

      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(path);
      return { url: urlData.publicUrl, bucket };
    } catch (error) {
      logger.error('Error uploading media', { error });

      const message = error instanceof Error ? error.message : String(error);
      toast({
        title: 'Upload failed',
        description: message || 'Failed to upload media. Please try again.',
        variant: 'destructive',
      });
      return null;
    }
  };

  const persistMediaBatch = async (items: GalleryMedia[]): Promise<AdImageRow[] | null> => {
    if (!adId || items.length === 0) {
      return null;
    }

    try {
      const { data, error } = await supabase
        .from('ad_images')
        .insert(
          items.map((item) => ({
            ad_id: adId,
            image_url: item.url,
            display_order: item.display_order,
            is_primary: item.is_primary,
            media_type: item.type,
            bucket: item.bucket,
            mime_type: item.mime_type ?? null,
            file_size: item.size_bytes ?? null,
            metadata: buildMediaMetadata(item),
          })),
        )
        .select();

      if (error) {
        throw error;
      }

      return data as AdImageRow[];
    } catch (error) {
      logger.error('Error saving media to database', error);
      toast({
        title: 'Save error',
        description: 'Media uploaded but failed to save metadata.',
        variant: 'destructive',
      });
      return null;
    }
  };

  const handleFiles = async (files: FileList) => {
    if (!user) {
      toast({
        title: 'Authentication required',
        description: 'You must be logged in to upload media.',
        variant: 'destructive',
      });
      return;
    }

    if (sanitizedMedia.length + files.length > limit) {
      toast({
        title: 'Too many items',
        description: `You can only upload up to ${limit} media items.`,
        variant: 'destructive',
      });
      return;
    }

    setUploading(true);
    setUploadStats({ completed: 0, total: files.length });
    const newMedia: GalleryMedia[] = [];
    let uploadErrors = 0;
    let processed = 0;

    for (let i = 0; i < files.length; i += 1) {
      const originalFile = files[i];
      const validation = await validateFile(originalFile);
      if (!validation.valid) {
        uploadErrors += 1;
        processed += 1;
        setUploadStats({ completed: processed, total: files.length });
        continue;
      }

      const preparedFile = validation.processedFile ?? originalFile;
      const uploadResult = await uploadMedia(preparedFile, validation);
      if (uploadResult) {
        const { mediaType } = validation;
        newMedia.push({
          url: uploadResult.url,
          image_url: uploadResult.url,
          display_order: sanitizedMedia.length + newMedia.length,
          is_primary: sanitizedMedia.length === 0 && newMedia.length === 0,
          type: mediaType,
          bucket: uploadResult.bucket,
          mime_type: preparedFile.type,
          size_bytes: preparedFile.size,
          width: validation.width,
          height: validation.height,
          aspectRatio: validation.aspectRatio,
          durationSeconds: validation.durationSeconds,
        });
      } else {
        uploadErrors += 1;
      }
      processed += 1;
      setUploadStats({ completed: processed, total: files.length });
    }


    if (newMedia.length > 0) {
      const updatedMedia = [...sanitizedMedia, ...newMedia];
      emitChange(updatedMedia);

      const persistedRows = await persistMediaBatch(newMedia);
      if (persistedRows && persistedRows.length > 0) {
        const sortedPersisted = [...persistedRows].sort(
          (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0),
        );
        const reconciled = updatedMedia.map((item, idx) => {
          if (idx < sanitizedMedia.length) {
            return item;
          }
          const persisted = sortedPersisted[idx - sanitizedMedia.length];
          return {
            ...item,
            id: persisted.id,
            image_url: persisted.image_url,
          };
        });
        emitChange(reconciled);
      }

      toast({
        title: 'Success',
        description: `${newMedia.length} item(s) uploaded successfully${
          uploadErrors > 0 ? `. ${uploadErrors} failed.` : '.'
        }`,
      });
    } else if (uploadErrors > 0) {
      toast({
        title: 'Upload failed',
        description: 'All uploads failed. Please check your files and try again.',
        variant: 'destructive',
      });
    }

    setUploading(false);
    setUploadStats({ completed: 0, total: 0 });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      void handleFiles(files);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void handleFiles(files);
    }
  };

  const removeMedia = async (index: number) => {
    const mediaToRemove = sanitizedMedia[index];
    const updatedMedia = sanitizedMedia.filter((_, i) => i !== index);

    const reordered = updatedMedia.map((item, i) => ({
      ...item,
      display_order: i,
      is_primary: i === 0,
    }));

    emitChange(reordered);

    if (!adId) {
      return;
    }

    try {
      if (mediaToRemove.id) {
        const { error } = await supabase.from('ad_images').delete().eq('id', mediaToRemove.id);
        if (error) throw error;
      }

      const newPrimary = reordered[0];
      if (newPrimary?.id) {
        const { error } = await supabase
          .from('ad_images')
          .update({ is_primary: true })
          .eq('id', newPrimary.id);
        if (error) throw error;
      }
    } catch (error) {
      logger.error('Error removing media', error);
      toast({
        title: 'Remove error',
        description: 'Media removed from gallery but may still exist in the database.',
        variant: 'destructive',
      });
    }
  };

  const setPrimaryMedia = async (index: number) => {
    if (index < 0 || index >= sanitizedMedia.length) {
      return;
    }

    const selected = sanitizedMedia[index];
    const others = sanitizedMedia.filter((_, i) => i !== index);
    const reordered = [selected, ...others].map((item, order) => ({
      ...item,
      display_order: order,
      is_primary: order === 0,
    }));

    emitChange(reordered);

    if (!adId) {
      return;
    }

    try {
      await supabase.from('ad_images').update({ is_primary: false }).eq('ad_id', adId);
      await Promise.all(
        reordered.map((item) => {
          if (!item.id) {
            return Promise.resolve();
          }
          const updates: Partial<AdImageRow> = {
            is_primary: item.is_primary,
            display_order: item.display_order,
          };
          return supabase.from('ad_images').update(updates).eq('id', item.id);
        }),
      );
    } catch (error) {
      logger.error('Error updating primary media', error);
      toast({
        title: 'Update error',
        description: 'Failed to update primary media in the database.',
        variant: 'destructive',
      });
    }
  };

  const reorderMedia = async (fromIndex: number, toIndex: number) => {
    const updatedMedia = [...sanitizedMedia];
    const [removed] = updatedMedia.splice(fromIndex, 1);
    updatedMedia.splice(toIndex, 0, removed);

    const reordered = updatedMedia.map((item, i) => ({
      ...item,
      display_order: i,
    }));

    emitChange(reordered);

    if (!adId) {
      return;
    }

    try {
      for (const item of reordered) {
        if (item.id) {
          await supabase
            .from('ad_images')
            .update({ display_order: item.display_order })
            .eq('id', item.id);
        }
      }
    } catch (error) {
      logger.error('Error reordering media', error);
      toast({
        title: 'Reorder error',
        description: 'Failed to save new media order.',
        variant: 'destructive',
      });
    }
  };

  const renderMediaPreview = (item: GalleryMedia, index: number) => {
    if (item.type === 'video') {
      return (
        <video
          data-testid={`media-video-${index}`}
          src={item.url}
          controls
          playsInline
          preload="metadata"
          crossOrigin="anonymous"
          className="w-full h-full object-cover"
        />
      );
    }

    return (
      <Image unoptimized width={1200} height={800}
        data-testid={`media-image-${index}`}
        src={item.url}
        alt={`Gallery media ${index + 1}`}
        className="w-full h-full object-cover"
      />
    );
  };

  return (
    <div className={className}>
      <div className="space-y-4">
        {sanitizedMedia.length < limit && (
          <Card
            className={`border-2 border-dashed transition-colors ${
              dragOver ? 'border-primary bg-primary/5' : 'border-muted-foreground/25'
            }`}
            onDrop={handleDrop}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
          >
            <CardContent className="p-6">
              <div className="text-center">
                <Upload className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                <div className="space-y-2">
                  <p className="text-sm font-medium">
                    Drag and drop media here, or click to browse
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {describeLimits()} Maximum {limit} items.
                  </p>
                  {uploading && uploadStats.total > 0 && (
                    <p className="text-xs font-medium text-primary">
                      Uploading {uploadStats.completed}/{uploadStats.total} ({uploadPercent}%)
                    </p>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="mt-4"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Uploading...
                      </>
                    ) : (
                      <>
                        <Plus className="mr-2 h-4 w-4" /> Browse Files
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {sanitizedMedia.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {sanitizedMedia.map((item, index) => (
              <Card
                key={`${item.id ?? item.url}-${index}`}
                className="group relative overflow-hidden"
              >
                <CardContent className="p-0">
                  <div className="aspect-square relative">
                    {renderMediaPreview(item, index)}

                    {item.caption && (
                      <div
                        className="absolute bottom-0 w-full px-2 py-1 text-center text-sm"
                        style={{
                          backgroundColor: captionBgColor,
                          color: getAccessibleTextColor(captionBgColor),
                        }}
                      >
                        {item.caption}
                      </div>
                    )}
                    {item.variant && (
                      <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-1 py-0.5 rounded">
                        {item.variant}
                      </div>
                    )}

                    {item.type === 'video' && (
                      <div className="absolute top-2 left-2 bg-black/70 text-white text-xs px-2 py-1 rounded inline-flex items-center gap-1">
                        <Film className="h-3 w-3" /> Video
                      </div>
                    )}

                    {item.is_primary && (
                      <div className="absolute top-2 right-2 bg-primary text-primary-foreground text-xs px-2 py-1 rounded">
                        Primary
                      </div>
                    )}

                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      {!item.is_primary && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void setPrimaryMedia(index)}
                          className="text-xs"
                        >
                          Set Primary
                        </Button>
                      )}
                      <Button size="sm" variant="destructive" onClick={() => void removeMedia(index)}>
                        <X className="h-3 w-3" />
                      </Button>
                    </div>

                    <div
                      className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity cursor-move p-1 bg-black/50 rounded"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', index.toString());
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromIndex = Number(e.dataTransfer.getData('text/plain'));
                        if (!Number.isNaN(fromIndex)) {
                          void reorderMedia(fromIndex, index);
                        }
                      }}
                    >
                      <GripVertical className="h-3 w-3 text-white" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={[...ALLOWED_IMAGE_TYPES, ...ALLOWED_VIDEO_TYPES].join(',')}
          onChange={handleFileInput}
          className="hidden"
        />

        <div className="text-xs text-muted-foreground">
          {sanitizedMedia.length > 0 && (
            <p>
              {sanitizedMedia.length} of {limit} item(s) uploaded.
              {sanitizedMedia.length > 1 && ' Drag items to reorder them.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

