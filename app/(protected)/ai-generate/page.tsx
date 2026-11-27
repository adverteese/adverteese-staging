'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { Link } from '@/lib/navigation';
import OpenAIAgentChat, {
  type AgentResponse,
  type CampaignRequestContext,
  type CreditBreakdown,
} from '@/components/ai/OpenAIAgentChat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { hasAgentAccess } from '@/utils/subscriptionAccess';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAICredits, AI_CREDIT_COSTS, type AICreditSummary } from '@/hooks/useAICredits';
import { CAMPAIGN_OBJECTIVES, type CampaignObjective } from '@/constants/campaignObjectives';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';
import { useCampaignConfigurator } from '@/hooks/useCampaignConfigurator';
import { usePlatformAvailability } from '@/hooks/usePlatformAvailability';
import { useSocialConnections } from '@/hooks/useSocialConnections';
import { resolveAdsPublishingBillingMode } from '@/lib/publishingBillingMode';
import type { AppProtectedAiGeneratePageCampaignSettingsPanelProps as CampaignSettingsPanelProps } from '@/types/pages/protected-ai';


const QUICK_PROMPTS = [
  'Draft ads from this product photo',
  'Plan TikTok + Meta hooks',
  'Refresh copy for a launch',
  'Publish to Google + Meta together',
];
const MIN_DAILY_RATE = 1;
const LOCATION_SUGGESTIONS = [
  'New York City',
  'Los Angeles',
  'Chicago',
  'San Francisco Bay Area',
  'Austin',
  'London',
  'Manchester',
  'Berlin',
  'Munich',
  'Paris',
  'Madrid',
  'Barcelona',
  'Rome',
  'Milan',
  'Toronto',
  'Vancouver',
  'Sydney',
  'Melbourne',
  'Dubai',
  'Abu Dhabi',
  'Nairobi',
  'Lagos',
];

const computeAICreditEstimate = (requested?: CampaignRequestContext['requestedAssets']): number => {
  if (!requested) {
    return AI_CREDIT_COSTS.text + AI_CREDIT_COSTS.image + AI_CREDIT_COSTS.video;
  }
  const { text = 0, image = 0, video = 0 } = requested;
  return (
    text * AI_CREDIT_COSTS.text + image * AI_CREDIT_COSTS.image + video * AI_CREDIT_COSTS.video
  );
};

const GenerativeAi = () => {
  const { subscriptionStatus, loading } = useSubscriptionStatus();
  const planName = subscriptionStatus.plan?.name || subscriptionStatus.plan?.tier || 'your plan';
  const eligibleForAgent = hasAgentAccess(subscriptionStatus.plan?.tier);

  const {
    summary: aiCredits,
    loading: aiCreditsLoading,
    error: aiCreditsError,
    refresh: refreshAICredits,
  } = useAICredits();

  const [lastCreditBreakdown, setLastCreditBreakdown] = useState<CreditBreakdown | null>(null);
  const [lastAICreditError, setLastAICreditError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const todayIsoString = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const timezoneOffsetMs = today.getTimezoneOffset() * 60 * 1000;
    const localMidnight = new Date(today.getTime() - timezoneOffsetMs);
    return localMidnight.toISOString().split('T')[0];
  }, []);

  const {
    basePrice,
    setBasePrice,
    ctaUrl,
    setCtaUrl,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    objective,
    setObjective,
    selectedPlatforms,
    setSelectedPlatforms,
    targetLocations,
    tryAddLocation,
    removeLocation,
    locationInput,
    setLocationInput,
    filteredLocationSuggestions,
    invalidDateRange,
    daysDuration,
    totalCost,
    campaignValidationError,
    ctaUrlError,
    isBasePriceBelowMinimum,
    campaignSettings,
  } = useCampaignConfigurator({
    minDailyRate: MIN_DAILY_RATE,
    todayIsoString,
    locationSuggestions: LOCATION_SUGGESTIONS,
  });
  const { enabledPlatforms: adminEnabledPlatforms, loading: platformAvailabilityLoading } =
    usePlatformAvailability();
  const {
    hasAnyConnected,
    connectedPlatforms,
    loading: socialConnectionsLoading,
  } = useSocialConnections();
  const publishingBillingMode = resolveAdsPublishingBillingMode({
    planTier: subscriptionStatus.plan?.tier ?? null,
    isSubscriptionActive: subscriptionStatus.isActive,
  });
  const requireConnectedAccounts = publishingBillingMode !== 'platform_wallet';

  const availableAgentPlatforms = useMemo(() => {
    const planAllowed = subscriptionStatus.allowedPlatforms ?? [];
    const adminPlatforms = adminEnabledPlatforms.length > 0 ? adminEnabledPlatforms : planAllowed;
    if (!planAllowed.length) {
      return adminPlatforms;
    }
    const allowedSet = new Set(planAllowed);
    const overlap = adminPlatforms.filter((platform) => allowedSet.has(platform));
    return overlap.length > 0 ? overlap : planAllowed;
  }, [adminEnabledPlatforms, subscriptionStatus.allowedPlatforms]);

  useEffect(() => {
    if (platformAvailabilityLoading) {
      return;
    }
    if (!availableAgentPlatforms.length) {
      setSelectedPlatforms((prev) => (prev.length ? [] : prev));
      return;
    }
    setSelectedPlatforms((prev) => {
      if (!prev.length) {
        return prev;
      }
      const allowedSet = new Set(availableAgentPlatforms);
      const filtered = prev.filter((platform) => allowedSet.has(platform));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [availableAgentPlatforms, platformAvailabilityLoading, setSelectedPlatforms]);

  const formatCreditValue = useCallback((value: number) => {
    if (!Number.isFinite(value)) return '0';
    if (Number.isInteger(value)) return value.toString();
    return value.toFixed(1).replace(/\.0$/, '');
  }, []);

  const bundleCost = AI_CREDIT_COSTS.text + AI_CREDIT_COSTS.image + AI_CREDIT_COSTS.video;
  const walletBalance = 0;
  const handleAddLocation = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      const result = tryAddLocation(trimmed);
      if (result?.conflict) {
        toast.error(
          `“${trimmed}” overlaps with “${result.conflict}”. Remove one of the locations before continuing.`,
        );
      }
    },
    [tryAddLocation],
  );

  const handlePlatformsSelected = useCallback(
    (platforms: string[]) => {
      setSelectedPlatforms(platforms);
    },
    [setSelectedPlatforms],
  );

  const mountedRef = useRef(true);
  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runIfMounted = useCallback((callback: () => void) => {
    if (mountedRef.current) {
      callback();
    }
  }, []);

  const handleCampaignRequested = useCallback(
    (context?: CampaignRequestContext) => {
      if (requireConnectedAccounts && !hasAnyConnected) {
        toast.error(
          'Connect at least one social account in Social Connections before using AI Generate.',
        );
        return false;
      }
      if (campaignValidationError) {
        toast.error(campaignValidationError);
        return false;
      }
      const isChatMode = context?.chatMode === true;
      if (!isChatMode) {
        const estimatedAiCredits = computeAICreditEstimate(context?.requestedAssets);
        if (estimatedAiCredits > 0) {
          if (aiCreditsLoading) {
            toast.error('Still checking your AI credits. Please try again in a moment.');
            return false;
          }
          if (!aiCredits) {
            const unavailableMessage =
              'AI credits are unavailable for your plan. Visit the Credits page to confirm your balance.';
            toast.error(unavailableMessage);
            setLastAICreditError(unavailableMessage);
            return false;
          }
          if (estimatedAiCredits > aiCredits.remainingCredits) {
            const deficitMessage = `This request needs ${formatCreditValue(
              estimatedAiCredits,
            )} AI credits, but only ${formatCreditValue(
              aiCredits.remainingCredits,
            )} remain. Visit the Credits page to add more.`;
            toast.error(deficitMessage);
            setLastAICreditError(deficitMessage);
            return false;
          }
        }
      }
      setLastAICreditError(null);
      if (!isChatMode) {
        setIsProcessing(true);
      }
      return true;
    },
    [
      aiCredits,
      aiCreditsLoading,
      campaignValidationError,
      formatCreditValue,
      hasAnyConnected,
      requireConnectedAccounts,
    ],
  );

  const handleCampaignGenerated = useCallback(
    async (response?: AgentResponse) => {
      const creditBreakdown = response?.creditBreakdown;
      if (creditBreakdown) {
        runIfMounted(() => setLastCreditBreakdown(creditBreakdown));
      }
      if (response && !response.ok) {
        const failureMessage =
          response.message ||
          'Anabel could not complete that request because of an AI credit or generation error.';
        toast.error(failureMessage);
        runIfMounted(() => {
          setLastAICreditError(failureMessage);
          setIsProcessing(false);
        });
        return false;
      }
      runIfMounted(() => setLastAICreditError(null));
      try {
        await refreshAICredits();
      } catch (err) {
        console.error('Failed to refresh AI credits:', err);
      } finally {
        runIfMounted(() => setIsProcessing(false));
      }
    },
    [
      refreshAICredits,
      runIfMounted,
    ],
  );

  const subtitle = eligibleForAgent
    ? 'Keep it simple: brief Anabel once and get copy, visuals, and a publishing plan back in one thread.'
    : 'Generative AI is reserved for paid plans. Upgrade to unlock the autonomous campaign agent.';

  const lockedMessage =
    'Generative AI is reserved for paid plans. Upgrade to unlock the autonomous campaign agent.';

  useEffect(() => {
    if (!endDate) return;
    const minEndDate = startDate || todayIsoString;
    if (endDate < minEndDate) {
      setEndDate(minEndDate);
    }
  }, [endDate, setEndDate, startDate, todayIsoString]);

  const disabledReason = isProcessing
    ? 'Processing your last campaign request...'
    : requireConnectedAccounts && !hasAnyConnected
      ? 'Connect at least one social account in Social Connections before using AI Generate.'
      : (campaignValidationError ?? undefined);

  return (
    <DashboardLayout
      title="Generative AI"
      subtitle={subtitle}
      actions={
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary">
            {planName}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard">Back to dashboard</Link>
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-[520px] rounded-xl" />
        </div>
      ) : eligibleForAgent ? (
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <div className="space-y-4">
            <CampaignSettingsPanel
              aiCredits={aiCredits}
              aiCreditsLoading={aiCreditsLoading}
              aiCreditsError={aiCreditsError}
              bundleCost={bundleCost}
              formatCreditValue={formatCreditValue}
              lastCreditBreakdown={lastCreditBreakdown}
              lastAICreditError={lastAICreditError}
              basePrice={basePrice}
              setBasePrice={setBasePrice}
              isBasePriceBelowMinimum={isBasePriceBelowMinimum}
              minDailyRate={MIN_DAILY_RATE}
              objective={objective}
              setObjective={setObjective}
              ctaUrl={ctaUrl}
              setCtaUrl={setCtaUrl}
              ctaUrlError={ctaUrlError}
              startDate={startDate}
              setStartDate={setStartDate}
              endDate={endDate}
              setEndDate={setEndDate}
              todayIsoString={todayIsoString}
              invalidDateRange={invalidDateRange}
              locationInput={locationInput}
              setLocationInput={setLocationInput}
              filteredLocationSuggestions={filteredLocationSuggestions}
              onLocationAdd={handleAddLocation}
              onLocationRemove={removeLocation}
              targetLocations={targetLocations}
              selectedPlatformsCount={selectedPlatforms.length}
              daysDuration={daysDuration}
              totalCost={totalCost}
              campaignValidationError={campaignValidationError}
              walletBalance={walletBalance}
            />
          </div>

          <div className="space-y-3">
            {!socialConnectionsLoading && requireConnectedAccounts && !hasAnyConnected && (
              <Card className="border-amber-300 bg-amber-50">
                <CardContent className="pt-4 text-sm text-amber-900">
                  Connect at least one social account in{' '}
                  <Link to="/settings/social-connections" className="underline">
                    Social Connections
                  </Link>{' '}
                  before using AI Generate.
                </CardContent>
              </Card>
            )}
            {!socialConnectionsLoading && !requireConnectedAccounts && (
              <Card className="border-emerald-200 bg-emerald-50">
                <CardContent className="pt-4 text-sm text-emerald-900">
                  Enterprise mode is active. Auto-publish uses platform-managed credentials and
                  reserves estimated spend from your wallet balance.
                </CardContent>
              </Card>
            )}
            <OpenAIAgentChat
              heading="Chat with Anabel"
              description="Send one message and get a clear plan, assets, and publishing steps back."
              uploadTitle="Add image reference"
              uploadDescription="Drop product shot."
              uploadCta="Attach image"
              className="w-full border-border bg-card text-card-foreground shadow-sm"
              availablePlatforms={availableAgentPlatforms as any}
              connectedPlatforms={connectedPlatforms as any}
              requireConnectedAccounts={requireConnectedAccounts}
              platformsLoading={platformAvailabilityLoading || socialConnectionsLoading}
              onPlatformsSelected={handlePlatformsSelected}
              onCampaignRequested={handleCampaignRequested}
              onCampaignGenerated={handleCampaignGenerated}
              campaignSettings={campaignSettings}
              disabledReason={disabledReason}
              presetSuggestions={QUICK_PROMPTS}
            />
          </div>
        </div>
      ) : (
        <AgentLockedCard lockedMessage={lockedMessage} />
      )}
    </DashboardLayout>
  );
};

const CampaignSettingsPanel = ({
  aiCredits,
  aiCreditsLoading,
  aiCreditsError,
  bundleCost,
  formatCreditValue,
  lastCreditBreakdown,
  lastAICreditError,
  basePrice,
  setBasePrice,
  isBasePriceBelowMinimum,
  minDailyRate,
  objective,
  setObjective,
  ctaUrl,
  setCtaUrl,
  ctaUrlError,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  todayIsoString,
  invalidDateRange,
  locationInput,
  setLocationInput,
  filteredLocationSuggestions,
  onLocationAdd,
  onLocationRemove,
  targetLocations,
  selectedPlatformsCount,
  daysDuration,
  totalCost,
  campaignValidationError,
  walletBalance: _walletBalance,
}: CampaignSettingsPanelProps) => (
  <Card className="border-border bg-card text-card-foreground shadow-sm">
    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
      <div className="space-y-2 rounded-lg border border-dashed border-border bg-muted/40 px-3 py-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-foreground">AI credit balance<InfoTip term="credits" /></p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/credits">Manage credits</Link>
          </Button>
        </div>
        {aiCreditsLoading ? (
          <p className="text-xs text-muted-foreground">Checking balance…</p>
        ) : aiCredits ? (
          <>
            <p className="text-base font-semibold text-foreground">
              {formatCreditValue(aiCredits.remainingCredits)}{' '}
              <span className="text-sm font-normal text-muted-foreground">
                / {formatCreditValue(aiCredits.totalCredits)} credits
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              ≈{' '}
              {bundleCost > 0
                ? Math.max(Math.floor(aiCredits.remainingCredits / bundleCost), 0)
                : 0}{' '}
              full runs remaining
            </p>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            No AI credits yet. Upgrade or top up to unlock campaigns with Anabel.
          </p>
        )}
        {aiCreditsError && <p className="text-xs text-destructive">{aiCreditsError}</p>}
      </div>
    </CardHeader>
    <CardContent className="space-y-3 text-sm text-muted-foreground">
      {lastCreditBreakdown && lastCreditBreakdown.chargedTotal > 0 && (
        <div className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          <p className="text-sm font-semibold text-foreground">Last AI run</p>
          <div className="mt-2 space-y-1">
            {lastCreditBreakdown.events
              .filter((event) => event.status === 'debited')
              .map((event) => (
                <div
                  key={event.id}
                  className="flex items-center justify-between text-[0.75rem] text-muted-foreground"
                >
                  <span>{event.description}</span>
                  <span className="font-semibold text-foreground">
                    {formatCreditValue(event.amount)} credits
                  </span>
                </div>
              ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-border pt-2 text-[0.75rem] font-semibold text-foreground">
            <span>Total charged</span>
            <span>{formatCreditValue(lastCreditBreakdown.chargedTotal)} credits</span>
          </div>
        </div>
      )}
      {lastAICreditError && (
        <div className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive dark:bg-destructive/20">
          {lastAICreditError}
        </div>
      )}
      <div className="mt-4 space-y-3">
        <div className="flex flex-col">
          <label className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
            Daily Ad Rate
          </label>
          <Input
            type="number"
            inputMode="decimal"
            min={minDailyRate}
            step="0.5"
            value={basePrice}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (Number.isNaN(next)) {
                setBasePrice(0);
                return;
              }
              setBasePrice(next < 0 ? 0 : next);
            }}
            placeholder="Enter daily price"
          />
          {isBasePriceBelowMinimum && (
            <p className="mt-1 text-xs text-destructive">
              Daily ad rate must be at least ${minDailyRate.toFixed(2)}.
            </p>
          )}
        </div>
        <div className="flex flex-col">
          <label className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
            Campaign Objective
          </label>
          <Select
            value={objective ?? 'awareness'}
            onValueChange={(value) => setObjective(value as CampaignObjective)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select objective" />
            </SelectTrigger>
            <SelectContent>
              {CAMPAIGN_OBJECTIVES.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  <div className="flex flex-col">
                    <span className="font-medium">{item.label}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col">
          <label className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
            Call-to-action URL
          </label>
          <Input
            type="url"
            value={ctaUrl}
            onChange={(e) => setCtaUrl(e.target.value)}
            placeholder="https://example.com"
          />
          {ctaUrlError && <p className="mt-1 text-xs text-destructive">{ctaUrlError}</p>}
        </div>
        <div className="flex flex-col">
          <label className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
            Start Date
          </label>
          <Input
            type="date"
            value={startDate}
            min={todayIsoString}
            onChange={(e) => {
              const nextValue = e.target.value;
              if (!nextValue) {
                setStartDate('');
                return;
              }
              setStartDate(nextValue < todayIsoString ? todayIsoString : nextValue);
            }}
          />
        </div>
        <div className="flex flex-col">
          <label className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
            End Date
          </label>
          <Input
            type="date"
            value={endDate}
            min={startDate || todayIsoString}
            onChange={(e) => {
              const nextValue = e.target.value;
              if (!nextValue) {
                setEndDate('');
                return;
              }
              const minEndDate = startDate || todayIsoString;
              setEndDate(nextValue < minEndDate ? minEndDate : nextValue);
            }}
          />
          {invalidDateRange && (
            <p className="mt-1 text-xs text-destructive">
              End date must be on or after the start date.
            </p>
          )}
        </div>
        <div className="flex flex-col">
          <label className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
            Target locations
          </label>
          <div className="space-y-2">
            <Input
              type="text"
              value={locationInput}
              onChange={(e) => setLocationInput(e.target.value)}
              placeholder="Type a city or region only"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onLocationAdd(locationInput);
                }
              }}
            />
            {filteredLocationSuggestions.length > 0 && (
              <div className="rounded-lg border border-border bg-background shadow-sm">
                {filteredLocationSuggestions.map((loc) => (
                  <Button
                    key={loc}
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-start rounded-none px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => onLocationAdd(loc)}
                  >
                    {loc}
                  </Button>
                ))}
              </div>
            )}
            {targetLocations.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {targetLocations.map((loc) => (
                  <span
                    key={loc}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary dark:bg-primary/20 dark:text-primary-foreground"
                  >
                    {loc}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-4 w-4 p-0 text-primary hover:text-primary/80"
                      onClick={() => onLocationRemove(loc)}
                    >
                      <span className="sr-only">Remove {loc}</span>
                      <span aria-hidden>×</span>
                    </Button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="text-xs text-muted-foreground">
          Selected Platforms: {selectedPlatformsCount || 0}
        </div>
        <div className="text-xs text-muted-foreground">
          Duration: {daysDuration} day{daysDuration === 1 ? '' : 's'}
        </div>
        <div className="text-xs text-muted-foreground">
          Total Cost: $
          {totalCost.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </div>
        {campaignValidationError && (
          <div className="text-xs text-destructive">{campaignValidationError}</div>
        )}
        <div className="text-xs text-muted-foreground">
          Ad spend is billed by your connected platform account(s) when campaigns publish.
        </div>
      </div>
    </CardContent>
  </Card>
);

const AgentLockedCard = ({ lockedMessage }: { lockedMessage: string }) => (
  <Card className="max-w-3xl border-border bg-card text-card-foreground">
    <CardHeader className="space-y-1 text-center">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <CardTitle className="text-xl">Generative AI is locked</CardTitle>
      <p className="text-sm text-muted-foreground">{lockedMessage}</p>
    </CardHeader>
    <CardContent className="space-y-3 text-sm text-muted-foreground">
      {[
        'Strategy, research, and creative asset production handled in one thread.',
        'Readable execution logs for every action the agent takes.',
        'Image and video generation requests orchestrated automatically.',
      ].map((benefit) => (
        <div key={benefit} className="flex items-start gap-2">
          <CheckCircle2 className="mt-[3px] h-4 w-4 text-primary" />
          <span>{benefit}</span>
        </div>
      ))}
      <Button
        asChild
        size="lg"
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
      >
        <Link to="/pricing">Explore paid plans</Link>
      </Button>
    </CardContent>
  </Card>
);

export default GenerativeAi;
