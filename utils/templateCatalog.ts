/**
 * How it works: Provides a typed, in-memory catalog of ad templates with metadata
 * that downstream features can use to prefill forms, surface previews, and track
 * provenance for saved ads. AI-generated media assets are stored in the
 * `ai-templates` bucket within Supabase Storage. The objects are marked public so
 * downstream consumers can build deterministic preview URLs, while signed URL
 * helpers are available for private deployments.
 * How to run: Import the helper functions (e.g. listTemplateCatalog, getTemplate)
 * from this module. No runtime setup is required because the catalog is static.
 * Assumptions: Video preview URLs are derived from Supabase storage paths using
 * VITE_SUPABASE_URL or the baked-in project reference. The Supabase schema
 * includes an optional ads.template_id column for persistence.
 * Limits: Catalog is static at build time; clients must deploy to refresh data.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../integrations/supabase/client';
import logger from '../lib/logger';
import { env } from '@/lib/env';
import {
  applyTemplate as applyTemplateInternal,
  buildTemplateAssetPublicUrl,
  getTemplate as getTemplateInternal,
  getTemplateById as getTemplateByIdInternal,
  listTemplateCatalog as listTemplateCatalogInternal,
  splitStorageObjectPath,
} from './templateCatalogData';

/**
 * Describes a media asset associated with a template. The `source` is always
 * `template` because these assets originate from the template catalog. The
 * `id` is unique per asset and includes the template ID as a prefix for
 * namespacing.
 */
export interface TemplateMediaAsset {
  id: string;
  type: 'video' | 'image';
  url: string;
  source: 'template';
  title?: string;
}

/**
 * Options passed to `createTemplateAssetSignedUrl` to control signed URL
 * behaviour. The expiry defaults to 1 hour if omitted.
 */
export interface TemplateSignedUrlOptions {
  expiresInSeconds?: number;
}

/**
 * Creates a signed URL for a given storage object path. This helper delegates
 * to `splitStorageObjectPath` to determine the correct bucket and object key.
 *
 * @param client The Supabase client; only the `storage` subclient is needed.
 * @param storageObjectPath A path of the form `bucket/objectKey`. If the
 *        bucket prefix is omitted, the default template media bucket will be used.
 * @param options Optional options controlling the signed URL expiry.
 * @returns A signed URL pointing at the requested object.
 * @throws If Supabase returns an error or no signed URL is returned.
 */
export const createTemplateAssetSignedUrl = async (
  client: Pick<SupabaseClient, 'storage'>,
  storageObjectPath: string,
  options?: TemplateSignedUrlOptions,
): Promise<string> => {
  const { bucket, objectKey } = splitStorageObjectPath(storageObjectPath);
  const expiresIn = options?.expiresInSeconds ?? 3600;
  if (expiresIn <= 0) {
    throw new Error('expiresInSeconds must be greater than zero');
  }
  const response = await client.storage.from(bucket).createSignedUrl(objectKey, expiresIn);
  if (response.error) {
    throw new Error(
      `Unable to create signed URL for ${storageObjectPath}: ${response.error.message}`,
    );
  }
  if (!response.data?.signedUrl) {
    throw new Error(`Supabase did not return a signed URL for ${storageObjectPath}`);
  }
  return response.data.signedUrl;
};

/**
 * Enumerates the possible sources of resolved template media. If media could not
 * be resolved from storage, `source` will be `null` and `errorMessage`
 * populated.
 */
export type TemplateMediaResolutionSource =
  | 'storage'
  | 'templateVideoUrl'
  | 'preview'
  | 'thumbnail'
  | null;

/**
 * The result of requesting media assets for a template. Includes zero or more
 * `assets`, a `source` indicating how they were resolved, and optionally an
 * `errorMessage` describing why assets could not be resolved.
 */
export interface TemplateMediaFetchResult {
  assets: TemplateMediaAsset[];
  source: TemplateMediaResolutionSource;
  errorMessage?: string;
}

// Default settings for template media buckets and signed URLs. These values can
// be overridden via environment variables (VITE_SUPABASE_TEMPLATE_MEDIA_BUCKET,
// VITE_SUPABASE_TEMPLATE_SIGNED_URL_EXPIRY_SECONDS).
const DEFAULT_TEMPLATE_MEDIA_BUCKET = 'template-media';
const DEFAULT_SIGNED_URL_EXPIRY_SECONDS = 600;

const templateMediaCache = new Map<string, TemplateMediaFetchResult>();

const resolveEnvNumber = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const templateMediaBucket =
  env.TEMPLATE_MEDIA_BUCKET || DEFAULT_TEMPLATE_MEDIA_BUCKET;

const templateMediaSignedUrlExpirySeconds = resolveEnvNumber(
  env.TEMPLATE_SIGNED_URL_EXPIRY_SECONDS,
  DEFAULT_SIGNED_URL_EXPIRY_SECONDS,
);

/**
 * Fetches media assets for a given template ID. It first checks the in-memory
 * cache and returns cached results if available. Otherwise, it attempts to
 * resolve the media asset according to the `storageObjectPath` defined in the
 * catalog. The helper gracefully falls back to returning a thumbnail (if
 * available) and logs any errors encountered when creating signed URLs.
 *
 * This function has been updated to correctly handle storage object paths that
 * include a bucket prefix. Previously, the path was passed directly to
 * `supabase.storage.from(templateMediaBucket).createSignedUrl(...)`, which
 * assumes that all objects live inside the `templateMediaBucket`. When
 * `storageObjectPath` already contains a bucket (e.g. `templates/video.mp4`),
 * Supabase interpreted the entire string as the object key within
 * `templateMediaBucket`, leading to “Object not found” errors and fallback
 * behaviour. Now we use `splitStorageObjectPath` to extract the bucket and
 * object key; if the bucket differs from `templateMediaBucket` we respect it,
 * ensuring media from other buckets can be resolved.
 */
export async function getTemplateMediaAssets(id: string): Promise<TemplateMediaFetchResult> {
  if (!id) {
    throw new Error('A template ID is required to resolve media assets.');
  }

  const cached = templateMediaCache.get(id);
  if (cached) {
    return cached;
  }

  const entry = getTemplateByIdInternal(id);
  if (!entry) {
    throw new Error(`Template with id "${id}" was not found in the catalog.`);
  }

  const assets: TemplateMediaAsset[] = [];
  let source: TemplateMediaResolutionSource = null;
  let errorMessage: string | undefined;

  /**
   * Appends the template’s thumbnail (poster) to the assets list if defined.
   * Also sets the resolution source to `thumbnail` if not already set.
   */
  const pushThumbnail = () => {
    if (entry.template.thumbnailUrl) {
      assets.push({
        id: `${id}-thumbnail`,
        type: 'image',
        url: entry.template.thumbnailUrl,
        source: 'template',
        title: `${entry.name} Poster`,
      });
      if (!source) {
        source = 'thumbnail';
      }
    }
  };

  // Attempt to resolve video/media asset from storage if a storage path is defined.
  if (entry.template.storageObjectPath) {
    try {
      // Determine if the storage path includes a bucket. If it does, use that
      // bucket; otherwise, fall back to the configured templateMediaBucket.
      const { bucket: pathBucket, objectKey } = splitStorageObjectPath(
        entry.template.storageObjectPath,
      );
      const targetBucket = pathBucket ?? templateMediaBucket;
      const key = pathBucket ? objectKey : entry.template.storageObjectPath;

      const { data, error } = await supabase.storage
        .from(targetBucket)
        .createSignedUrl(key, templateMediaSignedUrlExpirySeconds);

      if (error || !data?.signedUrl) {
        throw error ?? new Error('Supabase returned an empty signed URL response.');
      }

      assets.push({
        id: `${id}-signed-video`,
        type: 'video',
        url: data.signedUrl,
        source: 'template',
        title: entry.name,
      });
      source = 'storage';
      pushThumbnail();
    } catch (error) {
      // Extract a human-friendly error message from any error thrown.
      const message = (() => {
        if (error instanceof Error) return error.message;
        if (error && typeof error === 'object' && 'message' in error) {
          const extracted = (error as { message?: unknown }).message;
          if (typeof extracted === 'string' && extracted.trim().length > 0) {
            return extracted;
          }
        }
        return 'Unknown error while creating a signed URL.';
      })();
      errorMessage = message;
      logger.error('Failed to create signed URL for template media asset', {
        templateId: id,
        bucket: templateMediaBucket,
        error,
      });
    }
  }

  // If no media assets were resolved, log a warning and surface an error message.
  if (assets.length === 0) {
    if (!errorMessage) {
      errorMessage =
        'Template media is not available in storage. Generate new assets to continue.';
    }
    logger.warn('Template media unavailable; generation required', {
      templateId: id,
      bucket: templateMediaBucket,
    });
  }

  const result: TemplateMediaFetchResult = {
    assets,
    source,
    errorMessage,
  };

  const shouldCache = source === 'storage' && assets.length > 0;
  if (shouldCache) {
    templateMediaCache.set(id, result);
  }

  return result;
}

/**
 * Test-only helper to reset the in-memory template media cache. Useful for
 * ensuring deterministic behaviour across tests without cross-test leakage.
 */
export function __clearTemplateMediaCacheForTests(): void {
  templateMediaCache.clear();
}

// Re-export helper functions and type definitions from the underlying catalog data
// module. Consumers of this module should not import from templateCatalogData
// directly.
export {
  applyTemplateInternal as applyTemplate,
  buildTemplateAssetPublicUrl,
  getTemplateInternal as getTemplate,
  getTemplateByIdInternal as getTemplateById,
  listTemplateCatalogInternal as listTemplateCatalog,
};

export type {
  TemplateAssetUrlOptions,
  TemplateCatalogItem,
  TemplateEntry,
  TemplateKey,
  TemplateMediaType,
} from './templateCatalogData';
