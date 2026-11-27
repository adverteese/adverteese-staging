import { useCallback, useMemo, useState } from 'react';
import type { CampaignObjective } from '@/constants/campaignObjectives';
import { classifyLocationTarget, findConflictingLocation } from '@/utils/locationTargets';

export type CampaignSettings = {
  dailyAdRate: number;
  ctaUrl: string;
  startDate: string;
  endDate: string;
  targetLocations: string[];
  objective: CampaignObjective;
};

export type CampaignConfigKeyInput = CampaignSettings & {
  selectedPlatforms: string[];
};

export const createCampaignConfigKey = (input: CampaignConfigKeyInput) => {
  const normalizedLocations = [...input.targetLocations]
    .map((loc) => loc.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  const normalizedPlatforms = [...input.selectedPlatforms].sort((a, b) => a.localeCompare(b));
  return JSON.stringify({
    basePrice: Number.isFinite(input.dailyAdRate) ? Number(input.dailyAdRate) : 0,
    ctaUrl: input.ctaUrl.trim(),
    startDate: input.startDate || '',
    endDate: input.endDate || '',
    targetLocations: normalizedLocations,
    selectedPlatforms: normalizedPlatforms,
    objective: input.objective || 'awareness',
  });
};

type CampaignConfiguratorOptions = {
  minDailyRate: number;
  todayIsoString: string;
  locationSuggestions: string[];
};

export const useCampaignConfigurator = ({
  minDailyRate,
  todayIsoString,
  locationSuggestions,
}: CampaignConfiguratorOptions) => {
  const [basePrice, setBasePrice] = useState<number>(2);
  const [ctaUrl, setCtaUrl] = useState('https://example.com');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [objective, setObjective] = useState<CampaignObjective>('awareness');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([]);
  const [targetLocations, setTargetLocations] = useState<string[]>([]);
  const [locationInput, setLocationInput] = useState('');

  const normalizedObjective = useMemo(
    () => (objective ?? 'awareness') as CampaignObjective,
    [objective],
  );

  const invalidDateRange = useMemo(() => {
    if (!startDate || !endDate) return false;
    return new Date(endDate).getTime() < new Date(startDate).getTime();
  }, [startDate, endDate]);

  const daysDuration = useMemo(() => {
    if (!startDate || !endDate || invalidDateRange) return 0;
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diff = end.getTime() - start.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
    return days > 0 ? days : 0;
  }, [startDate, endDate, invalidDateRange]);

  const isBasePriceBelowMinimum = Number.isFinite(basePrice) && basePrice < minDailyRate;

  const ctaUrlError = useMemo(() => {
    const trimmed = ctaUrl.trim();
    if (!trimmed) return 'Enter a call-to-action URL.';
    try {
      const parsed = new URL(trimmed);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return 'URL must start with http:// or https://.';
      }
    } catch {
      return 'Enter a valid call-to-action URL (including https://).';
    }
    return null;
  }, [ctaUrl]);

  const totalCost = useMemo(() => {
    const price = Number(basePrice);
    const normalizedPrice = Number.isFinite(price) ? Math.max(0, price) : 0;
    return normalizedPrice * daysDuration * selectedPlatforms.length;
  }, [basePrice, daysDuration, selectedPlatforms.length]);

  const hasCompleteSchedule = Boolean(startDate && endDate);

  const campaignValidationError = useMemo(() => {
    if (invalidDateRange) {
      return 'End date must be on or after the start date.';
    }
    if (!hasCompleteSchedule) {
      return 'Select a start and end date for this campaign.';
    }
    if (isBasePriceBelowMinimum) {
      return `Daily ad rate must be at least $${minDailyRate.toFixed(2)}.`;
    }
    if (ctaUrlError) {
      return ctaUrlError;
    }
    if (!targetLocations.length) {
      return 'Add at least one target location before publishing with Anabel.';
    }
    if (!selectedPlatforms.length) {
      return 'Choose at least one auto-publish platform with Anabel before sending a request.';
    }
    return null;
  }, [
    invalidDateRange,
    hasCompleteSchedule,
    isBasePriceBelowMinimum,
    selectedPlatforms.length,
    targetLocations.length,
    ctaUrlError,
    minDailyRate,
  ]);

  const filteredLocationSuggestions = useMemo(() => {
    const query = locationInput.trim().toLowerCase();
    if (!query) return [];
    return locationSuggestions
      .filter((loc) => loc.toLowerCase().includes(query) && !targetLocations.includes(loc))
      .slice(0, 5);
  }, [locationInput, locationSuggestions, targetLocations]);

  const tryAddLocation = useCallback(
    (value: string) => {
      const normalized = value.trim();
      if (!normalized) {
        return { added: false };
      }
      const conflict = findConflictingLocation(normalized, targetLocations);
      if (conflict) {
        return { added: false, conflict };
      }
      setTargetLocations((prev) => {
        if (prev.includes(normalized)) return prev;
        return [...prev, normalized];
      });
      setLocationInput('');
      return { added: true };
    },
    [targetLocations],
  );

  const removeLocation = useCallback((value: string) => {
    setTargetLocations((prev) => prev.filter((loc) => loc !== value));
  }, []);

  const campaignSettings = useMemo<CampaignSettings>(
    () => ({
      dailyAdRate: basePrice,
      ctaUrl,
      startDate,
      endDate,
      targetLocations,
      objective: normalizedObjective,
    }),
    [basePrice, ctaUrl, startDate, endDate, targetLocations, normalizedObjective],
  );

  const campaignConfigKey = useMemo(
    () =>
      createCampaignConfigKey({
        ...campaignSettings,
        selectedPlatforms,
      }),
    [campaignSettings, selectedPlatforms],
  );

  return {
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
    todayIsoString,
    normalizedObjective,
    invalidDateRange,
    daysDuration,
    totalCost,
    campaignValidationError,
    ctaUrlError,
    isBasePriceBelowMinimum,
    campaignSettings,
    campaignConfigKey,
  };
};
