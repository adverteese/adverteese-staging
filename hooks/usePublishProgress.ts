import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { AdPlatformPublication, PublicationStatus } from '@/types/adPublications';
import type { PlatformKey } from '@/components/ads/PlatformAdapters';

type ProgressStatus = PublicationStatus | 'not_started';

export type PlatformPublishProgress = {
  platform: PlatformKey;
  status: ProgressStatus;
  publication: AdPlatformPublication | null;
};

type UsePublishProgressParams = {
  adId: string | null;
  platforms: PlatformKey[];
  enabled?: boolean;
  pollIntervalMs?: number;
};

const isTerminalStatus = (status: ProgressStatus): boolean =>
  status === 'published' || status === 'failed' || status === 'paused' || status === 'expired';

export const usePublishProgress = ({
  adId,
  platforms,
  enabled = true,
  pollIntervalMs = 2000,
}: UsePublishProgressParams) => {
  const [publications, setPublications] = useState<AdPlatformPublication[]>([]);
  const [loading, setLoading] = useState(false);

  const normalizedPlatforms = useMemo(
    () => Array.from(new Set(platforms)).filter(Boolean),
    [platforms],
  );

  const refresh = useCallback(async () => {
    if (!enabled || !adId || normalizedPlatforms.length === 0) {
      setPublications([]);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await (supabase.from('ad_platform_publications') as any)
        .select('*')
        .eq('ad_id', adId)
        .in('platform', normalizedPlatforms);

      if (error) throw error;

      const rows = (data as AdPlatformPublication[]) ?? [];
      const latestByPlatform = new Map<PlatformKey, AdPlatformPublication>();
      rows.forEach((row) => {
        const current = latestByPlatform.get(row.platform as PlatformKey);
        if (!current) {
          latestByPlatform.set(row.platform as PlatformKey, row);
          return;
        }
        const currentTime = new Date(current.updated_at).getTime();
        const rowTime = new Date(row.updated_at).getTime();
        if (rowTime >= currentTime) {
          latestByPlatform.set(row.platform as PlatformKey, row);
        }
      });

      setPublications(Array.from(latestByPlatform.values()));
    } catch (error) {
      console.error('Failed to load publish progress', error);
    } finally {
      setLoading(false);
    }
  }, [adId, enabled, normalizedPlatforms]);

  useEffect(() => {
    if (!enabled || !adId || normalizedPlatforms.length === 0) {
      setPublications([]);
      return;
    }

    void refresh();
    const channelName =
      `publish-progress-${adId}-${normalizedPlatforms.join('-')}-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ad_platform_publications',
          filter: `ad_id=eq.${adId}`,
        },
        () => {
          void refresh();
        },
      )
      .subscribe();

    const intervalId = setInterval(() => {
      void refresh();
    }, pollIntervalMs);

    return () => {
      clearInterval(intervalId);
      supabase.removeChannel(channel);
    };
  }, [adId, enabled, normalizedPlatforms, pollIntervalMs, refresh]);

  const platformProgress = useMemo<PlatformPublishProgress[]>(() => {
    const byPlatform = new Map<PlatformKey, AdPlatformPublication>();
    publications.forEach((publication) => {
      byPlatform.set(publication.platform as PlatformKey, publication);
    });

    return normalizedPlatforms.map((platform) => {
      const publication = byPlatform.get(platform) ?? null;
      return {
        platform,
        status: publication?.status ?? 'not_started',
        publication,
      };
    });
  }, [normalizedPlatforms, publications]);

  const total = platformProgress.length;
  const terminalCount = platformProgress.filter((entry) => isTerminalStatus(entry.status)).length;
  const publishedCount = platformProgress.filter((entry) => entry.status === 'published').length;
  const failedCount = platformProgress.filter((entry) => entry.status === 'failed').length;
  const notStartedCount = platformProgress.filter((entry) => entry.status === 'not_started').length;
  const processingCount = platformProgress.filter((entry) =>
    entry.status === 'pending' || entry.status === 'publishing' || entry.status === 'not_started'
  ).length;
  const isRunning = total > 0 && terminalCount < total;
  const percentComplete = total > 0 ? Math.round((terminalCount / total) * 100) : 0;

  return {
    loading,
    publications,
    platformProgress,
    total,
    terminalCount,
    publishedCount,
    failedCount,
    processingCount,
    notStartedCount,
    isRunning,
    percentComplete,
    refresh,
  };
};
