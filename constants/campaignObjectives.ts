export const CAMPAIGN_OBJECTIVES = [
  {
    value: 'awareness',
    label: 'Awareness',
    description: 'Reach new audiences and maximize impressions.',
  },
  {
    value: 'traffic',
    label: 'Traffic',
    description: 'Drive clicks to your site or landing page.',
  },
  {
    value: 'conversions',
    label: 'Conversions',
    description: 'Optimize for purchases, signups, or other tracked events.',
  },
  {
    value: 'leads',
    label: 'Leads',
    description: 'Capture contact details or form submissions.',
  },
] as const;

export type CampaignObjective = (typeof CAMPAIGN_OBJECTIVES)[number]['value'];
