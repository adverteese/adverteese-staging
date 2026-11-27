/**
 * How it works: Defines strongly-typed interfaces and enums for the media template
 * experience, acting as a shared contract between form state, preview renderers, and
 * future API adapters.
 * How to run: Imported by MediaTemplates page components; no direct execution needed.
 * Assumptions: Templates are client-driven today but may later be fetched via API.
 * Limits: Does not yet encode animation timelines per scene – handled elsewhere.
 */
export type MediaTemplateFormat = 'square-image' | 'vertical-image' | 'landscape-image';

export type MediaTemplateKind = 'image';

export type ImageTemplateLayout =
  | 'diagonal'
  | 'arc'
  | 'ribbon'
  | 'sidebar'
  | 'triangle'
  | 'frame'
  | 'circle'
  | 'quote'
  | 'minimal';

export type BackgroundFit = 'cover' | 'contain';
export type BackgroundPosition = 'center' | 'top' | 'bottom' | 'left' | 'right';

export interface TemplatePalette {
  base: string;
  primary: string;
  secondary: string;
  accent: string;
  neutral: string;
  textOnDark: string;
  textOnLight: string;
}

export interface MediaTemplateDefinition {
  id: string;
  name: string;
  description: string;
  kind: MediaTemplateKind;
  format: MediaTemplateFormat;
  thumbnailGradient: [string, string];
  accentColor: string;
  previewSafeAreaPercent?: number;
  layout: ImageTemplateLayout;
  palette: TemplatePalette;
  options?: Record<string, unknown>;
}

export interface MediaTemplateInput {
  adName: string;
  primaryText: string;
  ctaText: string;
  brandColor: string;
  backgroundImageDataUrl?: string | null;
  logoDataUrl?: string | null;
  textColor?: string;
  backgroundFit?: BackgroundFit;
  backgroundPosition?: BackgroundPosition;
}

export interface MediaTemplateSelectionState {
  activeImageTemplateId: string;
  activeImageFormat: MediaTemplateFormat;
}

export interface TemplateTelemetry {
  templateId: string;
  interaction: 'selected' | 'exported-png' | 'saved-json' | 'reset';
  timestamp: number;
}

export interface MediaTemplatePersistableState {
  templateId: string;
  format: MediaTemplateFormat;
  inputs: MediaTemplateInput;
}
