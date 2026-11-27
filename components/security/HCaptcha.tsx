'use client';

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import HCaptchaLib from '@hcaptcha/react-hcaptcha';
import type HCaptchaComponent from '@hcaptcha/react-hcaptcha';
import { env } from '@/lib/env';

export interface HCaptchaProps {
  onVerify?: (token: string) => void;
  onExpire?: () => void;
  [key: string]: unknown;
}

export interface HCaptchaRef {
  resetCaptcha?: () => void;
}

export const HCaptcha = forwardRef<HCaptchaRef, HCaptchaProps>((props, ref) => {
  const siteKey = env.HCAPTCHA_SITE_KEY;
  const innerRef = useRef<HCaptchaComponent | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  // Base widget dimensions for visible hCaptcha (normal size)
  const BASE_WIDTH = 302;
  const BASE_HEIGHT = 78;

  useEffect(() => {
    const updateScale = () => {
      const width = wrapperRef.current?.offsetWidth ?? 0;
      if (!width) return;
      const nextScale = width < BASE_WIDTH ? width / BASE_WIDTH : 1;
      setScale(nextScale);
    };

    // Resize on mount and when container resizes
    updateScale();
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updateScale()) : null;
    const el = wrapperRef.current;
    if (ro && el) ro.observe(el);

    const onResize = () => updateScale();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (ro && el) ro.unobserve(el);
    };
  }, []);

  useImperativeHandle(ref, () => ({
    resetCaptcha: () => innerRef.current?.resetCaptcha?.(),
  }));

  if (!siteKey) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(
        'HCaptcha site key is missing. Set NEXT_PUBLIC_HCAPTCHA_SITE_KEY in your environment.',
      );
    }
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
        CAPTCHA is unavailable. Missing <code>NEXT_PUBLIC_HCAPTCHA_SITE_KEY</code>.
      </div>
    );
  }

  // For invisible size, scaling is unnecessary; render directly
  const sizeProp = (props as { size?: string } | undefined)?.size;
  const isInvisible = sizeProp === 'invisible';

  if (isInvisible) {
    return <HCaptchaLib ref={innerRef} sitekey={siteKey} {...props} />;
  }

  // Wrap in a responsive container that scales down if needed
  return (
    <div
      ref={wrapperRef}
      style={{
        width: '100%',
        height: `${Math.ceil(BASE_HEIGHT * scale)}px`,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          transform: `scale(${scale})`,
          transformOrigin: '0 0',
          width: `${BASE_WIDTH}px`,
          height: `${BASE_HEIGHT}px`,
        }}
      >
        <HCaptchaLib ref={innerRef} sitekey={siteKey} {...props} />
      </div>
    </div>
  );
});

HCaptcha.displayName = 'HCaptcha';

export default HCaptcha;
