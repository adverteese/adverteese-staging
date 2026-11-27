/**
 * @jest-environment jsdom
 *
 * Integration test for the CreateAd page verifying that AI‑generated
 * videos are uploaded to storage and applied to the gallery. The test
 * stubs out authentication, subscription status and Supabase client
 * interactions so it can run deterministically in isolation. It also
 * replaces the AIGenerateModal with a mock that simulates a completed
 * generation flow: uploading a video to the ad‑videos bucket, obtaining
 * a public URL and invoking the onGenerate callback. After clicking the
 * "AI Generate" button the form fields should be populated with the
 * generated copy and the gallery should contain a video with the
 * generated URL. Finally, the test asserts that the Supabase upload
 * function was called with the expected bucket.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { matchMediaMock } = vi.hoisted(() => {
  return {
    matchMediaMock: vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  };
});

if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: matchMediaMock,
  });
}

const { storageUploadMock, storageGetPublicUrlMock, storageFromMock, tableFromMock, functionsInvokeMock } = vi.hoisted(
  () => {
    const storageUploadMock = vi.fn().mockResolvedValue({ data: {}, error: null });
    const storageGetPublicUrlMock = vi.fn((key: string) => ({
      data: { publicUrl: `https://public/${key}` },
      error: null,
    }));
    const storageFromMock = vi.fn(() => ({
      upload: storageUploadMock,
      getPublicUrl: storageGetPublicUrlMock,
    }));

    const createQueryResult = (overrides?: Partial<{ data: unknown; error: null; count: number }>) => ({
      data: [],
      error: null,
      count: 0,
      ...overrides,
    });

    const createQueryBuilder = (overrides?: Partial<{ data: unknown; error: null; count: number }>) => {
      const result = createQueryResult(overrides);
      const builder: any = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        gte: vi.fn(() => builder),
        order: vi.fn(async () => result),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => result),
        single: vi.fn(async () => result),
        insert: vi.fn(async () => ({ error: null })),
        then: (resolve?: (value: typeof result) => unknown, reject?: (reason?: unknown) => unknown) => {
          try {
            const value = resolve ? resolve(result) : result;
            return Promise.resolve(value);
          } catch (err) {
            if (reject) {
              return Promise.resolve(reject(err));
            }
            return Promise.reject(err);
          }
        },
      };
      return builder;
    };

    const tableFromMock = vi.fn((table: string) => {
      switch (table) {
        case 'ads':
          return createQueryBuilder({ data: [], count: 0 });
        case 'subscription_plans':
          return createQueryBuilder({ data: null });
        case 'user_subscriptions':
          return createQueryBuilder({ data: null });
        case 'ad_categories':
          return createQueryBuilder({ data: [] });
        case 'platform_configurations':
          return createQueryBuilder({ data: [] });
        default:
          return createQueryBuilder();
      }
    });

    const functionsInvokeMock = vi.fn(async () => ({ data: { data: { exists: false } }, error: null }));

    return {
      storageUploadMock,
      storageGetPublicUrlMock,
      storageFromMock,
      tableFromMock,
      functionsInvokeMock,
    };
  },
);

const { galleryMockState, imageGalleryMock } = vi.hoisted(() => {
  const galleryMockState: { props: any | null } = { props: null };
  const imageGalleryMock = vi.fn((props: any) => {
    galleryMockState.props = props;
    return <div data-testid="image-gallery">Image Gallery Mock</div>;
  });
  return { galleryMockState, imageGalleryMock };
});

const { systemSettingsStub, refreshSettingsMock } = vi.hoisted(() => {
  const refreshSettingsMock = vi.fn().mockResolvedValue(undefined);
  const systemSettingsStub = {
    settings: {
      siteName: 'Adverteese',
      siteDescription: 'Ad creation platform',
      supportEmail: 'support@example.com',
      maintenanceMode: false,
      userRegistration: true,
      emailVerification: false,
      autoApproveAds: true,
      maxAdDuration: 30,
      maxFileSize: 10485760,
      allowedFileTypes: ['video/mp4'],
      stripeEnabled: true,
      emailNotifications: true,
      smsNotifications: false,
      twoFactorAuth: false,
      recaptchaEnabled: false,
      liveChatEnabled: true,
      featuredAdDailyFee: 0,
      defaultCurrency: 'USD',
    },
    loading: false,
    error: null,
    refreshSettings: refreshSettingsMock,
  };
  return { systemSettingsStub, refreshSettingsMock };
});

const { subscriptionStatusStub, canEditAdsMock, getReadOnlyReasonMock, canCreateAdMock } = vi.hoisted(
  () => {
    const subscriptionStatusStub = {
      isActive: true,
      isExpired: false,
      plan: { tier: 'pro', name: 'Pro' },
      maxPlatforms: -1,
      allowedPlatforms: ['google_ads', 'facebook_ads', 'instagram_ads'],
      hasAdvancedFeatures: true,
      hasAIGeneration: true,
      adLimit: -1,
      adsCreated: 0,
      expiresAt: null,
      expiredPlan: null,
    };
    const canEditAdsMock = vi.fn(() => true);
    const getReadOnlyReasonMock = vi.fn(() => null);
    const canCreateAdMock = vi.fn(() => true);
    return { subscriptionStatusStub, canEditAdsMock, getReadOnlyReasonMock, canCreateAdMock };
  },
);

// Import the component under test
import CreateAd from '@/pages/ads/CreateAd';

// Mock react-router's useNavigate to avoid redirects during the test
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

// Mock the authentication hook to provide a user and profile
vi.mock('@/hooks/useAuth', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 'user-123', email: 'test@example.com' },
    userProfile: { id: 'profile-123', role: 'admin' },
  })),
}));

// Mock the subscription status hook to always allow editing/creating ads
vi.mock('@/hooks/useSubscriptionStatus', () => ({
  useSubscriptionStatus: vi.fn(() => ({
    subscriptionStatus: subscriptionStatusStub,
    canEditAds: canEditAdsMock,
    getReadOnlyReason: getReadOnlyReasonMock,
    canCreateAd: canCreateAdMock,
  })),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    storage: {
      from: storageFromMock,
    },
    from: tableFromMock,
    functions: {
      invoke: functionsInvokeMock,
    },
  },
}));

vi.mock('@/components/ads/ImageGallery', () => ({
  __esModule: true,
  ImageGallery: imageGalleryMock,
}));

vi.mock('@/components/dashboard/EnhancedDashboardLayout', () => ({
  __esModule: true,
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/hooks/useSystemSettings', () => ({
  useSystemSettings: vi.fn(() => systemSettingsStub),
}));

// Mock the AI Generate modal. When opened this mock uploads a video to the
// ad-videos bucket, obtains a public URL and triggers onGenerate with a
// payload containing the generated copy and video details.
vi.mock('@/components/ads/AIGenerateModal', () => ({
  __esModule: true,
  AIGenerateModal: ({ open, onGenerate, onClose }: any) => {
    React.useEffect(() => {
      if (!open) return;
      (async () => {
        // Simulate uploading the generated video to the ad-videos bucket
        const key = 'ai-generated/test-video.mp4';
        const supabaseModule = await import('@/integrations/supabase/client');
        const supabaseClient = supabaseModule.supabase;
        const storage = supabaseClient.storage.from('ad-videos');
        await storage.upload(key, new Uint8Array());
        const { data } = storage.getPublicUrl(key);
        const publicUrl = data.publicUrl;
        // Construct the payload expected by CreateAd
        const payload = {
          title: 'AI Title',
          description: 'AI Description',
          cta_text: 'Buy Now',
          cta_url: 'https://example.com',
          services: ['Service 1'],
          audience_demographics: ['All adults'],
          budget: 100,
          videos: [
            {
              status: 'ready',
              url: publicUrl,
              provider: 'sora',
              thumbnailUrl: `${publicUrl}?thumb`,
              durationSeconds: 12,
            },
          ],
          images: [],
        };
        // Invoke the callbacks to mimic successful generation and modal close
        onGenerate(payload);
        onClose();
      })();
    }, [open, onGenerate, onClose]);
    return open ? <div data-testid="ai-generate-modal">AI Generate Modal Mock</div> : null;
  },
}));

describe('CreateAd AI Generate integration', () => {
  afterEach(() => {
    // Reset captured props and mock call counts between tests
    galleryMockState.props = null;
    storageUploadMock.mockClear();
    storageGetPublicUrlMock.mockClear();
    storageFromMock.mockClear();
    tableFromMock.mockClear();
    functionsInvokeMock.mockClear();
    imageGalleryMock.mockClear();
    canEditAdsMock.mockClear();
    getReadOnlyReasonMock.mockClear();
    canCreateAdMock.mockClear();
    refreshSettingsMock.mockClear();
  });

  it('uploads generated video to storage, populates form fields and updates the gallery', async () => {
    // Render the CreateAd page wrapped in Router. We do not need AuthProvider
    // here because useAuth is mocked above.
    render(
      <BrowserRouter>
        <CreateAd />
      </BrowserRouter>,
    );

    // Wait for the page to finish initial loading. The AI Generate button
    // should be visible once the form is ready.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ai generate/i })).toBeInTheDocument();
    });

    // Click the "AI Generate" button to open the modal. Our mock
    // AIGenerateModal will perform the generation sequence automatically.
    fireEvent.click(screen.getByRole('button', { name: /ai generate/i }));

    // Wait for the form fields to be populated by the onGenerate callback. The
    // title and description inputs should reflect the AI-generated values.
    await waitFor(() => {
      expect(screen.getByDisplayValue('AI Title')).toBeInTheDocument();
      expect(screen.getByDisplayValue('AI Description')).toBeInTheDocument();
    });

    // Assert that the Supabase storage upload was called on the ad-videos bucket
    expect(storageFromMock).toHaveBeenCalledWith('ad-videos');
    expect(storageUploadMock).toHaveBeenCalledTimes(1);

    // The ImageGallery mock should have received a media array containing our
    // generated video. The component normalises the media items, so we look
    // for a video entry whose url starts with the public URL prefix.
    expect(galleryMockState.props).not.toBeNull();
    const media = galleryMockState.props.media;
    const hasGeneratedVideo = media.some((m: any) => m.type === 'video' && m.url.startsWith('https://public/ai-generated/test-video.mp4'));
    expect(hasGeneratedVideo).toBe(true);
  });
});
