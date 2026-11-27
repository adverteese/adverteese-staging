// Protects Adverteese's own ad accounts (and its users) from ads the ad
// platforms treat as age-restricted, and from targeting under-18s.
//
// - Targeting: the youngest age we ever send to a platform is 18.
//   If the chosen oldest age is under 18 there is nobody left to show it to.
// - Products: ads that look like alcohol, tobacco/vaping, cannabis, gambling
//   or adult content are not published automatically. They need a person to
//   review them first. A reviewer records that by setting
//   compliance_flags.age_restricted_reviewed = true on the ad.
//
// Keyword matching is deliberately cautious: a false alarm only means a
// person looks at the ad before it goes live.

export const MIN_TARGETING_AGE = 18;

const RESTRICTED_TERMS: { label: string; pattern: RegExp }[] = [
  { label: "alcohol", pattern: /\b(alcohol|beer|wine|whisk(?:e)?y|vodka|gin|rum|tequila|cocktails?|liquor|brewery|spirits)\b/i },
  { label: "tobacco or vaping", pattern: /\b(tobacco|cigarettes?|cigars?|vape|vaping|e-?cig(?:arette)?s?|nicotine|hookah|shisha)\b/i },
  { label: "cannabis", pattern: /\b(cannabis|marijuana|weed|thc|cbd|hemp)\b/i },
  { label: "gambling", pattern: /\b(casino|gambling|betting|sportsbook|poker|lottery|slots?|bookmaker)\b/i },
  { label: "adult content", pattern: /\b(adult (?:content|store|toys?)|erotic|escort|porn\w*|strip ?club|sex toys?)\b/i },
];

export interface AgeSafetyInput {
  title?: string | null;
  description?: string | null;
  services?: string[] | null;
  minAge?: number | string | null;
  maxAge?: number | string | null;
  reviewed?: boolean;
}

export interface AgeSafetyResult {
  blocked: boolean;
  /** Plain-language reason for a person to read. */
  reason?: string;
  /** Age to use when sending targeting to platforms. */
  minAge: number;
  minAgeRaised: boolean;
  matchedTerms: string[];
}

function toAge(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

export function checkAgeSafety(input: AgeSafetyInput): AgeSafetyResult {
  const minAgeRaw = toAge(input.minAge);
  const maxAge = toAge(input.maxAge);
  const minAge = Math.max(MIN_TARGETING_AGE, minAgeRaw ?? MIN_TARGETING_AGE);
  const minAgeRaised = minAgeRaw !== null && minAgeRaw < MIN_TARGETING_AGE;

  if (maxAge !== null && maxAge < MIN_TARGETING_AGE) {
    return {
      blocked: true,
      reason:
        "This ad is aimed only at people under 18. Ads are only shown to people aged 18 and over.",
      minAge,
      minAgeRaised,
      matchedTerms: [],
    };
  }

  const text = [input.title, input.description, ...(input.services ?? [])]
    .filter((part): part is string => typeof part === "string")
    .join(" \n ");
  const matchedTerms = RESTRICTED_TERMS.filter((term) => term.pattern.test(text))
    .map((term) => term.label);

  if (matchedTerms.length > 0 && !input.reviewed) {
    return {
      blocked: true,
      reason:
        `This ad looks like it is about ${matchedTerms.join(" / ")}. Ad platforms restrict these, so a person must review it before it is published.`,
      minAge,
      minAgeRaised,
      matchedTerms,
    };
  }

  return { blocked: false, minAge, minAgeRaised, matchedTerms };
}
