/**
 * How it works: Exercises the preview sizing helper to ensure each format returns a
 * predictable aspect ratio and width profile for both default and expanded layouts.
 */
import { describe, expect, it } from 'vitest';
import { getPreviewSizing } from '@/components/ads/media-templates/previewSizing';

describe('getPreviewSizing', () => {
  it('returns square defaults for square image', () => {
    const sizing = getPreviewSizing('square-image', { isExpanded: false });
    expect(sizing).toEqual({ aspectRatio: 1, maxWidth: 480 });
  });

  it('returns expanded widths when requested', () => {
    const sizing = getPreviewSizing('landscape-image', { isExpanded: true });
    expect(sizing.aspectRatio).toBeCloseTo(16 / 9);
    expect(sizing.maxWidth).toBe(960);
  });

  it('supports video formats', () => {
    const sizing = getPreviewSizing('square-video-15s', { isExpanded: false });
    expect(sizing.aspectRatio).toBe(1);
    expect(sizing.maxWidth).toBe(480);
  });
});
