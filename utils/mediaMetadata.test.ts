import { describe, expect, it } from 'vitest';
import { buildMediaMetadata, extractMediaMetadata } from './mediaMetadata';

describe('media metadata helpers', () => {
  it('round-trips width/height/aspectRatio fields', () => {
    const metadata = buildMediaMetadata({
      templateId: 'template-1',
      source: 'upload',
      width: 1080,
      height: 1920,
      aspectRatio: '9:16',
      durationSeconds: 12,
    });

    expect(metadata).toMatchObject({
      templateId: 'template-1',
      source: 'upload',
      width: 1080,
      height: 1920,
      aspectRatio: '9:16',
      durationSeconds: 12,
    });

    const extracted = extractMediaMetadata(metadata);
    expect(extracted.width).toBe(1080);
    expect(extracted.height).toBe(1920);
    expect(extracted.aspectRatio).toBe('9:16');
    expect(extracted.durationSeconds).toBe(12);
  });

  it('stays backward compatible with legacy metadata shape', () => {
    const extracted = extractMediaMetadata({
      templateId: 'legacy-template',
      provider: 'legacy-provider',
      thumbnailUrl: 'https://example.com/thumb.jpg',
      durationSeconds: 8,
    });

    expect(extracted).toMatchObject({
      templateId: 'legacy-template',
      provider: 'legacy-provider',
      thumbnailUrl: 'https://example.com/thumb.jpg',
      durationSeconds: 8,
    });
    expect(extracted.width).toBeUndefined();
    expect(extracted.height).toBeUndefined();
    expect(extracted.aspectRatio).toBeUndefined();
  });
});
