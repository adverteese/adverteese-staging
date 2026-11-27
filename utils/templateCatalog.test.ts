import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getTemplate,
  applyTemplate,
  buildTemplateAssetPublicUrl,
  createTemplateAssetSignedUrl,
} from './templateCatalog';

const ORIGINAL_SUPABASE_URL = process.env.VITE_SUPABASE_URL;

describe('templateCatalog helpers', () => {
  beforeEach(() => {
    process.env.VITE_SUPABASE_URL = 'https://example-project.supabase.co';
  });

  afterEach(() => {
    if (typeof ORIGINAL_SUPABASE_URL === 'undefined') {
      delete process.env.VITE_SUPABASE_URL;
    } else {
      process.env.VITE_SUPABASE_URL = ORIGINAL_SUPABASE_URL;
    }
  });

  it('builds a public asset URL with encoded segments', () => {
    const url = buildTemplateAssetPublicUrl('ai-templates/facebook/awareness/my clip.mp4');
    expect(url).toBe(
      'https://example-project.supabase.co/storage/v1/object/public/ai-templates/facebook/awareness/my%20clip.mp4',
    );
  });

  it('creates a signed URL via the provided Supabase client', async () => {
    const createSignedUrl = vi
      .fn()
      .mockResolvedValue({ data: { signedUrl: 'signed-url' }, error: null });
    const client = {
      storage: {
        from: vi.fn().mockReturnValue({ createSignedUrl }),
      },
    } as unknown as Parameters<typeof createTemplateAssetSignedUrl>[0];

    const signedUrl = await createTemplateAssetSignedUrl(
      client,
      'ai-templates/facebook/awareness/feed-video.mp4',
      {
        expiresInSeconds: 120,
      },
    );

    expect(client.storage.from).toHaveBeenCalledWith('ai-templates');
    expect(createSignedUrl).toHaveBeenCalledWith('facebook/awareness/feed-video.mp4', 120);
    expect(signedUrl).toBe('signed-url');
  });
});

describe('templateCatalog', () => {
  it('returns video metadata for youtube awareness template', () => {
    const template = getTemplate({
      platform: 'youtube_ads',
      objective: 'awareness',
      placement: 'video',
      format: 'video',
    });

    expect(template).toBeDefined();
    expect(template?.mediaType).toBe('video');
    expect(template?.videoUrl).toContain('/youtube/awareness/brand-story.mp4');
    expect(template?.thumbnailUrl).toContain('/youtube/awareness/brand-story.jpg');
    expect(template?.durationSeconds).toBe(30);
    expect(template?.aspectRatio).toBe('16:9');
    expect(template?.storageObjectPath).toBe('ai-templates/youtube/awareness/brand-story.mp4');
  });

  it('returns video metadata for facebook awareness template', () => {
    const template = getTemplate({
      platform: 'facebook_ads',
      objective: 'awareness',
      placement: 'feed',
      format: 'video',
    });

    expect(template).toBeDefined();
    expect(template?.mediaType).toBe('video');
    expect(template?.videoUrl).toContain('/facebook/awareness/feed-video.mp4');
    expect(template?.thumbnailUrl).toContain('/facebook/awareness/feed-video.jpg');
    expect(template?.durationSeconds).toBe(15);
    expect(template?.aspectRatio).toBe('1:1');
    expect(template?.storageObjectPath).toBe('ai-templates/facebook/awareness/feed-video.mp4');
  });

  it('returns video metadata for tiktok engagement template', () => {
    const template = getTemplate({
      platform: 'tiktok_ads',
      objective: 'engagement',
      placement: 'stories',
      format: 'video',
    });

    expect(template).toBeDefined();
    expect(template?.mediaType).toBe('video');
    expect(template?.videoUrl).toContain('/tiktok/engagement/vertical.mp4');
    expect(template?.thumbnailUrl).toContain('/tiktok/engagement/vertical.jpg');
    expect(template?.durationSeconds).toBe(12);
    expect(template?.aspectRatio).toBe('9:16');
    expect(template?.storageObjectPath).toBe('ai-templates/tiktok/engagement/vertical.mp4');
  });

  it('applies string interpolation without dropping asset metadata', () => {
    const template = getTemplate({
      platform: 'youtube_ads',
      objective: 'awareness',
      placement: 'video',
      format: 'video',
    });
    if (!template) throw new Error('expected template to exist for test');

    const applied = applyTemplate(template, {
      brand_name: 'Acme',
      offer: 'Innovation Summit',
      cta: 'Watch Now',
    });

    expect(applied.title).toContain('Acme');
    expect(applied.cta).toBe('Watch Now');
    expect(applied.videoUrl).toBe(template.videoUrl);
    expect(applied.thumbnailUrl).toBe(template.thumbnailUrl);
    expect(applied.storageObjectPath).toBe(template.storageObjectPath);
  });
});
