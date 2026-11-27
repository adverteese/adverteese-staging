// @ts-nocheck
// src/components/ads/AIGenerateModal.tsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from '@/lib/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { computeCreativeScore, calculateReadingEase } from '@/utils/creativeScore';
import { lintAdContent, logPolicyViolations, type PolicyViolation } from '@/utils/policyLint';
import { useAuth } from '@/hooks/useAuth';
import logger from '@/lib/logger';
import { CheckCircle2, Loader2, AlertTriangle, Circle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { GeneratedImageEntry } from './selectGeneratedImage';
import type { PlatformKey } from './PlatformAdapters';

export { selectGeneratedImage } from './selectGeneratedImage';

type StepStatus = 'pending' | 'in-progress' | 'success' | 'error';
type StepKey = 'assets' | 'copyPack' | 'images' | 'analysis';

interface GenerationStep {
  key: StepKey;
  label: string;
  status: StepStatus;
  detail?: string;
}

interface GeneratedImagePayload {
  url: string;
  ratio?: string;
  source?: string;
}

interface GeneratedVideoPayload {
  url: string;
  provider?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  status?: 'ready' | 'processing';
  source?: string;
  jobId?: string;
  prompt?: string;
}

type ImpactLevel = 'low' | 'medium' | 'high' | 'ultra';
type Tone = 'neutral' | 'formal' | 'casual' | 'enthusiastic' | 'humorous';
type ReadingLevel = 'basic' | 'standard' | 'advanced';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Callback with all AI generated assets.  Additional fields such as
   * budget suggestions, audience demographics and platform specific
   * creative guidance are optional and may be undefined if the AI
   * couldn't produce them.
   */
  onGenerate: (result: {
    title: string;
    description: string;
    cta_text: string;
    cta_url?: string;
    services_text: string; // comma-separated for your form field
    target_audience: string; // for your new form field
    image_url?: string;
    images?: GeneratedImagePayload[];
    video_url?: string;
    videos?: GeneratedVideoPayload[];
    impactLevel?: ImpactLevel;
    impactPercentage?: number;
    ai_unavailable?: boolean;
    fallback_reason?: string;
    budget?: number;
    audience_demographics?: string;
    platform_suggestions?: Record<string, unknown>;
    creativeScore?: number;
    creativeBreakdown?: Record<string, number>;
    policyViolations?: PolicyViolation[];
    timingRecommendations?: Record<string, string[]>;
  }) => void;
  /** List of platforms the user selected so the AI can tailor suggestions */
  selectedPlatforms?: string[];
  /** Optional initial brief value, useful for testing */
  initialBrief?: string;
}

interface AdAssetsResponse {
  title?: string;
  description?: string;
  cta_text?: string;
  impactLevel?: ImpactLevel;
  impactPercentage?: number;
  generatedAt?: string;
}

interface CopyPackResponse {
  locale: string;
  rsa: {
    headlines: string[];
    descriptions: string[];
    paths: string[];
  };
  hashtags: {
    core: string[];
    niche: string[];
    seasonal: string[];
  };
}

interface EnhancedGenerationResponse {
  title?: string;
  description?: string;
  cta?: string;
  textLimits?: { title: number; description: number; cta: number };
  performance_prediction?: Record<string, unknown>;
  optimization_tips?: unknown;
  audience_insights?: unknown;
  audience?: unknown;
  recommendation?: unknown;
  recommended?: unknown;
  confidence?: unknown;
  platform?: string;
  images?: Record<string, GeneratedImageEntry>;
  image_generation_failed?: boolean;
}

interface PlatformSuggestionPayload {
  platform: string;
  title?: string;
  description?: string;
  cta?: string;
  textLimits?: { title: number; description: number; cta: number };
  performance_prediction?: Record<string, unknown>;
  optimization_tips?: unknown;
  audience_insights?: unknown;
  recommended?: boolean;
  confidence?: number;
  source?: string;
  budget?: number;
}

interface AudienceInsightsResponse {
  insights?: {
    optimalTiming?: string[];
    timing?: string[];
  };
}

type GenerationResult = Parameters<Props['onGenerate']>[0];

const getInitialSteps = (): GenerationStep[] => [
  {
    key: 'assets',
    label: 'Generate ad copy',
    status: 'pending',
    detail: 'Waiting to start',
  },
  {
    key: 'copyPack',
    label: 'Build copy variations',
    status: 'pending',
    detail: 'Waiting to start',
  },
  {
    key: 'images',
    label: 'Create visuals',
    status: 'pending',
    detail: 'Waiting to start',
  },
  {
    key: 'analysis',
    label: 'Analyze results',
    status: 'pending',
    detail: 'Waiting to start',
  },
];

const collectGeneratedImages = (
  images?: Record<string, GeneratedImageEntry>,
): { url: string; ratio?: string }[] => {
  if (!images) return [];

  const preferredOrder = ['1:1', '4:5', '16:9', '9:16'] as const;
  const orderedKeys = [
    ...preferredOrder.filter((key) => key in images),
    ...Object.keys(images).filter(
      (key): key is string => !preferredOrder.includes(key as (typeof preferredOrder)[number]),
    ),
  ];

  const seen = new Set<string>();
  const flattened: { url: string; ratio?: string }[] = [];

  for (const key of orderedKeys) {
    const entry = images[key];
    if (!entry) continue;
    const url = typeof entry === 'string' ? entry : entry.url;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    flattened.push({ url, ratio: key });
  }

  return flattened;
};

const SUPPORTED_PLATFORM_KEYS: PlatformKey[] = [
  'google_ads',
  'facebook_ads',
  'instagram_ads',
  'tiktok_ads',
  'youtube_ads',
];

const formatPlatformLabel = (key: string) =>
  key
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

const parseConfidenceScore = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1 ? Math.min(1, value / 10) : Math.max(0, Math.min(1, value));
  }

  if (typeof value === 'string') {
    const percentMatch = value.match(/(\d+(?:\.\d+)?)\s*%/);
    if (percentMatch) {
      return Math.max(0, Math.min(1, parseFloat(percentMatch[1]) / 100));
    }

    const fractionMatch = value.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
    if (fractionMatch) {
      const numerator = parseFloat(fractionMatch[1]);
      const denominator = parseFloat(fractionMatch[2]);
      if (!Number.isNaN(numerator) && !Number.isNaN(denominator) && denominator !== 0) {
        return Math.max(0, Math.min(1, numerator / denominator));
      }
    }

    const numericValue = parseFloat(value);
    if (!Number.isNaN(numericValue)) {
      return numericValue > 1 ? Math.min(1, numericValue / 10) : Math.max(0, Math.min(1, numericValue));
    }
  }

  return undefined;
};

const createPlatformSuggestion = (
  platformKey: string,
  data: EnhancedGenerationResponse | undefined,
  defaults: { title: string; description: string; cta: string; budget?: number },
): PlatformSuggestionPayload => {
  const cleanedTitle =
    typeof data?.title === 'string' && data.title.trim() ? data.title.trim() : defaults.title;
  const cleanedDescription =
    typeof data?.description === 'string' && data.description.trim()
      ? data.description.trim()
      : defaults.description;
  const cleanedCta =
    typeof data?.cta === 'string' && data.cta.trim() ? data.cta.trim() : defaults.cta;

  const confidence =
    parseConfidenceScore(data?.confidence) ??
    parseConfidenceScore(data?.performance_prediction?.target_match) ??
    parseConfidenceScore(data?.performance_prediction?.engagement_score) ??
    0.7;

  return {
    platform: data?.platform ?? platformKey,
    title: cleanedTitle,
    description: cleanedDescription,
    cta: cleanedCta,
    textLimits: data?.textLimits,
    performance_prediction: data?.performance_prediction,
    optimization_tips: data?.optimization_tips,
    audience_insights: data?.audience_insights ?? data?.audience,
    recommended: true,
    confidence: Math.max(0, Math.min(1, confidence)),
    source: data ? 'enhanced-ai-generation' : 'base-ad',
    budget: defaults.budget,
  };
};

export const AIGenerateModal = ({
  open,
  onOpenChange,
  onGenerate,
  selectedPlatforms,
  initialBrief = '',
}: Props) => {
  const brief = initialBrief;
  const impact: ImpactLevel = 'medium';
  const tone: Tone = 'neutral';
  const readingLevel: ReadingLevel = 'standard';
  const [loading, setLoading] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  const [generationSteps, setGenerationSteps] = useState<GenerationStep[]>(getInitialSteps());
  const briefRef = useRef<HTMLTextAreaElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const { user } = useAuth();

  const fetchTimingRecommendations = useCallback(
    async (platformKeys: string[]): Promise<Record<string, string[]>> => {
      const uniquePlatforms = Array.from(
        new Set(
          platformKeys.filter(
            (platform): platform is string => typeof platform === 'string' && platform.trim().length > 0,
          ),
        ),
      );

      if (uniquePlatforms.length === 0) {
        return {};
      }

      const results: Record<string, string[]> = {};

      await Promise.all(
        uniquePlatforms.map(async (platform) => {
          try {
            const { data, error } = await supabase.functions.invoke<AudienceInsightsResponse>(
              'predictive-analytics',
              {
                body: {
                  analysisType: 'audience_insights',
                  adDraft: { target_platform: platform },
                },
              },
            );

            if (error) {
              logger.debug('Timing recommendation request failed', {
                platform,
                error: error.message,
              });
              return;
            }

            const timings = data?.insights?.optimalTiming ?? data?.insights?.timing;
            if (Array.isArray(timings) && timings.length > 0) {
              results[platform] = timings;
            }
          } catch (error) {
            logger.debug('Unable to derive timing recommendations', {
              platform,
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }),
      );

      return results;
    },
    [],
  );

  const updateStep = (key: StepKey, updates: Partial<GenerationStep>) => {
    setGenerationSteps((steps) =>
      steps.map((step) => (step.key === key ? { ...step, ...updates } : step)),
    );
  };



  const convertImageDataToBlob = async (imageData: string): Promise<Blob> => {
    const trimmedData = imageData.trim();
    if (trimmedData.startsWith('data:')) {
      const commaIndex = trimmedData.indexOf(',');
      if (commaIndex === -1) {
        throw new Error('Invalid data URL returned from image generation');
      }
      const metadata = trimmedData.slice(0, commaIndex);
      const base64Data = trimmedData.slice(commaIndex + 1).replace(/\s+/g, '');
      if (!base64Data) {
        throw new Error('Invalid data URL returned from image generation');
      }
      const mimeMatch = metadata.match(/data:(.*);base64/);
      const mimeType = mimeMatch?.[1] || 'image/png';
      const binary = atob(base64Data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }

    const response = await fetch(trimmedData);
    if (!response.ok) {
      throw new Error('Unable to download generated image');
    }
    return await response.blob();
  };

  const ensureValidSession = async () => {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (session && !error) {
      return session;
    }

    const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError || !refreshData.session) {
      throw new Error('Session expired. Please refresh and try again.');
    }
    return refreshData.session;
  };

  const getExtensionFromMime = (mimeType: string | undefined) => {
    if (!mimeType) return 'png';
    const subtype = mimeType.split('/')[1] || 'png';
    return subtype.split('+')[0];
  };

  const uploadGeneratedImage = useCallback(
    async (imageData: string): Promise<string | undefined> => {
      if (!user?.id) {
        toast.warning('Sign in required to save generated images.');
        return undefined;
      }

      try {
        const blob = await convertImageDataToBlob(imageData);
        await ensureValidSession();

        const extension = getExtensionFromMime(blob.type);
        const filePath = `${user.id}/ai-${Date.now()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from('ad-images')
          .upload(filePath, blob, {
            cacheControl: '3600',
            upsert: true,
          });

        if (uploadError) {
          throw uploadError;
        }

        const {
          data: { publicUrl },
        } = supabase.storage.from('ad-images').getPublicUrl(filePath);
        return publicUrl;
      } catch (error) {
        logger.error('Failed to upload AI generated image', error);
        toast.warning(
          'Unable to save the AI generated image. You can upload it manually if needed.',
        );
        return undefined;
      }
    },
    [user?.id],
  );

  useEffect(() => {
    if (open) {
      triggerRef.current = document.activeElement as HTMLElement;
      // Focus first field when modal opens
      setTimeout(() => briefRef.current?.focus(), 0);
      setGenerationSteps(getInitialSteps());
      setFallback(null);
    } else {
      // Return focus to trigger when modal closes
      triggerRef.current?.focus();
    }
  }, [open]);

  async function handleGenerate() {
    if (!brief.trim()) {
      toast.error('Please enter a short description/brief.');
      return;
    }
    setLoading(true);
    setFallback(null);
    setGenerationSteps(getInitialSteps());

    const pickFirstString = (...values: Array<unknown>): string | undefined => {
      for (const value of values) {
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (trimmed.length > 0) {
            return trimmed;
          }
        }
      }
      return undefined;
    };

    try {
      updateStep('assets', {
        status: 'in-progress',
        detail: 'Contacting AI for ad copy',
      });
      const adRes = await supabase.functions.invoke<AdAssetsResponse>('generate-ai-ad', {
        body: {
          businessInfo: brief,
          targetAudience: brief,
          campaignGoals: brief,
          impactLevel: impact,
          platforms: selectedPlatforms,
          tone,
          reading_level: readingLevel,
        },
      });

      if (adRes.error) {
        updateStep('assets', {
          status: 'error',
          detail: adRes.error.message ?? 'Unable to generate ad copy',
        });
        throw adRes.error;
      }

      updateStep('assets', {
        status: 'success',
        detail: 'Ad copy ready',
      });

      const baseTitle = adRes.data?.title ?? 'Discover Amazing Solutions';
      const baseDescription =
        adRes.data?.description ?? 'Transform your business with our innovative approach.';
      const baseCta = adRes.data?.cta_text ?? 'Learn More';

      updateStep('copyPack', {
        status: 'in-progress',
        detail: 'Building supporting copy',
      });
      const packRes = await supabase.functions.invoke<CopyPackResponse>('generate-copy-pack', {
        body: {
          description: brief,
          tone,
          reading_level: readingLevel,
        },
      });

      if (packRes.error) {
        updateStep('copyPack', {
          status: 'error',
          detail: packRes.error.message ?? 'Unable to build copy pack',
        });
        throw packRes.error;
      }

      const packData = packRes.data ?? null;
      updateStep('copyPack', {
        status: 'success',
        detail: 'Copy variations generated',
      });

      updateStep('images', {
        status: 'in-progress',
        detail: 'Requesting AI visuals',
      });

      const platformUniverse =
        selectedPlatforms && selectedPlatforms.length > 0
          ? selectedPlatforms
          : SUPPORTED_PLATFORM_KEYS;
      const uniquePlatforms = Array.from(
        new Set(platformUniverse.length > 0 ? platformUniverse : ['general']),
      );
      if (uniquePlatforms.length === 0) {
        uniquePlatforms.push('general');
      }

      const platformResponses = await Promise.all(
        uniquePlatforms.map(async (platformKey, index) => {
          try {
            const { data, error } = await supabase.functions.invoke<EnhancedGenerationResponse>(
              'enhanced-ai-generation',
              {
                body: {
                  businessInfo: brief,
                  targetAudience: brief,
                  campaignGoals: brief,
                  impactLevel: impact,
                  platform: platformKey,
                  generateImage: index === 0,
                },
              },
            );

            if (error) {
              return { platform: platformKey, data: undefined, error, index };
            }

            return { platform: platformKey, data, error: undefined, index };
          } catch (error) {
            logger.warn('Enhanced AI generation failed', {
              platform: platformKey,
              error: error instanceof Error ? error.message : String(error),
            });
            return { platform: platformKey, data: undefined, error, index };
          }
        }),
      );

      let imageryUnavailable = false;
      const galleryImages: GeneratedImagePayload[] = [];
      const generatedPlatformSuggestions: Record<string, PlatformSuggestionPayload> = {};
      let firstImageErrorDetail: string | undefined;

      for (const { platform, data: enhancedData, error, index } of platformResponses) {
        if (error) {
          const detail =
            error instanceof Error
              ? error.message
              : typeof error === 'object' &&
                error !== null &&
                'message' in error &&
                typeof (error as { message?: unknown }).message === 'string'
                ? String((error as { message?: unknown }).message)
                : undefined;

          if (!firstImageErrorDetail && detail) {
            firstImageErrorDetail = detail;
          }
        }

        if (
          enhancedData?.images &&
          Object.keys(enhancedData.images).length > 0 &&
          galleryImages.length === 0
        ) {
          const flattened = collectGeneratedImages(enhancedData.images);
          if (flattened.length > 0) {
            for (let i = 0; i < flattened.length; i++) {
              updateStep('images', {
                status: 'in-progress',
                detail: `Saving image ${i + 1} of ${flattened.length}`,
              });
              const uploadedUrl = await uploadGeneratedImage(flattened[i].url);
              const finalUrl = uploadedUrl || flattened[i].url;
              if (finalUrl) {
                galleryImages.push({
                  url: finalUrl,
                  ratio: flattened[i].ratio,
                  source: 'ai',
                });
              }
            }
          }
        }

        if (
          index === 0 &&
          (error ||
            enhancedData?.image_generation_failed ||
            !enhancedData?.images ||
            Object.keys(enhancedData.images ?? {}).length === 0)
        ) {
          imageryUnavailable = galleryImages.length === 0;
        }

        generatedPlatformSuggestions[platform] = createPlatformSuggestion(platform, enhancedData, {
          title: baseTitle,
          description: baseDescription,
          cta: baseCta,
        });
      }

      if (galleryImages.length > 0) {
        updateStep('images', {
          status: 'success',
          detail: `Ready with ${galleryImages.length} image${galleryImages.length === 1 ? '' : 's'}`,
        });
      } else {
        imageryUnavailable = true;
        updateStep('images', {
          status: 'error',
          detail: firstImageErrorDetail ?? 'AI did not return any visual options',
        });
      }

      if (imageryUnavailable) {
        toast.warning('AI imagery is currently unavailable. Please upload your own visuals.');
      }

      const rawData = (adRes.data ?? {}) as Record<string, unknown>;

      const normalizedRawCtaUrl = pickFirstString(
        rawData['cta_url'],
        rawData['ctaUrl'],
        rawData['landing_page_url'],
        rawData['landingPageUrl'],
        rawData['cta_link'],
        rawData['url'],
      );

      const servicesArr: string[] = Array.isArray(rawData['services'])
        ? (rawData['services'] as string[])
        : [];

      const budget = [
        rawData['budget'],
        rawData['campaign_budget'],
        rawData['suggested_budget'],
      ].find((value): value is number => typeof value === 'number');

      const audienceDemo =
        typeof rawData['audience_demographics'] === 'string'
          ? (rawData['audience_demographics'] as string)
          : typeof rawData['targeting'] === 'string'
            ? (rawData['targeting'] as string)
            : undefined;

      const targetAudience =
        typeof rawData['target_audience'] === 'string'
          ? (rawData['target_audience'] as string)
          : '';

      if (!generatedPlatformSuggestions.general) {
        generatedPlatformSuggestions.general = createPlatformSuggestion('general', undefined, {
          title: baseTitle,
          description: baseDescription,
          cta: baseCta,
          budget,
        });
      }

      const fallbackAudience = targetAudience || audienceDemo || undefined;
      Object.values(generatedPlatformSuggestions).forEach((suggestion) => {
        if (budget !== undefined && suggestion.budget == null) {
          suggestion.budget = budget;
        }

        const hasAudience =
          typeof suggestion.audience_insights === 'string' &&
          suggestion.audience_insights.trim().length > 0;
        if (!hasAudience && fallbackAudience) {
          suggestion.audience_insights = fallbackAudience;
        }
      });

      const templateImageUrl =
        typeof rawData['image_url'] === 'string'
          ? (rawData['image_url'] as string)
          : typeof rawData['imageUrl'] === 'string'
            ? (rawData['imageUrl'] as string)
            : '';

      const existingImageCandidates = [templateImageUrl].filter((value): value is string =>
        Boolean(value),
      );

      for (const candidate of existingImageCandidates) {
        if (!galleryImages.some((img) => img.url === candidate)) {
          galleryImages.push({ url: candidate, source: 'template' });
        }
      }

      const finalImageUrl = galleryImages[0]?.url ?? '';

      const existingPlatformSuggestions = (() => {
        const suggestions = rawData['platform_suggestions'];
        if (suggestions && typeof suggestions === 'object' && !Array.isArray(suggestions)) {
          return suggestions as Record<string, unknown>;
        }

        const legacyPlatforms = rawData['platforms'];
        if (
          legacyPlatforms &&
          typeof legacyPlatforms === 'object' &&
          !Array.isArray(legacyPlatforms)
        ) {
          return legacyPlatforms as Record<string, unknown>;
        }

        return {};
      })();

      const platformSuggestions = {
        ...existingPlatformSuggestions,
        ...generatedPlatformSuggestions,
      } as Record<string, PlatformSuggestionPayload>;

      const aiUnavailable = rawData['ai_unavailable'] === true;
      const fallbackReason =
        typeof rawData['fallback_reason'] === 'string'
          ? (rawData['fallback_reason'] as string)
          : undefined;

      const primaryPlatformKey = uniquePlatforms[0] ?? 'general';
      const primarySuggestion =
        platformSuggestions[primaryPlatformKey] ??
        platformSuggestions['general'] ??
        (Object.values(platformSuggestions)[0] as PlatformSuggestionPayload | undefined);

      const resolvedTitle =
        (primarySuggestion?.title && primarySuggestion.title.trim()) || baseTitle;
      const resolvedDescription =
        (primarySuggestion?.description && primarySuggestion.description.trim()) ||
        baseDescription;
      const resolvedCta =
        (primarySuggestion?.cta && primarySuggestion.cta.trim()) || baseCta;
      const resolvedAudience =
        targetAudience ||
        (typeof primarySuggestion?.audience_insights === 'string'
          ? primarySuggestion.audience_insights
          : audienceDemo ?? '');

      const payload: GenerationResult = {
        title: resolvedTitle,
        description: resolvedDescription,
        cta_text: resolvedCta,
        cta_url: normalizedRawCtaUrl ?? undefined,
        services_text: servicesArr.join(', '),
        target_audience: resolvedAudience,
        image_url: finalImageUrl,
        impactLevel: adRes.data?.impactLevel ?? impact,
        impactPercentage:
          adRes.data?.impactPercentage ?? { low: 65, medium: 78, high: 87, ultra: 95 }[impact],
        ai_unavailable: aiUnavailable,
        fallback_reason: fallbackReason,
        budget: budget,
        audience_demographics: audienceDemo,
        platform_suggestions: platformSuggestions,
        rsa: packData?.rsa,
        hashtags: packData?.hashtags,
        images: galleryImages.length > 0 ? galleryImages : undefined,
      };

      updateStep('analysis', {
        status: 'in-progress',
        detail: 'Reviewing policy and performance',
      });

      // Policy linting and creative scoring
      const content = `${payload.title} ${payload.description} ${payload.cta_text}`;
      const lint = lintAdContent(content, primaryPlatformKey);
      if (lint.violations.length > 0) {
        lint.violations.forEach((v) => toast.error(v.message));
        await logPolicyViolations(lint.violations, user?.id);
      }
      const readingEase = calculateReadingEase(payload.description);
      const scoreResult = computeCreativeScore({
        hookStrength: payload.title ? 1 : 0,
        valueClarity: payload.description ? 1 : 0,
        visualContrast: payload.image_url ? 1 : 0.5,
        ctaVisibility: payload.cta_text ? 1 : 0,
        claimRisk: lint.violations.filter((v) => v.type === 'forbidden_claim').length ? 1 : 0,
        policyRisk: lint.violations.length ? 1 : 0,
        readingEase,
      });
      toast.info(`Creative score: ${scoreResult.score}`, {
        description: Object.entries(scoreResult.breakdown)
          .map(([k, v]) => `${k}: ${v.toFixed(1)}`)
          .join(', '),
      });
      try {
        await supabase.from('creative_score_history').insert({
          user_id: user?.id,
          score: scoreResult.score,
          breakdown: scoreResult.breakdown,
          created_at: new Date().toISOString(),
        });
      } catch (error) {
        logger.debug('Failed to persist creative score', error);
        // Non-blocking
      }

      payload.creativeScore = scoreResult.score;
      payload.creativeBreakdown = scoreResult.breakdown;
      payload.policyViolations = lint.violations;

      let timingRecommendations: Record<string, string[]> | undefined;
      const platformKeys = Object.keys(platformSuggestions);
      if (platformKeys.length > 0) {
        updateStep('analysis', {
          detail: 'Deriving optimal posting windows',
        });
        try {
          const timings = await fetchTimingRecommendations(platformKeys);
          if (Object.keys(timings).length > 0) {
            payload.timingRecommendations = timings;
            timingRecommendations = timings;
          }
        } catch (error) {
          logger.debug('Failed to capture timing recommendations', {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      updateStep('analysis', {
        status: 'success',
        detail: 'Insights ready',
      });

      if (timingRecommendations && Object.keys(timingRecommendations).length > 0) {
        const timingSummary = Object.entries(timingRecommendations)
          .slice(0, 3)
          .map(([platform, slots]) => `${formatPlatformLabel(platform)}: ${slots.slice(0, 3).join(', ')}`)
          .join(' • ');
        if (timingSummary) {
          toast.info('Suggested posting windows ready', {
            description: timingSummary,
          });
        }
      }

      if (aiUnavailable) {
        setFallback(fallbackReason || 'AI unavailable');
        toast.warning('Generated using template (AI unavailable)');
      } else {
        toast.success('Ad assets generated!');
      }

      onGenerate(payload);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Unexpected error';
      setFallback(message);
      toast.error('Failed to generate ad assets. Using template instead.');
      setGenerationSteps((steps) =>
        steps.map((step) =>
          step.status === 'success'
            ? step
            : {
                ...step,
                status: 'error',
                detail: step.detail ?? message,
              },
        ),
      );
      onGenerate({
        title: 'Discover Amazing Solutions',
        description: 'Transform your business with our innovative approach.',
        cta_text: 'Learn More',
        services_text: 'Consulting, Implementation, Support',
        target_audience: 'Prospective customers',
        image_url: '',
        impactLevel: impact,
        impactPercentage: { low: 65, medium: 78, high: 87, ultra: 95 }[impact],
        ai_unavailable: true,
        fallback_reason: message,
        budget: undefined,
        audience_demographics: undefined,
        platform_suggestions: {},
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v: boolean) => !loading && onOpenChange(v)}>
      <DialogContent
        className="flex h-screen max-h-screen max-w-[90vh] flex-col overflow-hidden rounded-none border-none bg-transparent p-0 sm:h-[90vh] sm:max-h-[90vh] sm:w-[min(92vw,960px)] sm:max-w-4xl sm:rounded-3xl"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>AI Campaign Generator</DialogTitle>
          <DialogDescription>
            Collaborate with the assistant to produce campaign assets, insights, and next steps.
          </DialogDescription>
        </DialogHeader>
        <div className="flex h-full min-h-0 flex-col sm:rounded-3xl sm:bg-transparent">
          <ScrollArea className="flex-1 overflow-y-auto rounded-none border-0 bg-background sm:rounded-3xl sm:border sm:border-border/60 sm:bg-background/95 sm:shadow-xl sm:backdrop-blur [&_[data-orientation=vertical]>div]:bg-primary [&_[data-orientation=horizontal]>div]:bg-primary">
            <div className="flex min-h-full flex-col gap-5 p-5 pb-28 sm:p-8 sm:pb-10">
              {fallback && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {fallback}
                </div>
              )}

              {(loading || generationSteps.some((step) => step.status !== 'pending')) && (
                <div className="rounded-xl border border-border/70 bg-card/50 p-4 shadow-sm sm:p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Generation progress</p>
                      <p className="text-xs text-muted-foreground">
                        Follow each stage while Anabel prepares your campaign assets.
                      </p>
                    </div>
                    <span className="text-xs font-medium text-primary">
                      {loading ? 'Generating…' : 'Complete'}
                    </span>
                  </div>
                  <div className="mt-4 space-y-3">
                    {generationSteps.map((step) => {
                      const Icon =
                        step.status === 'success'
                          ? CheckCircle2
                          : step.status === 'error'
                            ? AlertTriangle
                            : step.status === 'in-progress'
                              ? Loader2
                              : Circle;
                      const iconClasses = cn(
                        'h-4 w-4 mt-0.5',
                        step.status === 'success' && 'text-emerald-500',
                        step.status === 'error' && 'text-red-500',
                        step.status === 'in-progress' && 'text-primary animate-spin',
                        step.status === 'pending' && 'text-muted-foreground',
                      );
                      return (
                        <div key={step.key} className="flex items-start gap-3">
                          <Icon className={iconClasses} />
                          <div>
                            <p className="text-sm font-medium text-foreground">{step.label}</p>
                            <p className="text-xs text-muted-foreground">
                              {step.detail ?? 'Standing by'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-dashed border-primary/40 bg-card/50 p-6 shadow-sm">
                <div className="flex flex-col gap-3 text-sm">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-primary font-semibold">
                      Generative AI
                    </p>
                    <h3 className="text-xl font-semibold text-foreground">
                      Meet Anabel on the Agent page
                    </h3>
                    <p className="text-muted-foreground">
                      The autonomous agent now lives on its own page. Long-form briefs, bundled AI
                      credits, and automatic publishing flow through <span className="font-medium">/ai-generate</span>.
                    </p>
                  </div>
                  <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                    <li>Share one brief and receive copy, imagery, and video in a single thread.</li>
                    <li>Track Vertex video renders without leaving the Agent workspace.</li>
                    <li>Spend from the shared AI credit pool with transparent usage.</li>
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild className="bg-gradient-primary text-white">
                      <Link to="/ai-generate">Open AI Generate</Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link to="/credits">View AI Credits</Link>
                    </Button>
                  </div>
                </div>
              </div>

              <p className="text-xs text-muted-foreground text-center">
                Tip: Provide your product, audience, and goal in one message for the most tailored output.
              </p>
            </div>
            <div className="sticky inset-x-0 bottom-0 flex justify-center border-t border-border/60 bg-background/95 px-5 pb-5 pt-4 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:px-8 sm:pb-0 sm:pt-0 sm:backdrop-blur-0 sm:justify-end">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={loading}
                className="w-full bg-background sm:w-auto"
              >
                Close
              </Button>
              <Button
                data-testid="ai-generate-modal-generate"
                onClick={() => void handleGenerate()}
                disabled={loading}
                className="sr-only"
              >
                Generate
              </Button>
            </div>
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
};

