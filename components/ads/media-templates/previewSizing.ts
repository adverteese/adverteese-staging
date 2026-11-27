// @ts-nocheck
/**
 * How it works: Centralizes preview aspect ratios and responsive width targets for
 * image and video templates so the Media Templates page can size viewports
 * consistently. Consumers pass whether the surrounding layout is expanded to pick
 * the correct width.
 * How to run: Import `getPreviewSizing` anywhere preview dimensions are needed.
 * Assumptions: Width guidance is tuned for desktop layouts; smaller screens rely on
 * CSS to clamp to 100% width.
 * Limits: Values are static heuristics and may require tuning for new formats.
 */
import type { MediaTemplateFormat } from './types';

interface PreviewWidthConfig {
  default: number;
  expanded: number;
}

const PREVIEW_WIDTHS: Record<MediaTemplateFormat, PreviewWidthConfig> = {
  'square-image': { default: 480, expanded: 720 },
  'vertical-image': { default: 420, expanded: 560 },
  'landscape-image': { default: 720, expanded: 960 },
  'vertical-video-15s': { default: 420, expanded: 540 },
  'square-video-15s': { default: 480, expanded: 680 },
};

const ASPECT_RATIO_BY_FORMAT: Record<MediaTemplateFormat, number> = {
  'square-image': 1,
  'vertical-image': 4 / 5,
  'landscape-image': 16 / 9,
  'vertical-video-15s': 9 / 16,
  'square-video-15s': 1,
};

export interface PreviewSizing {
  aspectRatio: number;
  maxWidth: number;
}

export const getPreviewSizing = (
  format: MediaTemplateFormat,
  { isExpanded }: { isExpanded: boolean },
): PreviewSizing => {
  const ratio = ASPECT_RATIO_BY_FORMAT[format] ?? 1;
  const widths = PREVIEW_WIDTHS[format] ?? { default: 480, expanded: 720 };
  return {
    aspectRatio: ratio,
    maxWidth: isExpanded ? widths.expanded : widths.default,
  };
};
