import { describe, it, expect } from 'vitest';
import { PlatformAdapter } from '@/components/ads/PlatformAdapters';

const baseVideoAdData = {
  title: 'Epic Launch',
  description: 'See the latest innovation in action.',
  ctaText: 'Watch now',
  ctaUrl: 'https://example.com',
  mediaType: 'video' as const,
  videoUrl: 'https://cdn.example.com/video.mp4',
  thumbnailUrl: 'https://cdn.example.com/video.jpg',
  durationSeconds: 30,
};

describe('PlatformAdapter video handling', () => {
  it('injects video metadata into YouTube payloads', () => {
    const payload = PlatformAdapter.formatForPlatform({
      platform: 'youtube_ads',
      adData: baseVideoAdData,
      budget: 500,
    });

    if (!('youtube_video_ad' in payload)) throw new Error('expected YouTube payload');
    expect(payload.youtube_video_ad.video).toBe(baseVideoAdData.videoUrl);
    expect(payload.youtube_video_ad.thumbnail).toBe(baseVideoAdData.thumbnailUrl);
    expect(payload.youtube_video_ad.durationSeconds).toBe(baseVideoAdData.durationSeconds);
  });

  it('supports video-first TikTok payloads without requiring imageUrl', () => {
    const payload = PlatformAdapter.formatForPlatform({
      platform: 'tiktok_ads',
      adData: baseVideoAdData,
      budget: 200,
    });

    if (!('creative_material_mode' in payload)) throw new Error('expected TikTok payload');
    expect(payload.creative_material_mode).toBe('SINGLE_VIDEO');
    expect(payload.video_source_url).toBe(baseVideoAdData.videoUrl);
    expect(payload.thumbnail_source_url).toBe(baseVideoAdData.thumbnailUrl);
    expect(payload.image_source_url).toBeUndefined();
  });

  it('throws when a video creative is missing the videoUrl', () => {
    expect(() =>
      PlatformAdapter.formatForPlatform({
        platform: 'youtube_ads',
        adData: { ...baseVideoAdData, videoUrl: undefined },
      }),
    ).toThrow(/videoUrl/);
  });
});
