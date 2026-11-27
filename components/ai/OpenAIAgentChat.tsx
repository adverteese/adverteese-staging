// @ts-nocheck
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import Image from 'next/image';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { PlatformKey } from '@/components/ads/PlatformAdapters';
import { PUBLISHING_PLATFORMS } from '@/constants/platforms';
import {
  Sparkles,
  Loader2,
  Send,
  Play,
  Download,
  ThumbsUp,
  ThumbsDown,
  Info,
  XCircle,
  X,
  UploadCloud,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import LessonPicker from '@/components/ai/LessonPicker';
import { cn } from '@/lib/utils';
import { fetchRelatedAds, type RelatedAdMatch } from '@/utils/relatedAds';

type MessageRole = 'user' | 'assistant';
interface AgentStep {
  id: string;
  label: string;
  status: 'in_progress' | 'completed' | 'failed';
  detail?: string;
  durationMs?: number;
}
interface PrecheckMessagePayload {
  relatedAds: RelatedAdMatch[];
  resolvedAction?: 'recreate' | 'reject';
}
interface AdCopyAsset {
  headline: string;
  body: string;
  cta: string;
  audience: string;
  audiencePlatforms?: {
    platform: string;
    segments: { segment: string; type: string }[];
  }[];
  bullets?: string[];
  tone?: string;
  metrics?: Record<string, unknown>;
  adTitle?: string;
  shortDescription?: string;
  category?: string;
  servicesProducts?: string[];
}
interface ImageAsset {
  url: string;
  prompt: string;
  provider: string;
}
interface VideoAsset {
  status: 'ready' | 'processing' | 'failed';
  url?: string;
  prompt: string;
  provider: string;
  durationSeconds: number;
  thumbnailUrl?: string;
  jobId?: string;
  errorMessage?: string;
}
export interface AgentAssets {
  adCopy?: AdCopyAsset;
  image?: ImageAsset;
  video?: VideoAsset;
  gallery?: string[];
}
type AICreditType = 'text' | 'image' | 'video';
export interface CreditEvent {
  id: string;
  type: AICreditType | 'bundle';
  amount: number;
  description: string;
  status: 'estimated' | 'debited' | 'blocked' | 'skipped';
  occurredAt: string;
  detail?: string;
}

export interface CreditBreakdown {
  estimatedTotal: number;
  chargedTotal: number;
  remainingCredits?: number;
  events: CreditEvent[];
}

export interface CreditErrorInfo {
  type?: AICreditType | 'bundle';
  requiredCredits?: number;
  remainingCredits?: number;
  planName?: string | null;
  detail?: string;
}

export interface AgentResponse {
  ok: boolean;
  message: string;
  assets: AgentAssets;
  steps: AgentStep[];
  suggestions: string[];
  timestamp: string;
  adId?: string;
  creditBreakdown?: CreditBreakdown;
  creditError?: CreditErrorInfo;
  // Present when this ad qualified for the trust-tier fast lane on a
  // connected ad account. The ad was saved as pending_approval, not
  // auto-published — the client still has to choose.
  fastLaneOffer?: { adId: string };
}
type PlatformOption = PlatformKey;
interface ConversationMessage {
  id: string;
  role: MessageRole;
  content: string;
  assets?: AgentAssets;
  steps?: AgentStep[];
  suggestions?: string[];
  precheck?: PrecheckMessagePayload;
  fastLaneOffer?: { adId: string; resolved?: 'publish_now' | 'keep_in_review' };
  timestamp: Date;
}
interface CampaignSettings {
  dailyAdRate?: number;
  ctaUrl?: string;
  startDate?: string;
  endDate?: string;
  targetLocations?: string[];
  objective?: string;
}
export interface CampaignRequestContext {
  chatMode: boolean;
  requestedAssets: {
    text: number;
    image: number;
    video: number;
  };
  prompt: string;
}
interface PendingPublishContext {
  copy?: AgentAssets['adCopy'];
  image?: AgentAssets['image'];
  gallery?: string[];
  selectedPlatforms: PlatformOption[];
  campaignSettings?: CampaignSettings;
  userId?: string;
  // The ad this chat is currently correcting, if any — carried through to
  // the backend so that when the pending video job finishes, the result
  // updates that same ad row instead of creating a new one.
  activeAdId?: string;
  platformConfigs?: Record<
    PlatformOption,
    {
      startDate?: string;
      endDate?: string;
      budget?: number;
      ctaUrl?: string;
      locations?: string;
    }
  >;
}
interface OpenAIAgentChatProps {
  className?: string;
  heading?: string;
  description?: string;
  onCampaignGenerated?: (response: AgentResponse) => void;
  onCampaignRequested?: (context: CampaignRequestContext) => boolean | Promise<boolean>;
  uploadTitle?: string;
  uploadDescription?: string;
  uploadCta?: string;
  /**
   * Optional callback invoked whenever the set of selected publishing platforms
   * changes. This allows parent components (e.g. the Agent page) to track
   * which channels the user has opted into for auto‑publishing. If provided,
   * the current list of platforms will be passed to this function whenever
   * a platform is toggled.
   */
  onPlatformsSelected?: (platforms: PlatformOption[]) => void;
  availablePlatforms?: PlatformOption[];
  connectedPlatforms?: PlatformOption[];
  requireConnectedAccounts?: boolean;
  platformsLoading?: boolean;
  campaignSettings?: CampaignSettings;
  presetSuggestions?: string[];
  disabledReason?: string;
}
const assistantName = 'Anabel';
const INITIAL_MESSAGE: ConversationMessage = {
  id: 'initial',
  role: 'assistant',
  content: `Hello! I'm ${assistantName}, your generative AI assistant. Ask me anything from brainstorming concepts and researching topics to crafting copy, images or short videos. Just let me know how I can help!`,
  timestamp: new Date(),
};
const MAX_HISTORY = 20;
const STORAGE_KEY_MESSAGES = 'openai-agent-chat-messages';
const STORAGE_KEY_SUGGESTIONS = 'openai-agent-chat-suggestions';
const DEFAULT_PRESET_SUGGESTIONS = [
  'Create a campaign for a new product launch with assets',
  `Create a campaign for my brand "Adverteese", our brand color is orange, we are into advertising and software development`,
];
const CREATION_VERBS = /\b(create|generate)\b/i;
const ASSET_REQUEST_VERBS =
  /\b(generate|create|make|produce|render|design|craft|build|need|want|show|draft)\b/i;
const VIDEO_KEYWORDS = /\b(video|clip|footage|reel|animation)\b/i;
const IMAGE_KEYWORDS = /\b(image|visual|graphic|picture|artwork|render|photo|poster)\b/i;
const CREATIVE_KEYWORDS = /\b(creative|asset|visual|ad|campaign)\b/i;
const VIDEO_POLL_INTERVAL_MS = 5000;
const VIDEO_POLL_TIMEOUT_MS = 4 * 60 * 1000;
const VIDEO_PROGRESS_ESTIMATE_MS = 90_000;
const VIDEO_PROGRESS_MIN = 6;
const detectAssetIntent = (message: string) => {
  const normalized = message.toLowerCase();
  const mentionsCreateOrGenerate = CREATION_VERBS.test(normalized);
  if (!mentionsCreateOrGenerate) {
    return {
      forceCampaign: false,
      requestedAssets: {},
    };
  }
  const mentionsVerb = ASSET_REQUEST_VERBS.test(normalized);
  const mentionsVideo = VIDEO_KEYWORDS.test(normalized);
  const mentionsImage = IMAGE_KEYWORDS.test(normalized);
  const mentionsCreative = CREATIVE_KEYWORDS.test(normalized);
  const forceCampaign = mentionsVerb && (mentionsVideo || mentionsImage || mentionsCreative);
  const requestedAssets: { video?: true; image?: true } = {};
  if (forceCampaign && mentionsVideo) {
    requestedAssets.video = true;
  }
  if (forceCampaign && mentionsImage) {
    requestedAssets.image = true;
  }
  return {
    forceCampaign,
    requestedAssets,
  };
};
const OpenAIAgentChat: React.FC<OpenAIAgentChatProps> = ({
  className,
  heading = assistantName,
  description = `${assistantName} is your campaign co-pilot for research, brainstorming, copywriting, images, and short videos.`,
  onCampaignGenerated,
  onCampaignRequested,
  uploadTitle = 'Attach image reference',
  uploadDescription = "Drop brand, or product snapshot, I'll pull them into the next response.",
  uploadCta = 'Upload image',
  onPlatformsSelected,
  availablePlatforms,
  connectedPlatforms,
  requireConnectedAccounts = true,
  platformsLoading = false,
  campaignSettings,
  presetSuggestions,
  disabledReason,
}) => {
  const sanitizedPresetSuggestions = Array.isArray(presetSuggestions)
    ? presetSuggestions
        .map((suggestion) => suggestion.trim())
        .filter((suggestion) => suggestion.length > 0)
    : undefined;
  const defaultSuggestions =
    sanitizedPresetSuggestions && sanitizedPresetSuggestions.length > 0
      ? sanitizedPresetSuggestions
      : DEFAULT_PRESET_SUGGESTIONS;
  const { user } = useAuth();
  const [messages, setMessages] = useState<ConversationMessage[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY_MESSAGES);
        if (raw) {
          const parsed: (ConversationMessage & { timestamp: string })[] = JSON.parse(raw);
          return parsed.map((msg) => ({ ...msg, timestamp: new Date(msg.timestamp) }));
        }
      } catch (err) {
        console.error('Failed to load stored messages', err);
      }
    }
    return [INITIAL_MESSAGE];
  });
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY_SUGGESTIONS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (err) {
        console.error('Failed to load stored suggestions', err);
      }
    }
    return defaultSuggestions;
  });
  const displayedSuggestions = suggestions.length > 0 ? suggestions : defaultSuggestions;
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down'>>({});
  const [excludedLessonIds, setExcludedLessonIds] = useState<string[]>([]);
  const [autoSend, setAutoSend] = useState(false);
  const [detailsVisible, setDetailsVisible] = useState<Record<string, boolean>>({});
  const [pendingJobs, setPendingJobs] = useState<
    {
      messageId: string;
      jobId: string;
      prompt?: string;
      startedAt: number;
      context?: PendingPublishContext;
    }[]
  >([]);
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<Record<string, string>>({});
  const [selectedPlatforms, setSelectedPlatforms] = useState<PlatformOption[]>([]);
  const lastEmittedPlatformsRef = useRef('');
  const resolvedPlatformOptions = useMemo(() => {
    if (Array.isArray(availablePlatforms)) {
      const allowedSet = new Set(availablePlatforms);
      return PUBLISHING_PLATFORMS.filter((platform) => allowedSet.has(platform.id));
    }
    return PUBLISHING_PLATFORMS;
  }, [availablePlatforms]);
  const availablePlatformSet = useMemo(
    () => new Set(resolvedPlatformOptions.map((platform) => platform.id)),
    [resolvedPlatformOptions],
  );
  const connectedPlatformSet = useMemo(
    () => {
      if (!requireConnectedAccounts) {
        return new Set(
          resolvedPlatformOptions
            .map((platform) => platform.id)
            .filter((platform): platform is PlatformOption => availablePlatformSet.has(platform)),
        );
      }
      return new Set(
        (Array.isArray(connectedPlatforms)
          ? connectedPlatforms
          : resolvedPlatformOptions.map((p) => p.id)
        ).filter((platform): platform is PlatformOption => availablePlatformSet.has(platform)),
      );
    },
    [availablePlatformSet, connectedPlatforms, requireConnectedAccounts, resolvedPlatformOptions],
  );
  useEffect(() => {
    if (platformsLoading) {
      return;
    }
    setSelectedPlatforms((prev) => {
      if (!prev.length) {
        return prev;
      }
      const filtered = prev.filter((platform) =>
        availablePlatformSet.has(platform) &&
        (!requireConnectedAccounts || connectedPlatformSet.has(platform))
      );
      if (filtered.length === prev.length) {
        return prev;
      }
      return filtered;
    });
  }, [availablePlatformSet, connectedPlatformSet, platformsLoading, requireConnectedAccounts]);
  useEffect(() => {
    if (typeof onPlatformsSelected !== 'function') {
      return;
    }
    const signature = [...selectedPlatforms].sort().join('|');
    if (signature === lastEmittedPlatformsRef.current) {
      return;
    }
    lastEmittedPlatformsRef.current = signature;
    try {
      onPlatformsSelected(selectedPlatforms);
    } catch (err) {
      console.error('Error in onPlatformsSelected callback', err);
    }
  }, [onPlatformsSelected, selectedPlatforms]);
  const [isChatMode, setIsChatMode] = useState(false);
  const [modeNotice, setModeNotice] = useState<{
    type: 'chat' | 'generate';
    message: string;
  } | null>(null);
  const [adSuccess, setAdSuccess] = useState<{ adId: string } | null>(null);
  // Confirmation step before "Clear chat" actually wipes the conversation —
  // the chat (and whatever draft ad it's currently correcting) is lost for
  // good once confirmed, so this is a deliberate speed bump, not a toggle.
  const [showClearChatConfirm, setShowClearChatConfirm] = useState(false);
  const [lastErrorMessage, setLastErrorMessage] = useState<string | null>(null);

  // The pricing and scheduling settings live on the Agent page.
  // Campaign cost and credit deduction are handled by the parent component,
  // so no pricing state is tracked in this chat component.

  const pollingJobsRef = useRef(new Set<string>());
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const lastAgentResponseRef = useRef<AgentResponse | null>(null);
  const modeNoticeTimeoutRef = useRef<number | null>(null);
  const [, setProgressPulse] = useState(0);
  const [requestStartedAt, setRequestStartedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!scrollAreaRef.current || messages.length === 0) return;
    const viewport = scrollAreaRef.current.querySelector('[data-radix-scroll-area-viewport]');
    if (viewport instanceof HTMLElement) {
      viewport.scrollTo({
        top: viewport.scrollHeight,
        behavior: messages.length > 1 ? 'smooth' : 'auto',
      });
    }
  }, [messages]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const serialised = JSON.stringify(
        messages.map((msg) => ({
          ...msg,
          timestamp: msg.timestamp.toISOString(),
          assets: msg.assets ? JSON.parse(JSON.stringify(msg.assets)) : undefined,
        })),
      );
      window.localStorage.setItem(STORAGE_KEY_MESSAGES, serialised);
      window.localStorage.setItem(STORAGE_KEY_SUGGESTIONS, JSON.stringify(suggestions));
    } catch (err) {
      console.error('Failed to persist conversation', err);
    }
  }, [messages, suggestions]);

  useEffect(() => {
    const id = window.setInterval(() => setProgressPulse(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (modeNoticeTimeoutRef.current) {
        window.clearTimeout(modeNoticeTimeoutRef.current);
        modeNoticeTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingJobs.length) return;
    pendingJobs.forEach(({ messageId, jobId, prompt, startedAt, context }) => {
      if (pollingJobsRef.current.has(jobId)) return;
      pollingJobsRef.current.add(jobId);
      const poll = async () => {
        const start = startedAt || Date.now();
        const markDone = (
          video?: AgentAssets['video'],
          responseAdId?: string,
          responseFastLaneOffer?: { adId: string },
        ) => {
          setPendingJobs((prev) => prev.filter((job) => job.jobId !== jobId));
          if (video) {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === messageId
                  ? {
                      ...msg,
                      assets: {
                        ...msg.assets,
                        video: {
                          ...(msg.assets?.video ?? {}),
                          ...video,
                          prompt: video.prompt || msg.assets?.video?.prompt || '',
                        },
                      },
                      fastLaneOffer: responseFastLaneOffer ?? msg.fastLaneOffer,
                    }
                  : msg,
              ),
            );
            const existingResponse = lastAgentResponseRef.current;
            const mergedResponse: AgentResponse = existingResponse
              ? {
                  ...existingResponse,
                  assets: {
                    ...existingResponse.assets,
                    video: {
                      ...(existingResponse.assets?.video ?? {}),
                      ...video,
                    },
                  },
                  adId: responseAdId ?? existingResponse.adId,
                  timestamp: new Date().toISOString(),
                }
              : {
                  ok: true,
                  message: '',
                  assets: { video },
                  steps: [],
                  suggestions: [],
                  timestamp: new Date().toISOString(),
                  adId: responseAdId,
                };
            lastAgentResponseRef.current = mergedResponse;
            if (onCampaignGenerated) {
              onCampaignGenerated(mergedResponse);
            }
            if (responseAdId) {
              setAdSuccess((prev) => (prev?.adId === responseAdId ? prev : { adId: responseAdId }));
            }
            // No credit deduction in this component. Any cost handling
            // is managed by the parent page.
          }
          setIsLoading(false);
          setRequestStartedAt(null);
        };
        try {
          while (Date.now() - start < VIDEO_POLL_TIMEOUT_MS) {
            const { data, error } = await supabase.functions.invoke<AgentResponse>(
              'openai-campaign-agent',
              {
                body: {
                  jobId,
                  videoPrompt: prompt,
                  pendingAd: context
                    ? {
                        ...context,
                        selectedPlatforms: context.selectedPlatforms ?? [],
                      }
                    : undefined,
                  userId: context?.userId ?? user?.id,
                },
              },
            );
            if (error) {
              console.error('Video polling error:', error);
              markDone({
                status: 'failed',
                prompt: prompt || '',
                provider: 'veo-3.1-generate-preview',
                durationSeconds: 8,
                errorMessage: typeof error === 'string' ? error : undefined,
              });
              return;
            }
            const videoAsset = data?.assets?.video;
            if (videoAsset) {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === messageId
                    ? {
                        ...msg,
                        assets: {
                          ...msg.assets,
                          video: {
                            ...(msg.assets?.video ?? {}),
                            ...videoAsset,
                            prompt: videoAsset.prompt || msg.assets?.video?.prompt || '',
                          },
                        },
                      }
                    : msg,
                ),
              );
              if (videoAsset.status === 'ready' || videoAsset.status === 'failed') {
                markDone(videoAsset, data?.adId, data?.fastLaneOffer);
                return;
              }
            } else {
              console.debug('Video polling: no asset yet, continuing', { jobId });
            }
            await new Promise((resolve) => setTimeout(resolve, VIDEO_POLL_INTERVAL_MS));
          }
          markDone({
            status: 'failed',
            prompt: prompt || '',
            provider: 'veo-3.1-generate-preview',
            durationSeconds: 8,
            jobId,
          });
        } catch (err) {
          console.error('Error while polling video:', err);
          markDone({
            status: 'failed',
            prompt: prompt || '',
            provider: 'veo-3.1-generate-preview',
            durationSeconds: 8,
            jobId,
            errorMessage: err instanceof Error ? err.message : String(err),
          });
        } finally {
          pollingJobsRef.current.delete(jobId);
        }
      };
      poll();
    });
  }, [pendingJobs, onCampaignGenerated, user]);

  // No pricing calculations are needed in this component. Cost and credit
  // management are handled by the parent Agent page.

  const isChatDisabled = Boolean(disabledReason);
  const pendingPrecheckRef = useRef<{
    prompt: string;
    intent: ReturnType<typeof detectAssetIntent>;
    requestedAssets: CampaignRequestContext['requestedAssets'];
    messageId: string;
  } | null>(null);
  const [isPrecheckLoading, setIsPrecheckLoading] = useState(false);
  const [fastLaneLoadingAdId, setFastLaneLoadingAdId] = useState<string | null>(null);

  const updatePrecheckMessage = useCallback(
    (messageId: string, action: PrecheckMessagePayload['resolvedAction']) => {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId && msg.precheck
            ? { ...msg, precheck: { ...msg.precheck, resolvedAction: action } }
            : msg,
        ),
      );
    },
    [],
  );

  const runGeneration = useCallback(
    async ({
      prompt,
      intent,
      requestedAssets,
      seedAdId,
      historyMessages,
    }: {
      prompt: string;
      intent: ReturnType<typeof detectAssetIntent>;
      requestedAssets: CampaignRequestContext['requestedAssets'];
      seedAdId?: string;
      historyMessages: ConversationMessage[];
    }) => {
      if (typeof onCampaignRequested === 'function') {
        try {
          const allowed = await onCampaignRequested({
            chatMode: isChatMode,
            requestedAssets,
            prompt,
          });
          if (allowed === false) {
            return;
          }
        } catch (err) {
          console.error('Error in onCampaignRequested callback', err);
          return;
        }
      }
      setIsLoading(true);
      setRequestStartedAt(Date.now());
      // Reset any previous state related to pending jobs. Credit deductions are not
      // managed by this component, so nothing to reset here.
      try {
        let referenceImageUrl: string | null = null;
        if (uploadedFiles.length > 0) {
          setIsUploading(true);
          referenceImageUrl = await uploadReferenceImage(uploadedFiles[0]);
          setIsUploading(false);
        }
        const payloadHistory = historyMessages
          .filter((message) => !message.precheck)
          .slice(-MAX_HISTORY)
          .map((message) => ({ role: message.role, content: message.content }));
        const attachmentsMeta =
          uploadedFiles.length > 0
            ? uploadedFiles.map((file) => ({
                name: file.name,
                size: file.size,
                type: file.type,
              }))
            : undefined;
        const platformConfigs =
          selectedPlatforms.length && campaignSettings
            ? selectedPlatforms.reduce<
                Record<
                  PlatformOption,
                  {
                    startDate?: string;
                    endDate?: string;
                    budget?: number;
                    ctaUrl?: string;
                    locations?: string;
                  }
                >
              >(
                (acc, platform) => {
                  acc[platform] = {
                    startDate: campaignSettings.startDate,
                    endDate: campaignSettings.endDate,
                    budget: campaignSettings.dailyAdRate,
                    ctaUrl: campaignSettings.ctaUrl,
                    locations: campaignSettings.targetLocations?.join(', '),
                  };
                  return acc;
                },
                {} as Record<
                  PlatformOption,
                  {
                    startDate?: string;
                    endDate?: string;
                    budget?: number;
                    ctaUrl?: string;
                    locations?: string;
                  }
                >,
              )
            : undefined;
        const metadata: Record<string, unknown> = {
          // If chat mode is enabled, instruct the backend to stay conversational.
          ...(isChatMode
            ? {
                chatMode: true,
                forceCampaign: false,
                requestedAssets: { image: false, video: false },
              }
            : intent.forceCampaign || intent.requestedAssets.image || intent.requestedAssets.video
              ? { ...intent }
              : {}),
          // Pass along any uploaded images. The backend uses this for image generation.
          ...(referenceImageUrl ? { userImages: [referenceImageUrl] } : {}),
          // Indicate to the backend that the provided image should be used when generating the video.
          ...(referenceImageUrl ? { imageToVideo: true } : {}),
          // Also include which platforms the user has selected for publishing.
          ...(selectedPlatforms.length ? { selectedPlatforms } : {}),
          ...(typeof campaignSettings?.dailyAdRate === 'number' &&
          !Number.isNaN(campaignSettings.dailyAdRate)
            ? { dailyAdRate: campaignSettings.dailyAdRate }
            : {}),
          ...(campaignSettings?.ctaUrl ? { ctaUrl: campaignSettings.ctaUrl } : {}),
          ...(campaignSettings?.startDate ? { startDate: campaignSettings.startDate } : {}),
          ...(campaignSettings?.endDate ? { endDate: campaignSettings.endDate } : {}),
          ...(campaignSettings?.targetLocations?.length
            ? { targetLocations: campaignSettings.targetLocations }
            : {}),
          ...(campaignSettings?.objective ? { objective: campaignSettings.objective } : {}),
          ...(platformConfigs ? { platformConfigs } : {}),
          ...(excludedLessonIds.length ? { excludedLessonIds } : {}),
          ...(seedAdId ? { seedAdId, seedAction: 'recreate' } : {}),
          // When this chat already has an ad from an earlier turn, send its
          // id so the backend updates that same record instead of creating
          // a new, disconnected one for every correction. Never set this
          // for an explicit "recreate from an old ad" request (seedAdId) —
          // that always starts a fresh ad.
          ...(!seedAdId && adSuccess?.adId
            ? { activeAdId: adSuccess.adId }
            : {}),
        };
        const requestBody = {
          message: prompt,
          history: payloadHistory,
          userId: user?.id,
          attachments: attachmentsMeta,
          ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
        };
        const { data, error } = await supabase.functions.invoke<AgentResponse>(
          'openai-campaign-agent',
          { body: requestBody },
        );
        if (error) {
          throw error;
        }
        const assistantMessage: ConversationMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: data?.message ?? "I couldn't generate a campaign this time. Please try again.",
          assets: data?.assets,
          steps: data?.steps,
          suggestions: data?.suggestions,
          fastLaneOffer: data?.fastLaneOffer,
          timestamp: data?.timestamp ? new Date(data.timestamp) : new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
        if (data?.suggestions?.length) {
          setSuggestions(data.suggestions.slice(0, 4));
        }
        if (data) {
          if (data.ok) {
            setLastErrorMessage(null);
          } else if (data.creditError?.detail) {
            setLastErrorMessage(data.creditError.detail);
          } else if (data.message) {
            setLastErrorMessage(data.message);
          }
          lastAgentResponseRef.current = data;
          const maybeVideo = data.assets?.video;
          if (!maybeVideo || maybeVideo.status !== 'processing') {
            // Notify the parent that the campaign has been generated. The parent
            // component is responsible for handling costs and credit deductions.
            if (onCampaignGenerated) {
              onCampaignGenerated(data);
            }
          }
          if (data.adId) {
            setAdSuccess((prev) => (prev?.adId === data.adId ? prev : { adId: data.adId! }));
          }
        }
        const videoAsset = data?.assets?.video;
        if (videoAsset && videoAsset.status === 'processing' && videoAsset.jobId) {
          const pendingContext: PendingPublishContext = {
            copy: data?.assets?.adCopy,
            image: data?.assets?.image,
            gallery: data?.assets?.gallery,
            selectedPlatforms,
            campaignSettings,
            userId: user?.id,
            // Only carry the active ad id forward when this wasn't an
            // explicit "recreate from an old reference ad" request — that
            // flow should always produce its own new ad, not overwrite the
            // reference it was seeded from.
            activeAdId: seedAdId ? undefined : adSuccess?.adId,
            platformConfigs,
          };
          setPendingJobs((prev) => [
            ...prev,
            {
              messageId: assistantMessage.id,
              jobId: videoAsset.jobId,
              prompt: videoAsset.prompt,
              startedAt: Date.now(),
              context: pendingContext,
            },
          ]);
        } else {
          setIsLoading(false);
          setRequestStartedAt(null);
        }
        setUploadedFiles([]);
      } catch (error) {
        const friendlyError = extractErrorMessage(error);
        const fallback: ConversationMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: friendlyError
            ? `I'm ${assistantName}, and I couldn't run that request: ${friendlyError}`
            : `I'm ${assistantName}, and I'm having trouble reaching the AI engine right now. Double-check your request and try again in a moment.`,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, fallback]);
        if (friendlyError) {
          setLastErrorMessage(friendlyError);
        }
        console.error('openai-campaign-agent error:', error);
        setIsLoading(false);
        setRequestStartedAt(null);
      }
    },
    [
      adSuccess,
      campaignSettings,
      isChatMode,
      onCampaignGenerated,
      onCampaignRequested,
      selectedPlatforms,
      setSuggestions,
      uploadedFiles,
      user?.id,
    ],
  );

  const handleSubmit = async () => {
    if (isChatDisabled) return;
    const trimmed = input.trim();
    if (!trimmed || isLoading || isUploading || isPrecheckLoading) return;
    if (pendingPrecheckRef.current) return;
    const intent = detectAssetIntent(trimmed);
    const requestedAssetCounts: CampaignRequestContext['requestedAssets'] = {
      text: isChatMode ? 0 : 1,
      image: !isChatMode && intent.requestedAssets.image === false ? 0 : 1,
      video: !isChatMode && intent.requestedAssets.video === false ? 0 : 1,
    };
    const userMessage: ConversationMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date(),
    };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    if (!isChatMode && requestedAssetCounts.text > 0) {
      setIsPrecheckLoading(true);
      try {
        const relatedAds = user?.id
          ? await fetchRelatedAds({
              supabase,
              userId: user.id,
              prompt: trimmed,
              targetLocations: campaignSettings?.targetLocations ?? [],
              limit: 3,
            })
          : [];
        if (relatedAds.length > 0) {
          const precheckMessage: ConversationMessage = {
            id: `assistant-precheck-${Date.now()}`,
            role: 'assistant',
            content:
              'I found reference ads related to your brief. Choose one to recreate, or continue with a fresh variation.',
            precheck: {
              relatedAds,
            },
            timestamp: new Date(),
          };
          pendingPrecheckRef.current = {
            prompt: trimmed,
            intent,
            requestedAssets: requestedAssetCounts,
            messageId: precheckMessage.id,
          };
          setMessages((prev) => [...prev, precheckMessage]);
          return;
        }
      } catch (error) {
        console.error('Failed to load AI suggestions:', error);
      } finally {
        setIsPrecheckLoading(false);
      }
    }
    await runGeneration({
      prompt: trimmed,
      intent,
      requestedAssets: requestedAssetCounts,
      historyMessages: updatedMessages,
    });
  };

  const formatMetricValue = useCallback((value: number | null | undefined, decimals = 0) => {
    if (value === null || value === undefined || Number.isNaN(value)) return '0';
    if (decimals > 0) return value.toFixed(decimals);
    return Math.round(value).toLocaleString();
  }, []);

  const handlePrecheckAction = useCallback(
    async (action: 'recreate' | 'reject', adId?: string) => {
      const pending = pendingPrecheckRef.current;
      if (!pending) return;
      updatePrecheckMessage(pending.messageId, action);
      pendingPrecheckRef.current = null;
      const historyMessages = messagesRef.current;
      await runGeneration({
        prompt: pending.prompt,
        intent: pending.intent,
        requestedAssets: pending.requestedAssets,
        seedAdId: action === 'recreate' ? adId : undefined,
        historyMessages,
      });
    },
    [runGeneration, updatePrecheckMessage],
  );

  const handleFastLaneDecision = useCallback(
    async (adId: string, decision: 'publish_now' | 'keep_in_review') => {
      setFastLaneLoadingAdId(adId);
      // Mark this message's offer as resolved immediately so the buttons
      // disappear right away rather than staying clickable while the
      // request is in flight.
      setMessages((prev) =>
        prev.map((msg) =>
          msg.fastLaneOffer?.adId === adId
            ? { ...msg, fastLaneOffer: { ...msg.fastLaneOffer, resolved: decision } }
            : msg,
        ),
      );
      try {
        const { data, error } = await supabase.functions.invoke<AgentResponse>(
          'openai-campaign-agent',
          {
            body: {
              userId: user?.id,
              metadata: { fastLaneDecision: decision, activeAdId: adId },
            },
          },
        );
        if (error) throw error;
        const resultMessage: ConversationMessage = {
          id: `assistant-fastlane-${Date.now()}`,
          role: 'assistant',
          content:
            data?.message ??
            "I couldn't process that choice — please try again.",
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, resultMessage]);
        if (decision === 'publish_now' && data?.ok) {
          setAdSuccess((prev) => (prev?.adId === adId ? prev : { adId }));
        }
      } catch (err) {
        console.error('Fast-lane decision failed:', err);
        const fallback: ConversationMessage = {
          id: `assistant-fastlane-${Date.now()}`,
          role: 'assistant',
          content:
            "I couldn't reach the server to process that choice. Your ad is still safely sitting with admin — please try again in a moment.",
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, fallback]);
      } finally {
        setFastLaneLoadingAdId(null);
      }
    },
    [user?.id],
  );

  const renderFastLaneOffer = (message: ConversationMessage) => {
    if (!message.fastLaneOffer) return null;
    const { adId, resolved } = message.fastLaneOffer;
    if (resolved) return null;
    const isBusy = fastLaneLoadingAdId === adId;
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200/60 bg-emerald-50/60 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/30">
        <Button
          type="button"
          size="sm"
          disabled={isBusy}
          onClick={() => handleFastLaneDecision(adId, 'publish_now')}
        >
          {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Publish now'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isBusy}
          onClick={() => handleFastLaneDecision(adId, 'keep_in_review')}
        >
          Send to admin anyway
        </Button>
      </div>
    );
  };

  const renderPrecheckPanel = (message: ConversationMessage) => {
    if (!message.precheck) return null;
    const { relatedAds, resolvedAction } = message.precheck;
    const isResolved = Boolean(resolvedAction);
    if (isResolved) {
      return null;
    }
    return (
      <div className="mt-3 space-y-3 rounded-2xl border border-amber-200/60 bg-amber-50/60 p-3 text-xs text-slate-700">
        {relatedAds.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
              Reference ads
            </p>
            {relatedAds.map((match) => (
              <div key={match.ad.id} className="rounded-lg border border-amber-200 bg-white p-3">
                <div className="text-sm font-semibold text-slate-900">{match.ad.title}</div>
                <div className="text-xs text-slate-600 line-clamp-2">{match.ad.description}</div>
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
                  {match.metrics && (
                    <>
                      <span>{formatMetricValue(match.metrics.impressions)} impressions</span>
                      <span>{formatMetricValue(match.metrics.clicks)} clicks</span>
                      <span>{formatMetricValue(match.metrics.conversions)} conversions</span>
                      <span>${formatMetricValue(match.metrics.spend, 2)} spend</span>
                      <span>{formatMetricValue(match.metrics.ctr ?? 0, 2)}% CTR</span>
                    </>
                  )}
                  {!match.metrics && <span>Performance metrics not available yet.</span>}
                </div>
                {match.matchSignals.length > 0 && (
                  <div className="mt-1 text-[11px] text-amber-700">
                    Matched on {match.matchSignals.join(' + ')}.
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={isResolved || isLoading || isUploading}
                    onClick={() => handlePrecheckAction('recreate', match.ad.id)}
                  >
                    Recreate this style
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={isResolved || isLoading || isUploading}
            onClick={() => handlePrecheckAction('reject')}
          >
            Continue with a fresh variation
          </Button>
        </div>
      </div>
    );
  };

  // "Make the video again": fill the message box, then send it once the box has updated.
  useEffect(() => {
    if (!autoSend) return;
    setAutoSend(false);
    void handleSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend]);

  const handleSuggestion = (value: string) => {
    setInput(value);
  };
  const closeSuccessModal = () => setAdSuccess(null);

  const showModeNotice = (mode: 'chat' | 'generate') => {
    const message =
      mode === 'chat'
        ? `${assistantName} is now in chat mode.`
        : `${assistantName} will generate campaign assets again.`;
    setModeNotice({ type: mode, message });
    if (modeNoticeTimeoutRef.current) {
      window.clearTimeout(modeNoticeTimeoutRef.current);
    }
    modeNoticeTimeoutRef.current = window.setTimeout(() => {
      setModeNotice(null);
    }, 2200);
  };

  const handleModeToggle = () => {
    setIsChatMode((prev) => {
      const next = !prev;
      showModeNotice(next ? 'chat' : 'generate');
      return next;
    });
  };
  const handleFeedback = (messageId: string, type: 'up' | 'down') => {
    setFeedback((prev) => ({ ...prev, [messageId]: type }));
  };
  const toggleDetails = (messageId: string) => {
    setDetailsVisible((prev) => ({ ...prev, [messageId]: !prev[messageId] }));
  };
  const handleCancel = () => {
    if (!isLoading && pendingJobs.length === 0) return;
    setPendingJobs([]);
    setIsLoading(false);
    setRequestStartedAt(null);
    const cancelMessage: ConversationMessage = {
      id: `assistant-${Date.now()}`,
      role: 'assistant',
      content:
        'Okay, I’ve stopped working on that request. Let me know what you’d like to do next!',
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, cancelMessage]);
  };
  const clearChat = () => {
    setMessages([INITIAL_MESSAGE]);
    setSuggestions(defaultSuggestions);
    setInput('');
    pendingPrecheckRef.current = null;
    lastAgentResponseRef.current = null;
    // Starting a new chat means starting a new campaign — forget which ad
    // this chat was correcting so the next one creates its own fresh row
    // instead of continuing to update whatever was last worked on here.
    setAdSuccess(null);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(STORAGE_KEY_MESSAGES);
        window.localStorage.removeItem(STORAGE_KEY_SUGGESTIONS);
      } catch (err) {
        console.error('Failed to clear stored conversation', err);
      }
    }
  };
  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setIsUploading(true);
    try {
      setUploadedFiles(Array.from(files));
    } finally {
      setIsUploading(false);
    }
  };
  useEffect(() => {
    const nextPreviews: Record<string, string> = {};
    uploadedFiles.forEach((file) => {
      const key = `${file.name}-${file.lastModified}`;
      nextPreviews[key] = URL.createObjectURL(file);
    });
    setFilePreviews((prev) => {
      Object.keys(prev).forEach((key) => {
        if (!nextPreviews[key]) {
          URL.revokeObjectURL(prev[key]);
        }
      });
      return nextPreviews;
    });
    return () => {
      Object.values(nextPreviews).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [uploadedFiles]);
  const handleRemoveFile = (fileKey: string) => {
    if (filePreviews[fileKey]) {
      URL.revokeObjectURL(filePreviews[fileKey]);
    }
    setUploadedFiles((prev) =>
      prev.filter((file) => `${file.name}-${file.lastModified}` !== fileKey),
    );
    setFilePreviews((prev) => {
      const next = { ...prev };
      delete next[fileKey];
      return next;
    });
  };
  const togglePlatform = (value: PlatformOption) => {
    if (!availablePlatformSet.has(value)) {
      return;
    }
    if (requireConnectedAccounts && !connectedPlatformSet.has(value)) {
      return;
    }
    setSelectedPlatforms((prev) => {
      let next: PlatformOption[];
      if (prev.includes(value)) {
        next = prev.filter((platform) => platform !== value);
      } else {
        next = [...prev, value];
      }
      return next;
    });
  };
  const uploadReferenceImage = async (file: File): Promise<string | null> => {
    try {
      const path = `references/${user?.id ?? 'anonymous'}/${Date.now()}-${file.name}`;
      const { error } = await supabase.storage.from('ad-images').upload(path, file, {
        cacheControl: '3600',
        upsert: false,
      });
      if (error) {
        console.error('Failed to upload reference image', error);
        return null;
      }
      const { data } = supabase.storage.from('ad-images').getPublicUrl(path);
      return data?.publicUrl ?? null;
    } catch (err) {
      console.error('Unexpected error uploading reference image', err);
      return null;
    }
  };
  const renderAssets = (message?: ConversationMessage) => {
    const assets = message?.assets;
    if (!assets) return null;
    const { adCopy, image, video, gallery } = assets;
    const computeRenderProgress = (jobId?: string) => {
      const job = jobId ? pendingJobs.find((entry) => entry.jobId === jobId) : undefined;
      const startedAt =
        job?.startedAt ??
        (message?.timestamp instanceof Date ? message.timestamp.getTime() : Date.now());
      const elapsed = Math.max(0, Date.now() - startedAt);
      const basePercent = Math.min((elapsed / VIDEO_PROGRESS_ESTIMATE_MS) * 100, 100);
      const percent = Math.min(99, Math.max(VIDEO_PROGRESS_MIN, basePercent));
      const etaSeconds = Math.max(0, Math.ceil((VIDEO_PROGRESS_ESTIMATE_MS - elapsed) / 1000));
      return { percent, etaSeconds };
    };
    return (
      <div className="space-y-4">
        {video && (
          <div className="overflow-hidden rounded-xl border border-primary/20 bg-primary/5 dark:border-primary/30 dark:bg-slate-900/40">
            <div className="flex flex-col gap-2 border-b border-primary/20 px-4 py-3 text-slate-800 dark:border-primary/30 dark:text-slate-100 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-left sm:text-inherit">
                <Play className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">{video.durationSeconds}s Video</span>
              </div>
              <Badge
                variant={
                  video.status === 'ready'
                    ? 'default'
                    : video.status === 'failed'
                      ? 'destructive'
                      : 'secondary'
                }
              >
                {video.status === 'ready'
                  ? 'Ready'
                  : video.status === 'failed'
                    ? 'Failed'
                    : 'Rendering'}
              </Badge>
            </div>
            <div className="p-4">
              {video.status === 'ready' && video.url ? (
                <video
                  controls
                  src={video.url}
                  className="w-full rounded-lg border border-primary/20 bg-white dark:border-primary/30 dark:bg-slate-950"
                  poster={video.thumbnailUrl}
                >
                  <track kind="captions" />
                </video>
              ) : video.status === 'failed' ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-primary/20 p-6 text-center text-sm text-amber-600 dark:border-amber-500/30 dark:text-amber-300">
                  <XCircle className="h-5 w-5" />
                  <p>Video generation failed.</p>
                  {video.errorMessage && (
                    <p className="text-xs opacity-80">{video.errorMessage}</p>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isLoading}
                    onClick={() => {
                      setInput('Please make the video again.');
                      setAutoSend(true);
                    }}
                  >
                    Make the video again
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-3 rounded-lg border border-dashed border-primary/20 p-6 text-sm text-slate-700 dark:border-primary/30 dark:text-slate-200">
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <div>
                      <p className="font-medium">Rendering your video</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Most clips finish in about 2 minute.
                      </p>
                    </div>
                  </div>
                  {(() => {
                    const { percent, etaSeconds } = computeRenderProgress(video.jobId);
                    return (
                      <div className="space-y-2">
                        <div className="relative h-2 w-full overflow-hidden rounded-full bg-primary/15 dark:bg-primary/30">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary/70 via-primary to-primary/80"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                          <span>{Math.round(percent)}% complete</span>
                          <span>ETA ~{etaSeconds}s</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
              {/* Prompt removed */}
            </div>
          </div>
        )}
        {image?.url && (
          <div className="overflow-hidden rounded-xl border border-primary/20 bg-primary/5 dark:border-primary/30 dark:bg-slate-900/40">
            <div className="flex flex-col gap-2 border-b border-primary/20 px-4 py-3 text-slate-800 dark:border-primary/30 dark:text-slate-100 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-left sm:text-inherit">
                <Sparkles className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">Hero Image</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 self-start text-slate-700 hover:text-primary sm:self-auto"
                onClick={() => {
                  const link = document.createElement('a');
                  link.href = image.url as string;
                  link.download = 'ai-campaign-image.png';
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }}
              >
                <Download className="h-4 w-4" />
              </Button>
            </div>
            <div className="p-4">
              <Image
                src={image.url}
                alt="AI generated concept"
                width={1600}
                height={900}
                unoptimized
                className="h-auto w-full rounded-lg border border-primary/20 object-cover dark:border-primary/30"
              />
              {/* Prompt removed */}
            </div>
          </div>
        )}
        {gallery && gallery.length > 0 && (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 dark:border-primary/30 dark:bg-slate-900/40">
            <p className="mb-3 text-xs uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Gallery
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {gallery.map((url, index) => (
                <Image
                  key={`${url}-${index}`}
                  src={url}
                  alt={`Gallery asset ${index + 1}`}
                  width={640}
                  height={256}
                  unoptimized
                  className="h-32 w-full rounded-lg border border-primary/20 object-cover dark:border-primary/30"
                />
              ))}
            </div>
          </div>
        )}
        {adCopy && (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-slate-800 dark:border-primary/30 dark:bg-slate-900/40 dark:text-slate-100">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Ad Copy
              </p>
              <h3 className="mt-1 text-lg font-semibold">{adCopy.headline}</h3>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{adCopy.body}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 dark:border-primary/30 dark:bg-slate-900/50">
                <p className="text-xs uppercase text-slate-600 dark:text-slate-400">CTA</p>
                <p className="text-sm font-medium">{adCopy.cta}</p>
              </div>
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 sm:col-span-2 dark:border-primary/30 dark:bg-slate-900/50">
                <p className="text-xs uppercase text-slate-600 dark:text-slate-400">Audience</p>
                <p className="text-sm font-medium">{adCopy.audience}</p>
              </div>
            </div>
            {adCopy.bullets && adCopy.bullets.length > 0 && (
              <div className="mt-3">
                <p className="text-xs uppercase text-slate-600 dark:text-slate-400">Key Points</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                  {adCopy.bullets.map((bullet, index) => (
                    <li key={index}>{bullet}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };
  const renderDetailsPanel = (msg: ConversationMessage) => {
    const panels: JSX.Element[] = [];
    const { assets } = msg;
    if (assets) {
      const { video, image, adCopy, gallery } = assets;
      if (video) {
        panels.push(
          <div key="video-details" className="space-y-0.5">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Video</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Status: {video.status}</p>
            {typeof video.durationSeconds === 'number' && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Duration: {video.durationSeconds}s
              </p>
            )}
            {video.jobId && (
              <p className="text-xs text-slate-500 dark:text-slate-400">Job ID: {video.jobId}</p>
            )}
            {video.errorMessage && (
              <p className="text-xs text-amber-600 break-words dark:text-amber-300">
                Error: {video.errorMessage}
              </p>
            )}
            {video.url && (
              <a
                href={video.url}
                className="text-xs text-primary underline"
                target="_blank"
                rel="noopener noreferrer"
                download
              >
                Download
              </a>
            )}
          </div>,
        );
      }
      if (image) {
        panels.push(
          <div key="image-details" className="space-y-0.5">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Image</p>
            {image.url && (
              <a
                href={image.url}
                className="text-xs text-primary underline"
                target="_blank"
                rel="noopener noreferrer"
                download
              >
                Download
              </a>
            )}
          </div>,
        );
      }
      if (gallery?.length) {
        panels.push(
          <div key="gallery-details" className="space-y-0.5">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Gallery Assets</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Count: {gallery.length}</p>
          </div>,
        );
      }
      if (adCopy) {
        panels.push(
          <div key="copy-details" className="space-y-0.5">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Ad Copy</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Headline: {adCopy.headline}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">CTA: {adCopy.cta}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Audience: {adCopy.audience}
            </p>
            {adCopy.tone && (
              <p className="text-xs text-slate-500 dark:text-slate-400">Tone: {adCopy.tone}</p>
            )}
          </div>,
        );
      }
    }
    return panels.length > 0 ? <div className="space-y-3">{panels}</div> : null;
  };
  return (
    <Card
      className={cn(
        'relative flex h-full min-h-0 flex-col overflow-hidden border border-border bg-card text-card-foreground shadow-sm',
        className,
      )}
    >
      <CardHeader className="border-b border-border bg-muted/30 px-6 py-5 backdrop-blur">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.32em] text-primary">
              Generative AI Mode
            </p>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <CardTitle className="text-2xl font-semibold text-foreground">{heading}</CardTitle>
            </div>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          <Badge className="border border-primary/30 bg-primary/10 text-primary dark:border-primary/40 dark:bg-primary/20 dark:text-primary-foreground">
            Live
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
        <ScrollArea className="flex-1 min-h-0" ref={scrollAreaRef}>
          <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
            {messages.map((message) => {
              const isUser = message.role === 'user';
              return (
                <div
                  key={message.id}
                  className={cn('flex', isUser ? 'justify-end' : 'justify-start')}
                >
                  <div
                    className={cn(
                      'w-full max-w-2xl rounded-2xl border px-4 py-3 text-sm shadow-md',
                      isUser
                        ? 'border-primary/30 bg-primary/5 text-slate-900 dark:border-primary/40 dark:bg-primary/25 dark:text-white'
                        : 'border-border bg-background text-foreground',
                    )}
                  >
                    {message.role === 'assistant' && renderAssets(message)}
                    <div
                      className={cn(
                        'prose-sm mt-3 max-w-none',
                        isUser
                          ? 'text-slate-900 dark:text-white [&_*]:text-slate-900 [&_*]:dark:text-white'
                          : 'text-foreground [&_*]:text-foreground',
                      )}
                      dangerouslySetInnerHTML={{ __html: formatMessage(message.content) }}
                    />
                    {message.role === 'assistant' && renderPrecheckPanel(message)}
                    {message.role === 'assistant' && renderFastLaneOffer(message)}
                    {message.role === 'assistant' && (
                      <div className="mt-3 flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn(
                            'h-8 w-8 rounded-full border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300',
                            feedback[message.id] === 'up' &&
                              'bg-primary/10 text-primary dark:bg-primary/30 dark:text-white',
                          )}
                          onClick={() => handleFeedback(message.id, 'up')}
                        >
                          <ThumbsUp className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn(
                            'h-8 w-8 rounded-full border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300',
                            feedback[message.id] === 'down' &&
                              'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-200',
                          )}
                          onClick={() => handleFeedback(message.id, 'down')}
                        >
                          <ThumbsDown className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                          onClick={() => toggleDetails(message.id)}
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                    {message.role === 'assistant' && detailsVisible[message.id] && (
                      <div className="mt-3 rounded-2xl border border-border bg-muted/30 p-3 text-sm">
                        {renderDetailsPanel(message)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {isLoading && (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 px-3 py-2 text-sm text-foreground shadow-sm">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <div className="flex flex-col">
                  <span className="font-medium">
                    {(() => {
                      const activeJob = pendingJobs[0];
                      if (isUploading) return 'Uploading reference images…';
                      if (activeJob) return 'Rendering video…';
                      return isChatMode ? 'Thinking…' : 'Generating campaign assets…';
                    })()}
                  </span>
                  <span className="text-xs text-slate-500">
                    {(() => {
                      const activeJob = pendingJobs[0];
                      const startedAt =
                        (activeJob && activeJob.startedAt) || requestStartedAt || Date.now();
                      const elapsedSeconds = Math.max(
                        0,
                        Math.round((Date.now() - startedAt) / 1000),
                      );
                      return `Elapsed: ${elapsedSeconds}s`;
                    })()}
                  </span>
                </div>
              </div>
            )}
            {isPrecheckLoading && !isLoading && (
              <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-sm text-amber-800 shadow-sm">
                <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
                <span className="font-medium">Preparing AI audience ideas…</span>
              </div>
            )}
          </div>
        </ScrollArea>
        <div className="space-y-4 border-t border-border bg-muted/20 px-4 py-4 sm:px-6">
          {displayedSuggestions.length > 0 && (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Try asking</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {displayedSuggestions.map((suggestion, index) => (
                  <Button
                    key={`${suggestion}-${index}`}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-2xl border border-border bg-background px-4 py-2 text-xs text-foreground hover:bg-muted"
                    onClick={() => handleSuggestion(suggestion)}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Auto-publish platforms
            </p>
            {platformsLoading ? (
              <div className="mt-2 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
                Checking which platforms your admin enabled…
              </div>
            ) : resolvedPlatformOptions.length === 0 ? (
              <div className="mt-2 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
                All platforms were turned off by your admin. Contact an administrator to enable at
                least one publishing destination.
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {resolvedPlatformOptions.map(({ id, chipLabel }) => {
                  const active = selectedPlatforms.includes(id);
                  const connected = connectedPlatformSet.has(id);
                  const canUsePlatform = !requireConnectedAccounts || connected;
                  return (
                    <Button
                      key={id}
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canUsePlatform}
                      onClick={() => togglePlatform(id)}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-medium uppercase tracking-wide transition',
                        active
                          ? 'border-primary/40 bg-primary/10 text-primary dark:border-primary/60 dark:bg-primary/25 dark:text-white'
                          : canUsePlatform
                            ? 'border-border bg-background text-muted-foreground hover:bg-muted'
                            : 'cursor-not-allowed border-dashed border-amber-300 bg-amber-50 text-amber-700',
                      )}
                    >
                      {chipLabel}
                    </Button>
                  );
                })}
              </div>
            )}
            {!platformsLoading &&
              resolvedPlatformOptions.length > 0 &&
              requireConnectedAccounts &&
              connectedPlatformSet.size === 0 && (
                <div className="mt-2 rounded-xl border border-dashed border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                  Connect at least one social account in Social Connections to enable auto-publish.
                </div>
              )}
          </div>
          {/* Campaign settings: base price, CTA URL, dates, and cost breakdown */}
          <div className="mt-4 space-y-2">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Campaign</p>
            <div className="text-xs text-muted-foreground">
              Selected platforms: {selectedPlatforms.length || 0}
            </div>
          </div>
          <div className="rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-4 dark:border-primary/50 dark:bg-slate-900/40">
            <div className="flex items-center gap-3 text-sm font-semibold uppercase tracking-wide text-primary">
              <UploadCloud className="h-4 w-4" />
              {uploadTitle}
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{uploadDescription}</p>
            <label className="group mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-primary/30 bg-white/90 px-3 py-2 text-xs font-medium text-primary hover:border-primary dark:border-primary/50 dark:bg-slate-900/60">
              <span>{uploadCta}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={handleFileChange}
              />
            </label>
            {uploadedFiles.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-3">
                {uploadedFiles.map((file) => {
                  const key = `${file.name}-${file.lastModified}`;
                  const preview = filePreviews[key];
                  return (
                    <div
                      key={key}
                      className="relative h-16 w-[100px] overflow-hidden rounded-xl border border-primary/30 bg-white dark:border-primary/40 dark:bg-slate-900"
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-1 top-1 h-5 w-5 rounded-full bg-white/80 p-1 text-slate-600 shadow hover:bg-white dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-900"
                        onClick={() => handleRemoveFile(key)}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                      {preview ? (
                        <Image
                          src={preview}
                          alt={file.name}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[0.65rem] text-slate-500 dark:text-slate-300">
                          Preview
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {isUploading && (
              <span className="mt-2 block text-xs text-amber-600 dark:text-amber-300">
                Uploading images…
              </span>
            )}
          </div>
          <LessonPicker
            userId={user?.id}
            excludedIds={excludedLessonIds}
            onChange={setExcludedLessonIds}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="relative flex-1">
              <Textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={
                  isChatMode ? 'Chat with Anabel…' : 'Ask Anabel to craft campaign assets…'
                }
                className={cn(
                  'min-h-[108px] w-full border border-slate-200 bg-white/80 pr-24 text-slate-800 placeholder-slate-400 focus-visible:ring-primary dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100 dark:placeholder-slate-400',
                  isChatMode && 'border-primary/60 dark:border-primary/60',
                )}
                disabled={
                  isLoading ||
                  isUploading ||
                  isPrecheckLoading ||
                  pendingJobs.length > 0 ||
                  isChatDisabled
                }
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    handleSubmit();
                  }
                }}
              />
              <Button
                type="button"
                variant={isChatMode ? 'default' : 'outline'}
                size="sm"
                aria-pressed={isChatMode}
                className={cn(
                  'absolute right-3 top-3 h-7 rounded-full px-3 text-xs font-semibold transition',
                  isChatMode
                    ? 'bg-primary text-primary-foreground shadow'
                    : 'border-slate-300 text-slate-700 dark:border-slate-600 dark:text-slate-200',
                )}
                onClick={handleModeToggle}
              >
                Chat
              </Button>
            </div>
            <div className="flex items-center gap-2 self-end">
              {(isLoading || pendingJobs.length > 0) && (
                <Button
                  type="button"
                  variant="outline"
                  className="border-slate-300 text-slate-700 hover:border-slate-500 dark:border-slate-600 dark:text-slate-200 dark:hover:border-slate-400"
                  onClick={handleCancel}
                >
                  Cancel
                </Button>
              )}
              <Button
                type="button"
                className="bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={handleSubmit}
                disabled={
                  !input.trim() || isLoading || isUploading || isPrecheckLoading || isChatDisabled
                }
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
          {disabledReason && (
            <div className="rounded-md bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
              {disabledReason}
            </div>
          )}
          {lastErrorMessage && (
            <div className="rounded-md bg-destructive/10 p-3 text-xs text-destructive dark:bg-destructive/20">
              {lastErrorMessage}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              <span>Uploads are encrypted</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-slate-600 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
              onClick={() => setShowClearChatConfirm(true)}
            >
              Clear chat
            </Button>
          </div>
        </div>
      </CardContent>
      <AlertDialog open={showClearChatConfirm} onOpenChange={setShowClearChatConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this conversation. Any draft ad still
              being worked on here will keep its own record, but you won&apos;t
              be able to come back to this chat to keep correcting it — starting
              again will create a new one. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep chat</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                clearChat();
                setShowClearChatConfirm(false);
              }}
            >
              Clear chat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {modeNotice && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 flex justify-center px-4">
          <div
            className={cn(
              'rounded-full px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur',
              modeNotice.type === 'chat' ? 'bg-blue-600/90' : 'bg-emerald-500/90',
            )}
          >
            {modeNotice.message}
          </div>
        </div>
      )}
      {adSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 text-slate-900 shadow-2xl dark:bg-slate-900 dark:text-slate-100">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-500 dark:text-emerald-300">
                  Ad ready
                </p>
                <h3 className="mt-1 text-lg font-semibold">Campaign saved to your dashboard</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Your ad draft is available in Manage Ads. Review the assets, make tweaks, and
                  publish when ready.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-400 transition hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                onClick={closeSuccessModal}
                aria-label="Close success message"
              >
                ×
              </Button>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="border-slate-200 text-slate-700 hover:border-slate-400 dark:border-slate-600 dark:text-slate-200 dark:hover:border-slate-500"
                onClick={closeSuccessModal}
              >
                Keep chatting
              </Button>
              <Button asChild className="bg-primary text-primary-foreground hover:bg-primary/90">
                <a href="/ads/manage" rel="noreferrer">
                  View Manage Ads
                </a>
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
};
const parseServerMessage = (value?: string | null): string | null => {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed.message === 'string') {
      return parsed.message;
    }
  } catch {
    // Value was not JSON, fall through to returning the original string.
  }
  return value;
};

const extractErrorMessage = (error: unknown): string | null => {
  if (!error) return null;
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    return parseServerMessage(error.message) ?? error.message;
  }
  if (typeof error === 'object' && error) {
    const maybeMessage =
      typeof (error as { message?: string }).message === 'string'
        ? (error as { message?: string }).message
        : undefined;
    const contextMessage = (error as { context?: { message?: string } })?.context?.message;
    return (
      parseServerMessage(contextMessage ?? maybeMessage) ?? contextMessage ?? maybeMessage ?? null
    );
  }
  return null;
};

function formatMessage(markdown: string): string {
  if (!markdown) return '';
  const escaped = markdown
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br />');
  return `<p>${escaped}</p>`;
}
export default OpenAIAgentChat;
