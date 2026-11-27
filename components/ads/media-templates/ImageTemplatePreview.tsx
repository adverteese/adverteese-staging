// @ts-nocheck
/**
 * How it works: Renders branded image templates using layout renderers parameterised
 * by palette + options defined in the registry.
 */
import { memo, useMemo } from 'react';
import type { CSSProperties } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import type {
  BackgroundFit,
  BackgroundPosition,
  ImageTemplateLayout,
  MediaTemplateDefinition,
  MediaTemplateFormat,
  MediaTemplateInput,
  TemplatePalette,
} from './types';

type ImageTemplateRenderer = (props: {
  template: MediaTemplateDefinition;
  inputs: MediaTemplateInput;
  format: MediaTemplateFormat;
}) => JSX.Element;

type DiagonalOptions = {
  orientation?: 'left' | 'right';
  badgeText?: string;
  badgeShape?: 'pill' | 'tag' | 'circle';
  cornerAccent?: 'triangle' | 'circle';
  heroRadius?: string;
};

type ArcOptions = {
  arcPosition?: 'top' | 'bottom';
  arcDepth?: number;
  eyebrow?: string;
  quoteMark?: boolean;
  centerAlign?: boolean;
};

type RibbonOptions = {
  ribbonSide?: 'left' | 'right';
  badgeText?: string;
  badgeTone?: 'accent' | 'primary';
  ribbonNotch?: 'top' | 'bottom';
  showAngle?: boolean;
};

type SidebarOptions = {
  panelSide?: 'left' | 'right';
  badgeText?: string;
  badgeShape?: 'pill' | 'rounded';
};

type TriangleOptions = {
  heroCorner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  badgeText?: string;
  badgePosition?: 'top' | 'bottom';
};

type FrameOptions = {
  accentCorner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  borderWeight?: number;
  captionTag?: string;
};

type CircleOptions = {
  dotColor?: string;
  label?: string;
  badgeBackground?: string;
  secondaryLabel?: string;
};

type QuoteOptions = {
  accentPosition?: 'top' | 'bottom';
  tagText?: string;
  frameAccent?: 'left' | 'right';
};

type MinimalOptions = {
  accentBar?: 'top' | 'bottom';
  frameGap?: number;
  footerTag?: string;
};

const BACKGROUND_POSITION_MAP: Record<BackgroundPosition, string> = {
  center: 'center',
  top: 'top center',
  bottom: 'bottom center',
  left: 'center left',
  right: 'center right',
};

const isValidHexColor = (value?: string): value is string =>
  typeof value === 'string' && /^#([0-9a-fA-F]{3}){1,2}$/u.test(value.trim());

const resolveCopyColor = (inputs: MediaTemplateInput, fallback: string) =>
  isValidHexColor(inputs.textColor) ? inputs.textColor : fallback;

const resolveBackgroundFit = (fit?: BackgroundFit) => (fit === 'contain' ? 'contain' : 'cover');

const resolveBackgroundPosition = (position?: BackgroundPosition) =>
  BACKGROUND_POSITION_MAP[position ?? 'center'];

const fallbackText = (value?: string | null, fallback: string) => (value && value.trim().length > 0 ? value : fallback);

const checkerPattern = (hex: string) => {
  const cleaned = hex.startsWith('#') ? hex.slice(1) : hex;
  const base = `#${cleaned}`;
  return {
    backgroundImage:
      `linear-gradient(135deg, ${base}22 25%, transparent 25%),` +
      `linear-gradient(225deg, ${base}22 25%, transparent 25%),` +
      `linear-gradient(45deg, ${base}22 25%, transparent 25%),` +
      `linear-gradient(315deg, ${base}22 25%, ${base}22 25%)`,
    backgroundPosition: '0 0, 10px 0, 10px -10px, 0 10px',
    backgroundSize: '20px 20px',
    backgroundColor: `${base}14`,
  } satisfies CSSProperties;
};

const hexToRgba = (hex: string, alpha: number) => {
  const normalized = hex.trim().replace('#', '');
  if (![3, 6].includes(normalized.length)) return `rgba(30, 41, 59, ${alpha})`;
  const expanded =
    normalized.length === 3
      ? normalized
          .split('')
          .map((char) => char + char)
          .join('')
      : normalized;
  const num = Number.parseInt(expanded, 16);
  const r = (num >> 16) & 0xff;
  const g = (num >> 8) & 0xff;
  const b = num & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const createImageStyle = (inputs: MediaTemplateInput, fallbackHex: string): CSSProperties => {
  if (inputs.backgroundImageDataUrl) {
    return {
      backgroundImage: `url(${inputs.backgroundImageDataUrl})`,
      backgroundSize: resolveBackgroundFit(inputs.backgroundFit),
      backgroundPosition: resolveBackgroundPosition(inputs.backgroundPosition),
      backgroundRepeat: 'no-repeat',
      backgroundColor: fallbackHex,
    };
  }
  return checkerPattern(fallbackHex);
};

const alignToJustify = (align: 'start' | 'center' | 'end') => {
  switch (align) {
    case 'center':
      return 'justify-center';
    case 'end':
      return 'justify-end';
    default:
      return 'justify-start';
  }
};

const renderLogo = (
  logoUrl: string | null | undefined,
  align: 'start' | 'center' | 'end',
  palette: TemplatePalette,
  textColor: string,
) => {
  const wrapperClass = `flex w-full ${alignToJustify(align)}`;
  if (logoUrl) {
    return (
      <div className={wrapperClass}>
        <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-white/30 bg-white/10 backdrop-blur">
          <Image unoptimized width={1200} height={800} src={logoUrl} alt="Logo" className="h-full w-full object-contain" />
        </div>
      </div>
    );
  }

  return (
    <div className={wrapperClass}>
      <div
        className="rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.35em]"
        style={{
          color: textColor,
          border: `1px solid ${hexToRgba(textColor, 0.4)}`,
          background: hexToRgba(palette.accent, 0.08),
        }}
      >
        Your Logo
      </div>
    </div>
  );
};

const buildCtaStyle = (inputs: MediaTemplateInput, palette: TemplatePalette) => ({
  background: inputs.brandColor || palette.secondary,
  color: palette.textOnDark,
});

const DiagonalTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as DiagonalOptions;
  const orientation = options.orientation ?? 'left';
  const baseTextColor =
    orientation === 'left' ? template.palette.textOnDark : template.palette.textOnLight;
  const copyColor = resolveCopyColor(inputs, baseTextColor);
  const contentAlign =
    orientation === 'left' ? 'items-start text-left' : 'items-end text-right';
  const heroClip =
    orientation === 'left'
      ? 'polygon(18% 0, 100% 0, 100% 100%, 0 100%)'
      : 'polygon(0 0, 82% 0, 100% 100%, 0 100%)';
  const panelClip =
    orientation === 'left'
      ? 'polygon(0 0, 100% 0, 68% 100%, 0 100%)'
      : 'polygon(32% 0, 100% 0, 100% 100%, 0 100%)';

  const heroStyle: CSSProperties = {
    ...createImageStyle(inputs, template.palette.neutral),
    clipPath: heroClip,
    borderRadius: options.heroRadius ?? '2.75rem',
    boxShadow: `0 25px 80px -40px ${hexToRgba(template.palette.primary, 0.8)}`,
  };

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl md:flex-row"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className={`absolute ${orientation === 'left' ? '-left-[18%]' : '-right-[18%]'} -top-[12%] h-[130%] w-[70%]`}
          style={{
            background: template.palette.primary,
            clipPath: panelClip,
          }}
        />
      </div>

      <div
        className={`relative z-10 flex flex-1 flex-col justify-between gap-6 px-8 py-10 ${contentAlign}`}
        style={{ color: copyColor }}
      >
        {renderLogo(
          inputs.logoDataUrl,
          orientation === 'left' ? 'start' : 'end',
          template.palette,
          copyColor,
        )}
        <div className="flex flex-col gap-4">
          <h2 className="text-4xl font-semibold md:text-5xl">
            {inputs.adName || 'New Look'}
          </h2>
          <p className="max-w-sm text-base md:text-lg">
            {inputs.primaryText ||
              'Announce bold updates with diagonal energy and confident copy.'}
          </p>
        </div>
        <div className="flex w-full">
          <Button type="button"
            className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
            style={buildCtaStyle(inputs, template.palette)}
          >
            {inputs.ctaText || 'Shop now'}
          </Button>
        </div>
      </div>

      <div className="relative z-10 flex flex-1 items-center justify-center px-8 py-10">
        <div data-testid="template-hero" className="relative h-full w-full max-h-[420px] max-w-[420px] overflow-hidden" style={heroStyle}>
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: hexToRgba(template.palette.accent, 0.15) }}
          />
        </div>
      </div>
    </div>
  );
};

const ArcTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as ArcOptions;
  const arcPosition = options.arcPosition ?? 'bottom';
  const depth = options.arcDepth ?? 55;
  const baseTextColor = template.palette.textOnLight;
  const copyColor = resolveCopyColor(inputs, baseTextColor);
  const eyebrow = fallbackText(options.eyebrow, inputs.adName || 'Exclusive');

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className={`absolute inset-x-0 ${arcPosition === 'top' ? 'top-0' : 'bottom-0'} h-[60%]`}
          style={{
            background: template.palette.primary,
            clipPath:
              arcPosition === 'top'
                ? `ellipse(120% ${depth}% at 50% 0%)`
                : `ellipse(120% ${depth}% at 50% 100%)`,
          }}
        />
      </div>
      <div className="relative z-10 flex flex-1 flex-col items-center justify-between gap-6 px-10 py-12">
        <div
          className={`flex flex-col gap-4 ${
            options.centerAlign ? 'items-center text-center' : 'items-start text-left'
          }`}
          style={{ color: copyColor }}
        >
          <span
            className="rounded-full px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em]"
            style={{
              background: template.palette.secondary,
              color: template.palette.textOnDark,
            }}
          >
            {eyebrow}
          </span>
          <h2 className="text-4xl font-semibold md:text-5xl">
            {inputs.adName || 'New Arrival'}
          </h2>
          <p className="max-w-md text-base md:text-lg">
            {inputs.primaryText ||
              'Pair a sweeping arc with centered messaging to spotlight your collection.'}
          </p>
        </div>
        <div className="relative flex w-full justify-center">
          <div
            data-testid="template-hero"
            className="relative h-64 w-64 overflow-hidden rounded-full border-[18px]"
            style={{
              ...createImageStyle(inputs, template.palette.neutral),
              borderColor: template.palette.secondary,
              boxShadow: `0 35px 80px -40px ${hexToRgba(template.palette.primary, 0.8)}`,
            }}
          >
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: hexToRgba(template.palette.primary, 0.15) }}
            />
          </div>
        </div>
        <div className="flex w-full flex-col items-center gap-4 pb-2">
          {options.quoteMark ? (
            <div className="text-5xl font-bold" style={{ color: hexToRgba(copyColor, 0.4) }}>
              &ldquo;
            </div>
          ) : null}
          <Button type="button"
            className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
            style={buildCtaStyle(inputs, template.palette)}
          >
            {inputs.ctaText || 'Shop now'}
          </Button>
        </div>
      </div>
    </div>
  );
};

const RibbonTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as RibbonOptions;
  const ribbonSide = options.ribbonSide ?? 'left';
  const textColor = template.palette.textOnLight;

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className={`absolute inset-y-0 ${ribbonSide === 'left' ? 'left-0' : 'right-0'} w-[32%]`}
          style={{ background: template.palette.primary }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: template.palette.secondary,
            clipPath:
              ribbonSide === 'left'
                ? 'polygon(0 0, 68% 0, 100% 100%, 0 100%)'
                : 'polygon(32% 0, 100% 0, 100% 100%, 0 100%)',
          }}
        />
        <div
          className={`absolute ${ribbonSide === 'left' ? 'left-8' : 'right-8'} ${
            options.ribbonNotch === 'bottom' ? 'bottom-8' : 'top-8'
          } h-40 w-40`}
          style={{
            background: template.palette.primary,
            clipPath:
              options.ribbonNotch === 'bottom'
                ? 'polygon(0 100%, 100% 0, 100% 100%)'
                : 'polygon(0 0, 100% 0, 0 100%)',
          }}
        />
      </div>

      <div className="relative z-10 flex h-full flex-col justify-between px-10 py-10 text-left" style={{ color: textColor }}>
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-3">
            {options.badgeText ? (
              <span
                className="rounded-full px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em]"
                style={{
                  background:
                    options.badgeTone === 'primary'
                      ? template.palette.primary
                      : template.palette.accent,
                  color: template.palette.textOnDark,
                }}
              >
                {options.badgeText}
              </span>
            ) : null}
            <h2 className="text-4xl font-semibold md:text-5xl">
              {inputs.adName || 'Get a Free'}
            </h2>
            <p className="max-w-sm text-base md:text-lg">
              {inputs.primaryText ||
                'Combine angled ribbons, bold typography, and high-contrast palettes for scroll-stopping ads.'}
            </p>
          </div>
          {renderLogo(inputs.logoDataUrl, 'end', template.palette, textColor)}
        </div>

        <div className="flex items-end justify-between gap-6">
          <Button type="button"
            className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
            style={buildCtaStyle(inputs, template.palette)}
          >
            {inputs.ctaText || 'Get started'}
          </Button>
          <div
            data-testid="template-hero"
            className="relative h-40 w-40 overflow-hidden rounded-full border-8"
            style={{ borderColor: template.palette.primary }}
          >
            <div className="h-full w-full" style={createImageStyle(inputs, template.palette.neutral)} />
          </div>
        </div>
      </div>
    </div>
  );
};

const SidebarTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as SidebarOptions;
  const panelSide = options.panelSide ?? 'left';
  const textColor = template.palette.textOnDark;

  return (
    <div className="relative flex h-full w-full overflow-hidden rounded-3xl bg-slate-900">
      <div
        className={`relative flex h-full w-full flex-col md:flex-row ${
          panelSide === 'left' ? '' : 'md:flex-row-reverse'
        }`}
      >
        <div className="relative flex flex-1 items-center justify-center bg-slate-950/80">
          <div
            data-testid="template-hero"
            className="relative h-[85%] w-[85%] overflow-hidden rounded-[2.5rem] border border-white/20"
            style={{
              boxShadow: `0 35px 90px -45px ${hexToRgba(template.palette.primary, 0.8)}`,
            }}
          >
            <div className="h-full w-full" style={createImageStyle(inputs, template.palette.neutral)} />
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: hexToRgba(template.palette.primary, 0.2) }}
            />
          </div>
        </div>
        <div
          className="flex flex-1 flex-col justify-between gap-6 bg-slate-950 px-10 py-10 text-left"
          style={{ color: textColor }}
        >
          <div className="flex flex-col gap-3">
            {renderLogo(inputs.logoDataUrl, 'start', template.palette, textColor)}
            <h2 className="text-4xl font-semibold md:text-5xl">
              {inputs.adName || 'New Look'}
            </h2>
            <p className="text-base md:text-lg">
              {inputs.primaryText ||
                'Use a bold sidebar to keep copy crisp while the hero image takes center stage.'}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Button type="button"
              className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
              style={buildCtaStyle(inputs, template.palette)}
            >
              {inputs.ctaText || 'Get a free'}
            </Button>
            {options.badgeText ? (
              <span
                className={`text-xs font-semibold uppercase tracking-[0.3em] ${
                  options.badgeShape === 'rounded' ? 'rounded-lg px-3 py-2' : 'rounded-full px-4 py-2'
                }`}
                style={{
                  background: template.palette.secondary,
                  color: template.palette.textOnDark,
                }}
              >
                {options.badgeText}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

const TriangleTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as TriangleOptions;
  const heroCorner = options.heroCorner ?? 'top-left';
  const badgePosition = options.badgePosition ?? 'top';
  const textColor = template.palette.textOnLight;

  const triangleClip = {
    'top-left': 'polygon(0 0, 100% 0, 0 100%)',
    'top-right': 'polygon(0 0, 100% 0, 100% 100%)',
    'bottom-left': 'polygon(0 0, 100% 100%, 0 100%)',
    'bottom-right': 'polygon(100% 0, 100% 100%, 0 100%)',
  }[heroCorner];

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background: template.palette.primary,
            clipPath: triangleClip,
          }}
        />
        <div
          className="absolute bottom-0 left-0 right-0 h-32"
          style={{
            background: template.palette.secondary,
            clipPath: 'polygon(0 100%, 0 0, 100% 100%)',
          }}
        />
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-between px-10 py-12 text-left" style={{ color: textColor }}>
        <div className="flex flex-col gap-4">
          {options.badgeText ? (
            <span
              className="w-fit rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.3em]"
              style={{
                background: template.palette.secondary,
                color: template.palette.textOnDark,
              }}
            >
              {options.badgeText}
            </span>
          ) : null}
          <h2 className="text-4xl font-semibold md:text-5xl">
            {inputs.adName || 'New Look'}
          </h2>
            <p className="max-w-sm text-base md:text-lg">
              {inputs.primaryText ||
                'Let angular accents and confident typography drive urgency and attention.'}
            </p>
        </div>
        <div className="flex flex-col gap-4">
          <Button type="button"
            className="w-fit rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
            style={buildCtaStyle(inputs, template.palette)}
          >
            {inputs.ctaText || 'Get a free'}
          </Button>
          {badgePosition === 'bottom' ? (
            <div
              className="h-20 w-20 rounded-full text-xs font-semibold uppercase tracking-[0.3em]"
              style={{
                background: template.palette.primary,
                color: template.palette.textOnDark,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {inputs.adName ? inputs.adName.slice(0, 8) : 'New'}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

const FrameTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as FrameOptions;
  const accentCorner = options.accentCorner ?? 'bottom-right';
  const borderWeight = options.borderWeight ?? 16;
  const tag = options.captionTag || 'Exclusive';
  const textColor = template.palette.textOnLight;

  const accentClass = {
    'top-left': 'left-6 top-6',
    'top-right': 'right-6 top-6',
    'bottom-left': 'left-6 bottom-6',
    'bottom-right': 'right-6 bottom-6',
  }[accentCorner];

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl bg-white"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className={`absolute ${accentClass} h-24 w-24 rounded-full`}
          style={{
            background: template.palette.secondary,
            color: template.palette.textOnDark,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '0.65rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.3em',
          }}
        >
          {tag}
        </div>
      </div>
      <div className="relative z-10 flex flex-1 flex-col justify-between px-8 py-8 text-left" style={{ color: textColor }}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-3">
            <h2 className="text-4xl font-semibold md:text-5xl">
              {inputs.adName || 'New Look'}
            </h2>
            <p className="max-w-sm text-base md:text-lg">
              {inputs.primaryText ||
                'Clean frames and generous whitespace keep the focus on your offer.'}
            </p>
          </div>
          {renderLogo(inputs.logoDataUrl, 'end', template.palette, textColor)}
        </div>

        <div
          data-testid="template-hero"
          className="relative flex-1 overflow-hidden rounded-[2.25rem] border bg-white/40"
          style={{
            borderWidth: borderWeight,
            borderColor: template.palette.primary,
            boxShadow: `0 30px 90px -50px ${hexToRgba(template.palette.primary, 0.8)}`,
          }}
        >
          <div className="h-full w-full" style={createImageStyle(inputs, template.palette.neutral)} />
        </div>

        <div className="mt-6 flex items-center justify-between gap-4">
          <Button type="button"
            className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
            style={buildCtaStyle(inputs, template.palette)}
          >
            {inputs.ctaText || 'Book now'}
          </Button>
          <span
            className="rounded-full px-4 py-1 text-xs font-semibold uppercase tracking-[0.3em]"
            style={{
              background: hexToRgba(template.palette.accent, 0.14),
              color: textColor,
            }}
          >
            {inputs.adName ? `${inputs.adName.slice(0, 10)}...` : 'Limited'}
          </span>
        </div>
      </div>
    </div>
  );
};

const CircleTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as CircleOptions;
  const dotColor = options.dotColor ?? template.palette.accent;
  const badgeBackground = options.badgeBackground ?? template.palette.secondary;
  const label = options.label || 'Discount 50% off';
  const secondary = options.secondaryLabel || inputs.ctaText || 'Shop now';

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 12% 18%, rgba(15,23,42,0.08) 0, rgba(15,23,42,0.08) 4px, transparent 4px), radial-gradient(circle at 82% 32%, rgba(15,23,42,0.08) 0, rgba(15,23,42,0.08) 4px, transparent 4px)',
            backgroundSize: '120px 120px',
          }}
        />
      </div>
      <div className="relative z-10 flex flex-1 flex-col justify-between px-8 py-10 text-left" style={{ color: template.palette.textOnLight }}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h2 className="text-4xl font-semibold md:text-5xl">
              {inputs.adName || 'Fashion Week'}
            </h2>
            <p className="max-w-sm text-base md:text-lg">
              {inputs.primaryText ||
                'Playful circles and dotted accents keep seasonal promos fun and fresh.'}
            </p>
          </div>
          <div
            className="rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.3em]"
            style={{
              background: badgeBackground,
              color: template.palette.textOnDark,
            }}
          >
            {secondary}
          </div>
        </div>
        <div className="relative mt-6 flex items-end justify-between gap-6">
          <div
            className="relative h-56 w-56 overflow-hidden rounded-full border-[16px]"
            style={{
              borderColor: dotColor,
              boxShadow: `0 30px 90px -50px ${hexToRgba(dotColor, 0.8)}`,
            }}
          >
            <div className="h-full w-full" style={createImageStyle(inputs, template.palette.neutral)} />
          </div>
          <div className="flex flex-col items-end gap-4">
            <span
              className="rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.3em]"
              style={{
                background: dotColor,
                color: template.palette.textOnDark,
              }}
            >
              {label}
            </span>
            <Button type="button"
              className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
              style={buildCtaStyle(inputs, template.palette)}
            >
              {inputs.ctaText || 'Shop now'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

const QuoteTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as QuoteOptions;
  const accentPosition = options.accentPosition ?? 'top';
  const frameAccent = options.frameAccent ?? 'right';
  const tag = options.tagText || 'New Look';
  const textColor = template.palette.textOnLight;

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className={`absolute ${accentPosition === 'top' ? 'top-0' : 'bottom-0'} left-0 right-0 h-1/2`}
          style={{
            background: template.palette.secondary,
            clipPath: 'ellipse(100% 55% at 50% 50%)',
          }}
        />
      </div>
      <div className="relative z-10 flex flex-1 flex-col justify-between px-8 py-10" style={{ color: textColor }}>
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2 text-5xl font-bold" style={{ color: hexToRgba(textColor, 0.4) }}>
              &ldquo;
            </div>
            <h2 className="text-4xl font-semibold md:text-5xl">
              {inputs.adName || 'Quote Ready'}
            </h2>
            <p className="max-w-sm text-base md:text-lg">
              {inputs.primaryText ||
                'Designed for social testimonials or bold announcements that hinge on a standout quote.'}
            </p>
          </div>
          <span
            className="rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.3em]"
            style={{
              background: template.palette.primary,
              color: template.palette.textOnDark,
            }}
          >
            {tag}
          </span>
        </div>
        <div
          data-testid="template-hero"
          className={`relative flex h-64 w-full items-center justify-center overflow-hidden rounded-[2.25rem] border`}
          style={{
            borderColor: template.palette.primary,
            borderWidth: 14,
            boxShadow: `0 30px 90px -50px ${hexToRgba(template.palette.primary, 0.7)}`,
          }}
        >
          <div
            className="absolute inset-3 rounded-[1.85rem]"
            style={{
              border: `1px solid ${hexToRgba(textColor, 0.2)}`,
            }}
          />
          <div
            className="absolute inset-6 rounded-[1.5rem]"
            style={{
              border: `1px dashed ${hexToRgba(textColor, 0.2)}`,
            }}
          />
          <div
            className={`absolute ${frameAccent === 'right' ? 'right-10 top-10' : 'left-10 top-10'} h-20 w-20 rounded-full`}
            style={{
              background: template.palette.secondary,
              color: template.palette.textOnDark,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.35em',
            }}
          >
            CTA
          </div>
          <div className="h-full w-full rounded-[1.5rem]" style={createImageStyle(inputs, template.palette.neutral)} />
        </div>
        <div className="mt-6 flex items-center justify-between">
          <Button type="button"
            className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
            style={buildCtaStyle(inputs, template.palette)}
          >
            {inputs.ctaText || 'Get a free'}
          </Button>
        </div>
      </div>
    </div>
  );
};

const MinimalTemplate: ImageTemplateRenderer = ({ template, inputs }) => {
  const options = (template.options ?? {}) as MinimalOptions;
  const accentBar = options.accentBar ?? 'bottom';
  const frameGap = options.frameGap ?? 18;
  const textColor = template.palette.textOnLight;

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden rounded-3xl"
      style={{ background: template.palette.base }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div
          className={`absolute left-0 right-0 ${accentBar === 'top' ? 'top-0' : 'bottom-0'} h-20`}
          style={{ background: template.palette.secondary }}
        />
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-between px-8 py-10 text-left" style={{ color: textColor }}>
        <div className="flex items-start justify-between gap-6">
          <div className="flex flex-col gap-3">
            <h2 className="text-4xl font-semibold md:text-5xl">
              {inputs.adName || 'Exclusive'}
            </h2>
            <p className="max-w-sm text-base md:text-lg">
              {inputs.primaryText ||
                'A minimal frame keeps attention on your imagery while the CTA stands out crisply.'}
            </p>
          </div>
          {renderLogo(inputs.logoDataUrl, 'end', template.palette, textColor)}
        </div>
        <div
          data-testid="template-hero"
          className="relative flex-1 overflow-hidden rounded-[2.25rem] border"
          style={{
            borderWidth: frameGap,
            borderColor: template.palette.primary,
            boxShadow: `0 30px 90px -50px ${hexToRgba(template.palette.primary, 0.7)}`,
          }}
        >
          <div className="h-full w-full" style={createImageStyle(inputs, template.palette.neutral)} />
        </div>
        <div className="mt-6 flex items-center justify-between">
          <Button type="button"
            className="rounded-full px-6 py-3 text-sm font-semibold uppercase tracking-wider shadow-lg transition-transform duration-200 hover:-translate-y-0.5"
            style={buildCtaStyle(inputs, template.palette)}
          >
            {inputs.ctaText || 'Learn more'}
          </Button>
          {options.footerTag ? (
            <span
              className="rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-[0.3em]"
              style={{
                background: template.palette.primary,
                color: template.palette.textOnDark,
              }}
            >
              {options.footerTag}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};

const layoutRenderers: Record<ImageTemplateLayout, ImageTemplateRenderer> = {
  diagonal: DiagonalTemplate,
  arc: ArcTemplate,
  ribbon: RibbonTemplate,
  sidebar: SidebarTemplate,
  triangle: TriangleTemplate,
  frame: FrameTemplate,
  circle: CircleTemplate,
  quote: QuoteTemplate,
  minimal: MinimalTemplate,
};

interface ImageTemplatePreviewProps {
  template: MediaTemplateDefinition;
  inputs: MediaTemplateInput;
}

export const ImageTemplatePreview = memo(({ template, inputs }: ImageTemplatePreviewProps) => {
  const renderer = layoutRenderers[template.layout] ?? DiagonalTemplate;

  return useMemo(
    () => renderer({ template, inputs, format: template.format }),
    [inputs, renderer, template],
  );
});

ImageTemplatePreview.displayName = 'ImageTemplatePreview';


