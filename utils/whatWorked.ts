// Turns one row of the Impact Dataset into a plain sentence for the owner.
// Adverteese's own records come first; platform results support them.

export interface WhatWorkedRow {
  has_video: boolean | null;
  objective: string | null;
  best_platform: string | null;
  best_platform_click_rate: number | null;
  platform_impressions: number | null;
  platform_conversions: number | null;
  platforms_live: number | null;
  adverteese_views: number | null;
  adverteese_clicks: number | null;
  adverteese_enquiries?: number | null;
  adverteese_call_taps?: number | null;
  adverteese_email_taps?: number | null;
  tracking_status?: string | null;
}

export interface WhatWorkedSummary {
  headline: string;
  facts: { label: string; value: string }[];
}

/** Results need at least this many views before they mean anything. */
export const WHAT_WORKED_MIN_VIEWS = 100;

const PLATFORM_NAME: Record<string, string> = {
  facebook_ads: 'Facebook',
  instagram_ads: 'Instagram',
  google_ads: 'Google',
  youtube_ads: 'YouTube',
  tiktok_ads: 'TikTok',
};

const GOAL_NAME: Record<string, string> = {
  awareness: 'Get noticed',
  traffic: 'Get visits',
  conversions: 'Get sales',
  leads: 'Get enquiries',
};

const n = (value: number | null | undefined) => Number(value ?? 0);
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export function describeWhatWorked(row: WhatWorkedRow): WhatWorkedSummary | null {
  const adType = row.has_video ? 'video' : 'ad';
  const siteViews = n(row.adverteese_views);
  const siteClicks = n(row.adverteese_clicks);
  // An ad with a real enquiry is worth showing even before it reaches the view minimum.
  const hasSite = siteViews >= WHAT_WORKED_MIN_VIEWS || n(row.adverteese_enquiries) + n(row.adverteese_call_taps) + n(row.adverteese_email_taps) > 0;
  const bestName = row.best_platform
    ? (PLATFORM_NAME[row.best_platform] ?? row.best_platform)
    : null;

  let headline: string;
  if (bestName) {
    headline = `Your ${adType} did best on ${bestName} (${n(row.best_platform_click_rate)}% clicked)`;
    // Platform "results" are only trusted when the business has tracking.
    const results = row.tracking_status === 'set_up' ? n(row.platform_conversions) : 0;
    if (results > 0) {
      headline += ` and brought ${results} ${plural(results, 'result', 'results')}`;
    }
    headline += '.';
    if (hasSite) {
      headline += ` It was also viewed ${siteViews.toLocaleString('en-GB')} times on Adverteese.`;
    }
  } else if (hasSite) {
    headline =
      `Your ${adType} was viewed ${siteViews.toLocaleString('en-GB')} times on Adverteese ` +
      `and ${siteClicks.toLocaleString('en-GB')} ${plural(siteClicks, 'person', 'people')} clicked.`;
  } else {
    return null;
  }

  const enquiries = n(row.adverteese_enquiries);
  if (enquiries > 0) {
    headline += ` ${enquiries} ${plural(enquiries, 'person', 'people')} sent you an enquiry through Adverteese.`;
  }

  const taps = n(row.adverteese_call_taps) + n(row.adverteese_email_taps);
  if (taps > 0) {
    headline += ` ${taps} ${plural(taps, 'person', 'people')} tapped to call or email you through Adverteese.`;
  }

  const facts: { label: string; value: string }[] = [];
  if (row.objective) facts.push({ label: 'Goal', value: GOAL_NAME[row.objective] ?? row.objective });
  facts.push({ label: 'Ad type', value: row.has_video ? 'Video' : 'Image' });
  if (bestName) facts.push({ label: 'Best place', value: bestName });
  if (hasSite) facts.push({ label: 'On Adverteese', value: `${siteViews.toLocaleString('en-GB')} views` });
  return { headline, facts };
}
