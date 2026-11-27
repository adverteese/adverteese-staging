import { supabase } from '@/integrations/supabase/client';
import logger from '@/lib/logger';

interface IncrementOptions {
  views?: number;
  clicks?: number;
}

/**
 * Increment ad engagement metrics through the secure RPC so anonymous visitors
 * can still contribute marketplace analytics without needing direct write
 * access to the ads table.
 */
export async function incrementAdMetrics(adId: string, options: IncrementOptions = {}) {
  const views = options.views ?? 0;
  const clicks = options.clicks ?? 0;

  if (!adId || (views === 0 && clicks === 0)) {
    return;
  }

  try {
    const { error } = await supabase.rpc('increment_ad_metrics', {
      ad_id: adId,
      view_increment: views,
      click_increment: clicks,
    });

    if (error) {
      throw error;
    }
  } catch (error) {
    logger.warn('incrementAdMetrics failed', {
      adId,
      views,
      clicks,
      error,
    });
  }
}

/** Counts a visitor tapping to call or email from an Adverteese ad page. */
export async function recordContactTap(adId: string, kind: 'call' | 'email') {
  if (!adId) return;
  try {
    const { error } = await supabase.rpc('record_ad_contact_tap', {
      p_ad_id: adId,
      p_kind: kind,
    });
    if (error) throw error;
  } catch (error) {
    logger.warn('recordContactTap failed', { adId, kind, error });
  }
}

/** Counts one visit to an ad page that came from a labelled share link. */
export async function recordSourceVisit(adId: string, source: string) {
  if (!adId || !source) return;
  try {
    const { error } = await supabase.rpc('record_ad_source_visit', {
      p_ad_id: adId,
      p_source: source,
    });
    if (error) throw error;
  } catch (error) {
    logger.warn('recordSourceVisit failed', { adId, source, error });
  }
}
