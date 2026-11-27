import type {
  ImageTemplateLayout,
  MediaTemplateDefinition,
  MediaTemplateFormat,
  MediaTemplateKind,
  TemplatePalette,
} from './types';

const SQUARE: MediaTemplateFormat = 'square-image';

const createTemplate = (config: {
  id: string;
  name: string;
  description: string;
  layout: ImageTemplateLayout;
  palette: TemplatePalette;
  options?: Record<string, unknown>;
  thumbnailGradient?: [string, string];
  accentColor?: string;
}): MediaTemplateDefinition => ({
  id: config.id,
  name: config.name,
  description: config.description,
  kind: 'image',
  format: SQUARE,
  layout: config.layout,
  palette: config.palette,
  options: config.options,
  thumbnailGradient: config.thumbnailGradient ?? [config.palette.primary, config.palette.secondary],
  accentColor: config.accentColor ?? config.palette.secondary,
  previewSafeAreaPercent: 0.86,
});

const withPalette = (base: TemplatePalette, overrides: Partial<TemplatePalette>): TemplatePalette => ({
  ...base,
  ...overrides,
});

const ONYX_BASE: TemplatePalette = {
  base: '#f5f5f7',
  primary: '#0b0f19',
  secondary: '#facc15',
  accent: '#f59e0b',
  neutral: '#e2e8f0',
  textOnDark: '#f8fafc',
  textOnLight: '#0b0f19',
};

const CITRUS_BASE: TemplatePalette = {
  base: '#ffffff',
  primary: '#1e293b',
  secondary: '#facc15',
  accent: '#f97316',
  neutral: '#e2e8f0',
  textOnDark: '#ffffff',
  textOnLight: '#111827',
};

const EMERALD_BASE: TemplatePalette = {
  base: '#f1fff4',
  primary: '#102a43',
  secondary: '#22c55e',
  accent: '#14532d',
  neutral: '#d4f0d0',
  textOnDark: '#f8fafc',
  textOnLight: '#0f172a',
};

const GOLD_BASE: TemplatePalette = {
  base: '#ffffff',
  primary: '#111827',
  secondary: '#facc15',
  accent: '#f59e0b',
  neutral: '#f4f4f5',
  textOnDark: '#0f172a',
  textOnLight: '#111827',
};

const onyxTemplates: MediaTemplateDefinition[] = [
  createTemplate({
    id: 'image-onyx-diagonal',
    name: 'Onyx Diagonal',
    description: 'Bold diagonal split with premium hero emphasis.',
    layout: 'diagonal',
    palette: ONYX_BASE,
    options: {
      orientation: 'left',
      badgeText: 'Get a free',
      badgeShape: 'pill',
      cornerAccent: 'triangle',
    },
  }),
  createTemplate({
    id: 'image-onyx-arc',
    name: 'Onyx Arc Spotlight',
    description: 'Curved lower arc with centered spotlight messaging.',
    layout: 'arc',
    palette: withPalette(ONYX_BASE, { secondary: '#fbbf24', accent: '#f59e0b' }),
    options: {
      arcPosition: 'bottom',
      eyebrow: 'New look',
      quoteMark: true,
      centerAlign: true,
    },
  }),
  createTemplate({
    id: 'image-onyx-ribbon',
    name: 'Onyx Ribbon',
    description: 'Angled ribbon with high-contrast CTA pill.',
    layout: 'ribbon',
    palette: withPalette(ONYX_BASE, { secondary: '#facc15', accent: '#f59e0b' }),
    options: {
      ribbonSide: 'left',
      badgeText: 'Get a free',
      badgeTone: 'primary',
      ribbonNotch: 'bottom',
    },
  }),
  createTemplate({
    id: 'image-onyx-sidebar',
    name: 'Onyx Sidebar',
    description: 'Left panel copy with luxe media shadow.',
    layout: 'sidebar',
    palette: withPalette(ONYX_BASE, { secondary: '#fbbf24' }),
    options: {
      panelSide: 'left',
      badgeText: 'Get a free',
      badgeShape: 'pill',
    },
  }),
  createTemplate({
    id: 'image-onyx-frame',
    name: 'Onyx Frame Highlight',
    description: 'Framed imagery with circular corner badge.',
    layout: 'frame',
    palette: withPalette(ONYX_BASE, { secondary: '#fbbf24' }),
    options: {
      accentCorner: 'bottom-right',
      borderWeight: 18,
      captionTag: 'New look',
    },
  }),
];

const citrusTemplates: MediaTemplateDefinition[] = [
  createTemplate({
    id: 'image-citrus-fashion-week',
    name: 'Citrus Fashion Week',
    description: 'Playful dotted circle great for fashion promos.',
    layout: 'circle',
    palette: withPalette(CITRUS_BASE, { accent: '#f97316', secondary: '#facc15' }),
    options: {
      dotColor: '#f97316',
      label: 'Fashion Week',
      badgeBackground: '#f97316',
      secondaryLabel: 'Shop now',
    },
  }),
  createTemplate({
    id: 'image-citrus-new-arrival',
    name: 'Citrus New Arrival',
    description: 'Fresh green gradients with circular hero mask.',
    layout: 'circle',
    palette: withPalette(CITRUS_BASE, {
      base: '#edfff2',
      primary: '#1c4532',
      secondary: '#16a34a',
      accent: '#0d9488',
      neutral: '#c4edd5',
    }),
    options: {
      dotColor: '#16a34a',
      label: 'New arrival',
      badgeBackground: '#0d9488',
      secondaryLabel: 'Shop now',
    },
  }),
  createTemplate({
    id: 'image-citrus-super-sale',
    name: 'Citrus Super Sale',
    description: 'Modern navy + periwinkle circle system.',
    layout: 'circle',
    palette: withPalette(CITRUS_BASE, {
      primary: '#1e293b',
      secondary: '#6366f1',
      accent: '#1e3a8a',
    }),
    options: {
      dotColor: '#6366f1',
      label: 'Super sale',
      badgeBackground: '#1e3a8a',
      secondaryLabel: 'Shop now',
    },
  }),
  createTemplate({
    id: 'image-citrus-new-product',
    name: 'Citrus New Product',
    description: 'Red accents with dotted overlays for new launches.',
    layout: 'circle',
    palette: withPalette(CITRUS_BASE, {
      primary: '#9f1239',
      secondary: '#f43f5e',
      accent: '#e11d48',
    }),
    options: {
      dotColor: '#f43f5e',
      label: 'New product',
      badgeBackground: '#f97316',
      secondaryLabel: 'Shop now',
    },
  }),
  createTemplate({
    id: 'image-citrus-flash-sale',
    name: 'Citrus Flash Sale',
    description: 'Warm oranges for limited-time offers.',
    layout: 'circle',
    palette: withPalette(CITRUS_BASE, {
      primary: '#7c2d12',
      secondary: '#fb923c',
      accent: '#ef4444',
    }),
    options: {
      dotColor: '#fb923c',
      label: 'Flash sale',
      badgeBackground: '#ef4444',
      secondaryLabel: 'Shop now',
    },
  }),
  createTemplate({
    id: 'image-citrus-mega-sale',
    name: 'Citrus Mega Sale',
    description: 'Bright badge emphasis with crisp minimal frame.',
    layout: 'circle',
    palette: withPalette(CITRUS_BASE, {
      primary: '#0f172a',
      secondary: '#facc15',
      accent: '#0f172a',
    }),
    options: {
      dotColor: '#0f172a',
      label: 'Mega sale',
      badgeBackground: '#facc15',
      secondaryLabel: 'Shop now',
    },
  }),
];

const emeraldTemplates: MediaTemplateDefinition[] = [
  createTemplate({
    id: 'image-emerald-diagonal',
    name: 'Emerald Spotlight',
    description: 'Reversed diagonal with elevated green accents.',
    layout: 'diagonal',
    palette: EMERALD_BASE,
    options: {
      orientation: 'right',
      badgeText: 'Exclusive',
      badgeShape: 'pill',
      cornerAccent: 'circle',
      heroRadius: '3rem',
    },
  }),
  createTemplate({
    id: 'image-emerald-arc',
    name: 'Emerald Arc',
    description: 'Upper arc and centered headline for product features.',
    layout: 'arc',
    palette: withPalette(EMERALD_BASE, { secondary: '#38bdf8', accent: '#1d4ed8' }),
    options: {
      arcPosition: 'top',
      eyebrow: 'Exclusive',
      centerAlign: true,
    },
  }),
  createTemplate({
    id: 'image-emerald-frame',
    name: 'Emerald Frame',
    description: 'Framed hero with navy accent badge.',
    layout: 'frame',
    palette: withPalette(EMERALD_BASE, { secondary: '#0ea5e9', accent: '#0f172a' }),
    options: {
      accentCorner: 'top-left',
      borderWeight: 20,
      captionTag: 'Get a free',
    },
  }),
  createTemplate({
    id: 'image-emerald-sidebar',
    name: 'Emerald Sidebar',
    description: 'Right-aligned sidebar with glowing CTA.',
    layout: 'sidebar',
    palette: withPalette(EMERALD_BASE, { secondary: '#22c55e', accent: '#14532d' }),
    options: {
      panelSide: 'right',
      badgeText: 'Get a free',
      badgeShape: 'rounded',
    },
  }),
  createTemplate({
    id: 'image-emerald-quote',
    name: 'Emerald Quote',
    description: 'Quote-friendly staging with layered frames.',
    layout: 'quote',
    palette: withPalette(EMERALD_BASE, { secondary: '#bef264', accent: '#1b4332' }),
    options: {
      accentPosition: 'bottom',
      frameAccent: 'left',
      tagText: 'Exclusive',
    },
  }),
  createTemplate({
    id: 'image-emerald-triangle',
    name: 'Emerald Triangle',
    description: 'Bold triangle sweep with CTA badge.',
    layout: 'triangle',
    palette: withPalette(EMERALD_BASE, { secondary: '#38bdf8', accent: '#0f172a' }),
    options: {
      heroCorner: 'bottom-right',
      badgeText: 'Get a free',
      badgePosition: 'top',
    },
  }),
];

const goldTemplates: MediaTemplateDefinition[] = [
  createTemplate({
    id: 'image-gold-quote',
    name: 'Gold Quote Card',
    description: 'Square frame with quote accent and CTA badge.',
    layout: 'quote',
    palette: GOLD_BASE,
    options: {
      accentPosition: 'top',
      frameAccent: 'right',
      tagText: 'New look',
    },
  }),
  createTemplate({
    id: 'image-gold-minimal',
    name: 'Gold Minimal Frame',
    description: 'Minimal border frame with accent bar shimmer.',
    layout: 'minimal',
    palette: GOLD_BASE,
    options: {
      accentBar: 'top',
      frameGap: 16,
      footerTag: 'Exclusive',
    },
  }),
  createTemplate({
    id: 'image-gold-diagonal',
    name: 'Gold Diagonal Glow',
    description: 'Diagonal composition with curved CTA pill.',
    layout: 'diagonal',
    palette: withPalette(GOLD_BASE, { secondary: '#facc15', accent: '#f59e0b' }),
    options: {
      orientation: 'left',
      badgeText: 'Get a free',
      badgeShape: 'tag',
      cornerAccent: 'circle',
      heroRadius: '2.5rem',
    },
  }),
  createTemplate({
    id: 'image-gold-frame',
    name: 'Gold Frame Accent',
    description: 'Framed hero with top-right capsule badge.',
    layout: 'frame',
    palette: GOLD_BASE,
    options: {
      accentCorner: 'top-right',
      borderWeight: 14,
      captionTag: 'New look',
    },
  }),
  createTemplate({
    id: 'image-gold-arc',
    name: 'Gold Arc Minimal',
    description: 'Soft arc and centered typography with CTA.',
    layout: 'arc',
    palette: withPalette(GOLD_BASE, { secondary: '#fde68a', accent: '#f59e0b' }),
    options: {
      arcPosition: 'bottom',
      eyebrow: 'New drop',
      centerAlign: true,
    },
  }),
];

const allTemplates: MediaTemplateDefinition[] = [
  ...onyxTemplates,
  ...citrusTemplates,
  ...emeraldTemplates,
  ...goldTemplates,
];

export const listTemplatesByKind = (kind: MediaTemplateKind) =>
  kind === 'image' ? allTemplates : [];

export const getTemplateById = (templateId: string) =>
  allTemplates.find((template) => template.id === templateId);

export const listFormatsByKind = (kind: MediaTemplateKind): MediaTemplateDefinition[] =>
  listTemplatesByKind(kind);

export const getDefaultTemplateForFormat = (
  format: MediaTemplateFormat,
): MediaTemplateDefinition | undefined =>
  allTemplates.find((template) => template.format === format);

export const IMAGE_TEMPLATE_IDS = allTemplates.map((template) => template.id);
