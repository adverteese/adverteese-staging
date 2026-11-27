import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { PlatformKey } from '@/components/ads/PlatformAdapters';
import {
  ALL_PLATFORM_IDS,
  META_LINKED_PLATFORMS,
  META_PRIMARY_PLATFORM,
} from '@/constants/platforms';

type PlatformAvailabilityState = {
  enabledPlatforms: PlatformKey[];
  platformBudgetLimits: Record<PlatformKey, number>;
  loading: boolean;
  error: string | null;
};

const EMPTY_PLATFORM_BUDGET_LIMITS: Record<PlatformKey, number> = {
  google_ads: 0,
  facebook_ads: 0,
  instagram_ads: 0,
  tiktok_ads: 0,
  youtube_ads: 0,
};

const toPlatformKey = (value: string): PlatformKey | null => {
  return ALL_PLATFORM_IDS.includes(value as PlatformKey) ? (value as PlatformKey) : null;
};

const normalizeMetaPlatformSet = (set: Set<PlatformKey>) => {
  if (set.has(META_PRIMARY_PLATFORM)) {
    META_LINKED_PLATFORMS.forEach((platform) => set.add(platform));
  } else {
    META_LINKED_PLATFORMS.forEach((platform) => set.delete(platform));
  }
  return set;
};

export const usePlatformAvailability = () => {
  const [state, setState] = useState<PlatformAvailabilityState>({
    enabledPlatforms: [],
    platformBudgetLimits: { ...EMPTY_PLATFORM_BUDGET_LIMITS },
    loading: true,
    error: null,
  });

  const fetchAvailability = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const { data, error } = await supabase
        .from('platform_configurations')
        .select('platform, enabled, daily_budget_limit');

      if (error) {
        throw error;
      }

      if (!Array.isArray(data) || data.length === 0) {
        setState({
          enabledPlatforms: [],
          platformBudgetLimits: { ...EMPTY_PLATFORM_BUDGET_LIMITS },
          loading: false,
          error: null,
        });
        return;
      }

      const configuredPlatformSet = new Set<PlatformKey>(
        data
          .map((row) => toPlatformKey(row.platform as string))
          .filter((platform): platform is PlatformKey => Boolean(platform)),
      );

      // Treat missing platform rows as enabled by default so partially-seeded
      // platform_configurations does not hide connected accounts.
      const enabledSet = normalizeMetaPlatformSet(
        new Set<PlatformKey>(
          data
            .filter((row) => row.enabled)
            .map((row) => toPlatformKey(row.platform as string))
            .filter((platform): platform is PlatformKey => Boolean(platform)),
        ),
      );

      ALL_PLATFORM_IDS.forEach((platform) => {
        if (!configuredPlatformSet.has(platform)) {
          enabledSet.add(platform);
        }
      });
      normalizeMetaPlatformSet(enabledSet);

      const platformBudgetLimits = data.reduce<Record<PlatformKey, number>>((acc, row) => {
        const key = toPlatformKey(String(row.platform));
        if (!key) return acc;
        const limit =
          typeof row.daily_budget_limit === 'number' && Number.isFinite(row.daily_budget_limit)
            ? row.daily_budget_limit
            : 0;
        acc[key] = limit;
        return acc;
      }, { ...EMPTY_PLATFORM_BUDGET_LIMITS });

      setState({
        enabledPlatforms: Array.from(enabledSet),
        platformBudgetLimits,
        loading: false,
        error: null,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load platform availability settings.';
      console.error('Failed to fetch platform availability', err);
      setState((prev) => ({
        ...prev,
        enabledPlatforms: [],
        platformBudgetLimits: { ...EMPTY_PLATFORM_BUDGET_LIMITS },
        loading: false,
        error: message,
      }));
    }
  }, []);

  useEffect(() => {
    void fetchAvailability();
  }, [fetchAvailability]);

  return {
    enabledPlatforms: state.enabledPlatforms,
    platformBudgetLimits: state.platformBudgetLimits,
    loading: state.loading,
    error: state.error,
    refreshAvailability: fetchAvailability,
  };
};
