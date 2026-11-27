import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ImageTemplatePreview } from '@/components/ads/media-templates/ImageTemplatePreview';
import { getTemplateById } from '@/components/ads/media-templates/templateRegistry';
import type { MediaTemplateInput } from '@/components/ads/media-templates/types';

const baseInputs: MediaTemplateInput = {
  adName: 'Gradient Launch',
  primaryText: 'Bring your next idea to life.',
  ctaText: 'Learn more',
  brandColor: '#1d4ed8',
  backgroundImageDataUrl: null,
  logoDataUrl: null,
};

describe('ImageTemplatePreview square background behavior', () => {
  afterEach(() => {
    cleanup();
  });

  const template = getTemplateById('image-onyx-diagonal');

  if (!template) {
    throw new Error('expected image-onyx-diagonal template to be registered');
  }

  it('renders uploaded background imagery inside the hero mask', () => {
    const inputs: MediaTemplateInput = {
      ...baseInputs,
      backgroundImageDataUrl: 'data:image/png;base64,abc123',
    };

    render(<ImageTemplatePreview template={template} inputs={inputs} />);

    const hero = screen.getByTestId('template-hero') as HTMLElement;

    expect(hero).toBeTruthy();
    expect(hero.style.backgroundImage).toContain('url("data:image/png;base64,abc123")');
    expect(hero.style.backgroundSize).toBe('cover');
  });

  it('falls back to a patterned background when no image exists', () => {
    render(<ImageTemplatePreview template={template} inputs={baseInputs} />);

    const hero = screen.getByTestId('template-hero') as HTMLElement;

    expect(hero).toBeTruthy();
    expect(hero.style.backgroundImage).toContain('linear-gradient');
    expect(hero.style.backgroundImage).not.toContain('url(');
  });
});
