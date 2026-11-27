import { motion, MotionValue, useScroll, useTransform } from 'motion/react';
import { ComponentPropsWithoutRef, FC, ReactNode, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface TextRevealProps extends ComponentPropsWithoutRef<'section'> {
  children: string;
  /** Viewport-height per “word unit”. */
  vhPerWord?: number; // default 4
  /** Minimum total section height in vh. */
  minVh?: number; // default 200
  /** Extra “word units” of buffer after the last word. */
  tailWords?: number; // default 2
}

export const TextReveal: FC<TextRevealProps> = ({
  children,
  className,
  vhPerWord = 4,
  minVh = 200,
  tailWords = 2,
  ...rest
}) => {
  if (typeof children !== 'string') throw new Error('TextReveal: children must be a string');

  const words = useMemo(() => children.trim().split(/\s+/), [children]);

  // Allocate extra scroll room so the last word completes before release.
  const denom = words.length + tailWords;
  const totalVh = Math.max(minVh, Math.ceil(denom * vhPerWord));

  const targetRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: targetRef,
    // Progress reaches 1 when the bottom of the section hits the bottom of the viewport,
    // giving a little breathing room vs "end start".
    offset: ['start start', 'end end'],
  });

  return (
    <section
      ref={targetRef}
      style={{ height: `${totalVh}vh` }}
      className={cn('relative z-30', className)}
      {...rest}
    >
      {/* Full-viewport sticky reader panel */}
      <div className="sticky top-0 mx-auto flex h-screen max-w-4xl items-center bg-transparent px-4 py-16">
        <span className="flex flex-wrap p-5 text-2xl font-bold text-black/20 dark:text-white/20 md:p-8 md:text-3xl lg:p-10 lg:text-4xl xl:text-5xl">
          {words.map((word, i) => {
            // Each word finishes BEFORE overall progress hits 1 thanks to denom.
            const start = i / denom;
            const end = (i + 1) / denom;
            return (
              <Word key={`${word}-${i}`} progress={scrollYProgress} range={[start, end]}>
                {word}
              </Word>
            );
          })}
        </span>
      </div>
    </section>
  );
};

interface WordProps {
  children: ReactNode;
  progress: MotionValue<number>;
  range: [number, number];
}

const Word: FC<WordProps> = ({ children, progress, range }) => {
  const opacity = useTransform(progress, range, [0, 1]);
  const y = useTransform(progress, range, [8, 0]);
  return (
    <span className="relative mx-1 lg:mx-1.5">
      <span className="absolute opacity-30 select-none pointer-events-none">{children}</span>
      <motion.span style={{ opacity, y }} className="text-black dark:text-white">
        {children}
      </motion.span>
    </span>
  );
};
