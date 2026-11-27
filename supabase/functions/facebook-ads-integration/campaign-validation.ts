/**
 * How it works: Validates Facebook campaign payloads before hitting the Graph API.
 * How to run: Call `validateCampaignPayload` with the campaign data and inspect returned issues.
 * Assumptions: The payload roughly matches the CampaignData interface used by the integration.
 * Limits: Performs static checks only; Facebook may still reject values for business-specific reasons.
 */
export interface CampaignValidationIssue {
  field: string;
  message: string;
}

export interface CampaignValidationInput {
  name?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  ctaText?: string | null;
  ctaUrl?: string | null;
  budget?: number | null;
  minAge?: number | null;
  maxAge?: number | null;
  locations?: string[] | null;
  placement?: string[] | null;
  endDate?: string | null;
  startDate?: string | null;
  targetAudience?: string | null;
  interests?: string[] | null;
}

export type CampaignValidationPlatform =
  | "facebook_ads"
  | "instagram_ads"
  | "meta_combo";

const PLATFORM_PLACEMENT_RULES: Record<CampaignValidationPlatform, string[]> = {
  instagram_ads: [
    "meta_reels_stories_feed_combo",
    "instagram_feed",
    "instagram_story",
    "instagram_reels",
    "instagram_explore",
  ],
  facebook_ads: [
    "meta_reels_stories_feed_combo",
    "facebook_feed",
    "facebook_right_column",
    "facebook_instream_video",
    "facebook_search",
    "facebook_instant_article",
    "facebook_story",
    "facebook_reels",
    "facebook_marketplace",
  ],
  meta_combo: [
    "meta_reels_stories_feed_combo",
    "facebook_feed",
    "facebook_right_column",
    "facebook_instream_video",
    "facebook_search",
    "facebook_instant_article",
    "facebook_story",
    "facebook_reels",
    "facebook_marketplace",
    "instagram_feed",
    "instagram_story",
    "instagram_reels",
    "instagram_explore",
  ],
};

const LEGACY_PLACEMENT_ALIASES: Record<string, string> = {
  facebook_video_feeds: "facebook_reels",
  video_feeds: "facebook_reels",
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidAge(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 13 &&
    value <= 65;
}

function hasInvalidString(values: unknown[] | null | undefined): boolean {
  if (!Array.isArray(values)) return false;
  return values.some((item) =>
    typeof item !== "string" || item.trim().length === 0
  );
}

function isValidDateString(value: unknown): boolean {
  if (typeof value !== "string" || value.trim().length === 0) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
}

export function validateCampaignPayload(
  data: CampaignValidationInput,
  platform: CampaignValidationPlatform,
): CampaignValidationIssue[] {
  const issues: CampaignValidationIssue[] = [];

  if (!isNonEmptyString(data.name)) {
    issues.push({ field: "name", message: "Campaign name is required." });
  }

  if (!isNonEmptyString(data.description)) {
    issues.push({
      field: "description",
      message: "Campaign description is required.",
    });
  }

  if (!isNonEmptyString(data.ctaText)) {
    issues.push({
      field: "ctaText",
      message: "Call-to-action text is required.",
    });
  }

  if (!isNonEmptyString(data.imageUrl)) {
    issues.push({
      field: "imageUrl",
      message: "Primary image URL is required.",
    });
  } else if (!isValidHttpUrl(data.imageUrl)) {
    issues.push({
      field: "imageUrl",
      message: "Image URL must be an absolute HTTP(S) URL.",
    });
  }

  if (!isNonEmptyString(data.ctaUrl)) {
    issues.push({ field: "ctaUrl", message: "CTA URL is required." });
  } else if (!isValidHttpUrl(data.ctaUrl)) {
    issues.push({
      field: "ctaUrl",
      message: "CTA URL must be an absolute HTTP(S) URL.",
    });
  }

  if (!isPositiveNumber(data.budget)) {
    issues.push({
      field: "budget",
      message: "Budget must be a positive number.",
    });
  }

  if (
    data.minAge !== undefined && data.minAge !== null &&
    !isValidAge(data.minAge)
  ) {
    issues.push({
      field: "minAge",
      message: "Minimum age must be between 13 and 65.",
    });
  }

  if (
    data.maxAge !== undefined && data.maxAge !== null &&
    !isValidAge(data.maxAge)
  ) {
    issues.push({
      field: "maxAge",
      message: "Maximum age must be between 13 and 65.",
    });
  }

  if (
    isValidAge(data.minAge ?? null) &&
    isValidAge(data.maxAge ?? null) &&
    (data.minAge as number) > (data.maxAge as number)
  ) {
    issues.push({
      field: "ageRange",
      message: "Minimum age cannot exceed maximum age.",
    });
  }

  if (hasInvalidString(data.locations)) {
    issues.push({
      field: "locations",
      message: "Locations must be non-empty strings.",
    });
  }

  if (hasInvalidString(data.placement)) {
    issues.push({
      field: "placement",
      message: "Placements must be non-empty strings.",
    });
  } else if (Array.isArray(data.placement) && data.placement.length > 0) {
    const allowedPlacements = PLATFORM_PLACEMENT_RULES[platform];
    const allowedSet = new Set(allowedPlacements);
    for (const placement of data.placement) {
      const normalized = placement.trim().toLowerCase();
      const canonicalPlacement = LEGACY_PLACEMENT_ALIASES[normalized] ??
        normalized;
      if (!allowedSet.has(canonicalPlacement)) {
        issues.push({
          field: "placement",
          message:
            `Placement "${placement}" is not allowed for ${platform}. Allowed placements: ${allowedPlacements.join(", ")}.`,
        });
      }
    }
  }

  if (data.endDate && !isValidDateString(data.endDate)) {
    issues.push({
      field: "endDate",
      message: "End date must be a valid date string.",
    });
  }

  if (data.startDate && !isValidDateString(data.startDate)) {
    issues.push({
      field: "startDate",
      message: "Start date must be a valid date string.",
    });
  }

  if (
    typeof data.targetAudience === "string" &&
    data.targetAudience.trim().length === 0
  ) {
    issues.push({
      field: "targetAudience",
      message: "Audience must be a non-empty string.",
    });
  }

  if (hasInvalidString(data.interests)) {
    issues.push({
      field: "interests",
      message: "Interests must be non-empty strings.",
    });
  }

  return issues;
}
