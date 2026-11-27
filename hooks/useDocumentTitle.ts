'use client';

import { useEffect } from 'react';

const DEFAULT_TITLE = 'Adverteese';
const DEFAULT_DESCRIPTION =
  'Elevate your brand effortlessly with Adverteese.com — a full-service agency delivering SEO, social media, digital marketing, and web solutions with transparent, data-backed performance.';
const DEFAULT_IMAGE = 'https://adverteese.com/SL3WyJXjve.jpg';
const DEFAULT_TYPE = 'website';

type TwitterCard = 'summary' | 'summary_large_image' | 'player' | 'app';

export interface DocumentMetadataOptions {
  description?: string | null;
  image?: string | null;
  imageAlt?: string | null;
  type?: string | null;
  url?: string | null;
  twitterCard?: TwitterCard | null;
}

const setMetaTag = (attribute: 'name' | 'property', value: string, content: string) => {
  if (typeof document === 'undefined') return;
  const selector = `[${attribute}="${value}"]`;
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, value);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
};

const resolveAbsoluteUrl = (input?: string | null) => {
  if (!input || typeof window === 'undefined') return null;
  try {
    return new URL(input, window.location.origin).toString();
  } catch {
    return null;
  }
};

export function useDocumentTitle(title: string, options?: DocumentMetadataOptions) {
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const effectiveTitle = title || DEFAULT_TITLE;
    document.title = effectiveTitle;
    setMetaTag('property', 'og:title', effectiveTitle);
    setMetaTag('name', 'twitter:title', effectiveTitle);

    const description = options?.description ?? DEFAULT_DESCRIPTION;
    if (description) {
      setMetaTag('name', 'description', description);
      setMetaTag('property', 'og:description', description);
      setMetaTag('name', 'twitter:description', description);
    }

    const resolvedUrl = resolveAbsoluteUrl(options?.url ?? (typeof window !== 'undefined' ? window.location.href : null));
    if (resolvedUrl) {
      setMetaTag('property', 'og:url', resolvedUrl);
    }

    const type = options?.type ?? DEFAULT_TYPE;
    setMetaTag('property', 'og:type', type);

    const resolvedImage = resolveAbsoluteUrl(options?.image ?? DEFAULT_IMAGE);
    if (resolvedImage) {
      setMetaTag('property', 'og:image', resolvedImage);
      setMetaTag('property', 'og:image:secure_url', resolvedImage);
      setMetaTag('name', 'twitter:image', resolvedImage);
    }

    const imageAlt = options?.imageAlt ?? effectiveTitle;
    if (imageAlt) {
      setMetaTag('property', 'og:image:alt', imageAlt);
      setMetaTag('name', 'twitter:image:alt', imageAlt);
    }

    const twitterCard: TwitterCard =
      options?.twitterCard ?? (resolvedImage ? 'summary_large_image' : 'summary');
    setMetaTag('name', 'twitter:card', twitterCard);
  }, [
    title,
    options?.description,
    options?.image,
    options?.imageAlt,
    options?.type,
    options?.url,
    options?.twitterCard,
  ]);
}
