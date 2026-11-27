import { cn } from '@/lib/utils';

interface FreeTierWatermarkProps {
  variant?: 'default' | 'compact';
  className?: string;
}

/**
 * Renders a branded watermark overlay for free-tier advertisements.
 * The overlay uses lightweight Tailwind styles to avoid additional assets.
 */
export const FreeTierWatermark = ({
  variant = 'default',
  className,
}: FreeTierWatermarkProps) => {
  const textSize =
    variant === 'compact' ? 'text-lg md:text-xl' : 'text-4xl md:text-5xl';
  const gradientOverlay =
    variant === 'compact'
      ? 'bg-gradient-to-br from-transparent via-black/10 to-black/20'
      : 'bg-gradient-to-br from-transparent via-black/15 to-black/30';
  const watermarkTone = variant === 'compact' ? 'text-white/12' : 'text-white/15';

  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 select-none overflow-hidden',
        className,
      )}
      aria-hidden="true"
    >
      <div className={cn('absolute inset-0', gradientOverlay)} />
      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className={cn(
            'font-black uppercase tracking-[0.35em] rotate-[-32deg]',
            watermarkTone,
            textSize,
          )}
        >
          Adverteese
        </span>
      </div>
      <span className="absolute bottom-2 right-2 rounded bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white md:text-xs">
        Made with Adverteese
      </span>
    </div>
  );
};
