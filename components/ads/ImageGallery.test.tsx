/**
 * How it works: Tests the media gallery renders mixed media and propagates callbacks for state changes.
 * How to run: `npm run test -- ImageGallery`.
 * Assumptions: Supabase client is mocked; gallery interactions do not require actual network access.
 * Limits: Upload flow and Supabase persistence are mocked, not integration-tested.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ImageGallery, normalizeGalleryMedia, type GalleryMedia } from './ImageGallery';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: vi
        .fn()
        .mockResolvedValue({ data: { session: { access_token: 'token' } }, error: null }),
      refreshSession: vi
        .fn()
        .mockResolvedValue({ data: { session: { access_token: 'token' } }, error: null }),
    },
    storage: {
      from: vi.fn().mockReturnValue({
        upload: vi.fn().mockResolvedValue({ error: null }),
        getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'https://example.com/media' } }),
      }),
    },
    from: vi.fn().mockReturnValue({
      insert: vi
        .fn()
        .mockReturnValue({ select: vi.fn().mockResolvedValue({ data: [], error: null }) }),
      delete: vi.fn().mockResolvedValue({ error: null }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
    }),
  },
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({
    toast: vi.fn(),
  }),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'test-user' } }),
}));

describe('ImageGallery', () => {
  const baseMedia: GalleryMedia[] = [
    {
      id: '1',
      url: 'https://example.com/image.jpg',
      image_url: 'https://example.com/image.jpg',
      display_order: 0,
      is_primary: true,
      type: 'image',
      bucket: 'ad-images',
    },
    {
      id: '2',
      url: 'https://example.com/video.mp4',
      image_url: 'https://example.com/video.mp4',
      display_order: 1,
      is_primary: false,
      type: 'video',
      bucket: 'ad-videos',
    },
  ];

  it('renders image and video previews', () => {
    render(<ImageGallery media={baseMedia} onMediaChange={vi.fn()} />);

    expect(screen.getByTestId('media-image-0')).toBeTruthy();
    expect(screen.getByTestId('media-video-1')).toBeTruthy();
  });

  it('invokes callback when setting primary media', async () => {
    const handleChange = vi.fn();
    render(<ImageGallery media={baseMedia} onMediaChange={handleChange} />);

    const setPrimaryButtons = screen.getAllByRole('button', { name: /set primary/i });
    fireEvent.click(setPrimaryButtons[setPrimaryButtons.length - 1]);

    await waitFor(() => {
      const updated = handleChange.mock.calls.at(-1)?.[0] as GalleryMedia[];
      expect(updated[0].id).toBe('2');
      expect(updated[0].is_primary).toBe(true);
      expect(updated[1].id).toBe('1');
      expect(updated[1].is_primary).toBe(false);
    });
  });

  it('preserves width/height/aspectRatio metadata when normalizing media', () => {
    const normalized = normalizeGalleryMedia([
      {
        id: '3',
        url: 'https://example.com/video-with-meta.mp4',
        image_url: 'https://example.com/video-with-meta.mp4',
        display_order: 0,
        is_primary: true,
        type: 'video',
        bucket: 'ad-videos',
        metadata: {
          width: 1080,
          height: 1920,
          aspectRatio: '9:16',
          durationSeconds: 12,
        },
      },
    ]);

    expect(normalized[0].width).toBe(1080);
    expect(normalized[0].height).toBe(1920);
    expect(normalized[0].aspectRatio).toBe('9:16');
    expect(normalized[0].durationSeconds).toBe(12);
    expect(normalized[0].metadata).toMatchObject({
      width: 1080,
      height: 1920,
      aspectRatio: '9:16',
      durationSeconds: 12,
    });
  });
});
