import { useState, useCallback, useRef, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useDebouncedCallback } from '@/hooks/useDebounced';
import { toast } from 'sonner';

interface AdAnalyticsTracker {
  incrementViews: (adId: string) => Promise<void>;
  incrementClicks: (adId: string) => Promise<void>;
  getMetrics: (adId: string) => { views: number; clicks: number } | null;
  isUpdating: boolean;
}

export const useAdAnalytics = (): AdAnalyticsTracker => {
  const [metrics, setMetrics] = useState<Record<string, { views: number; clicks: number }>>({});
  const [isUpdating, setIsUpdating] = useState(false);
  const pendingUpdates = useRef<Record<string, { views: number; clicks: number }>>({});
  const retryAttempts = useRef<Record<string, number>>({});
  // Each hook instance needs its own channel name: several ad cards on one page
  // share this hook, and Supabase reuses (and refuses to re-subscribe) a channel with the same name.
  const channelName = useRef(`ad_analytics_updates_${Math.random().toString(36).slice(2)}`);

  // Real-time subscription to ads table changes
  useEffect(() => {
    const channel = supabase
      .channel(channelName.current)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ads',
        },
        (payload) => {
          if (payload.new && payload.new.id) {
            setMetrics((prev) => ({
              ...prev,
              [payload.new.id]: {
                views: payload.new.views_count || 0,
                clicks: payload.new.clicks_count || 0,
              },
            }));
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Debounced function to batch database updates using the increment_ad_metrics function
  const flushPendingUpdates = useDebouncedCallback(async () => {
    const updates = { ...pendingUpdates.current };
    pendingUpdates.current = {};

    if (Object.keys(updates).length === 0) return;

    setIsUpdating(true);

    try {
      // Use the database function for better performance and consistency
      const updatePromises = Object.entries(updates).map(async ([adId, delta]) => {
        const maxRetries = 3;
        const currentRetries = retryAttempts.current[adId] || 0;

        if (currentRetries >= maxRetries) {
          console.warn(`Max retries reached for ad ${adId}, skipping update`);
          return;
        }

        try {
          const { error } = await supabase.rpc('increment_ad_metrics', {
            ad_id: adId,
            view_increment: delta.views,
            click_increment: delta.clicks,
          });

          if (error) throw error;

          // Reset retry count on success
          delete retryAttempts.current[adId];
        } catch (error) {
          console.error(`Error updating metrics for ad ${adId}:`, error);

          // Increment retry count and restore pending updates
          retryAttempts.current[adId] = currentRetries + 1;

          if (!pendingUpdates.current[adId]) {
            pendingUpdates.current[adId] = { views: 0, clicks: 0 };
          }
          pendingUpdates.current[adId].views += delta.views;
          pendingUpdates.current[adId].clicks += delta.clicks;

          if (currentRetries === maxRetries - 1) {
            toast.error('Failed to update ad metrics after multiple attempts');
          }
        }
      });

      await Promise.all(updatePromises);
    } finally {
      setIsUpdating(false);
    }
  }, 1000); // Batch updates every 1 second

  const incrementViews = useCallback(
    async (adId: string) => {
      // Update local state immediately
      setMetrics((prev) => ({
        ...prev,
        [adId]: {
          views: (prev[adId]?.views || 0) + 1,
          clicks: prev[adId]?.clicks || 0,
        },
      }));

      // Queue database update
      if (!pendingUpdates.current[adId]) {
        pendingUpdates.current[adId] = { views: 0, clicks: 0 };
      }
      pendingUpdates.current[adId].views += 1;

      flushPendingUpdates();
    },
    [flushPendingUpdates],
  );

  const incrementClicks = useCallback(
    async (adId: string) => {
      // Update local state immediately
      setMetrics((prev) => ({
        ...prev,
        [adId]: {
          views: prev[adId]?.views || 0,
          clicks: (prev[adId]?.clicks || 0) + 1,
        },
      }));

      // Queue database update
      if (!pendingUpdates.current[adId]) {
        pendingUpdates.current[adId] = { views: 0, clicks: 0 };
      }
      pendingUpdates.current[adId].clicks += 1;

      flushPendingUpdates();
    },
    [flushPendingUpdates],
  );

  const getMetrics = useCallback(
    (adId: string) => {
      return metrics[adId] || null;
    },
    [metrics],
  );

  return {
    incrementViews,
    incrementClicks,
    getMetrics,
    isUpdating,
  };
};
