/**
 * How it works: Validates the media template state hook to ensure format switching and
 * validation messaging behave as expected.
 * How to run: `npm test`.
 * Assumptions: Tests run in JSDOM with mocked toast/logger modules.
 * Limits: Covers client-side validation only, not rendering.
 */
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const toastMocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock('sonner', () => {
  const toastFn = Object.assign((message: string) => toastMocks.toastSuccess(message), {
    error: toastMocks.toastError,
    success: toastMocks.toastSuccess,
  });
  return { toast: toastFn };
});

vi.mock('@/lib/logger', () => ({
  __esModule: true,
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { useMediaTemplateState } from '@/components/ads/media-templates/useMediaTemplateState';
import { getTemplateById } from '@/components/ads/media-templates/templateRegistry';

describe('useMediaTemplateState', () => {
  beforeEach(() => {
    toastMocks.toastError.mockClear();
    toastMocks.toastSuccess.mockClear();
  });

  it('prevents invalid hex colors and surfaces a toast', () => {
    const { result } = renderHook(() => useMediaTemplateState());
    act(() => {
      result.current.updateInputs({ adName: 'Valid Campaign' });
    });

    act(() => {
      result.current.updateInputs({ brandColor: 'not-a-color' });
    });

    expect(result.current.inputs.brandColor).toBe('#1d4ed8');
    expect(toastMocks.toastError).toHaveBeenCalledWith('Brand color must be a valid hex color.');
  });

  it('changes templates when switching formats', () => {
    const { result } = renderHook(() => useMediaTemplateState());

    act(() => {
      result.current.setImageFormat('vertical-image');
    });

    const expectedTemplate = getTemplateById(result.current.selection.activeImageTemplateId);
    expect(expectedTemplate?.format).toBe('vertical-image');
  });

  it('produces a persistable state for the active image template', () => {
    const { result } = renderHook(() => useMediaTemplateState());

    act(() => {
      result.current.updateInputs({
        adName: 'Persisted Campaign',
        primaryText: 'Compelling story.',
        ctaText: 'Explore now',
      });
    });

    expect(result.current.persistableState).toHaveLength(1);
    const [entry] = result.current.persistableState;
    expect(entry?.templateId).toBe(result.current.selection.activeImageTemplateId);
    expect(entry?.inputs.adName).toBe('Persisted Campaign');
  });
});
