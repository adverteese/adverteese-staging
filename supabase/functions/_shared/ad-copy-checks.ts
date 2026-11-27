// Deterministic checks for AI-generated ad copy — mirrors the n8n build's
// "Deterministic Checks" step. This is plain code, not an AI call: it scans
// text the AI already wrote and flags anything that matches a known risky
// pattern (see ad-rules.ts) or exceeds a platform's character limit.
//
// This does NOT fix anything and does NOT block saving the ad — it only
// produces a list of flags. What happens with those flags (auto-revise once,
// or leave for a human) is decided by whatever calls this function.
//
// Note: Google's publish code already silently shortens text to fit before
// sending to Google's API (see google-ads-integration/index.ts). This checker
// exists so an over-length headline gets flagged and looked at, instead of
// only being silently cut at publish time with no record of it happening.

import type { PublishingPlatform } from "./social-connections.ts";
import {
  FORBIDDEN_CLAIM_PATTERNS,
  PLATFORM_LIMITS,
} from "./ad-rules.ts";

export interface AdCopyCheckInput {
  headline?: string | null;
  body?: string | null;
  description?: string | null;
}

export interface ClaimIssue {
  field: string;
  label: string;
  matchedText: string;
}

export interface LengthIssue {
  field: string;
  limit: number;
  actualLength: number;
}

export interface AdCopyCheckResult {
  passed: boolean;
  claimIssues: ClaimIssue[];
  lengthIssues: LengthIssue[];
}

/** Scan one piece of text against every forbidden claim pattern. */
function scanTextForClaims(field: string, text: string | null | undefined): ClaimIssue[] {
  if (!text) return [];
  const issues: ClaimIssue[] = [];
  for (const { label, pattern } of FORBIDDEN_CLAIM_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      issues.push({ field, label, matchedText: match[0] });
    }
  }
  return issues;
}

/**
 * The strictest (smallest) applicable character limit across the selected
 * platforms. If no platforms were selected, there is nothing to check a
 * limit against, so this returns null (no length issue is raised).
 */
function strictestHeadlineLimit(platforms: PublishingPlatform[]): number | null {
  const limits: number[] = [];
  if (platforms.includes("google_ads")) {
    limits.push(PLATFORM_LIMITS.google_rsa.headline_max_chars);
  }
  if (platforms.includes("facebook_ads") || platforms.includes("instagram_ads")) {
    limits.push(PLATFORM_LIMITS.meta.headline_max_chars);
  }
  if (platforms.includes("youtube_ads")) {
    limits.push(PLATFORM_LIMITS.youtube.headline_max_chars);
  }
  if (platforms.includes("tiktok_ads")) {
    // TikTok has no distinct headline field — this is its display name,
    // derived from the same title text and silently truncated at publish
    // time if it runs long. See the comment on display_name_max_chars.
    limits.push(PLATFORM_LIMITS.tiktok.display_name_max_chars);
  }
  return limits.length > 0 ? Math.min(...limits) : null;
}

function strictestDescriptionLimit(platforms: PublishingPlatform[]): number | null {
  const limits: number[] = [];
  if (platforms.includes("google_ads")) {
    limits.push(PLATFORM_LIMITS.google_rsa.description_max_chars);
  }
  if (platforms.includes("facebook_ads") || platforms.includes("instagram_ads")) {
    limits.push(PLATFORM_LIMITS.meta.primary_text_recommended_chars);
  }
  if (platforms.includes("youtube_ads")) {
    limits.push(PLATFORM_LIMITS.youtube.description_max_chars);
  }
  if (platforms.includes("tiktok_ads")) {
    limits.push(PLATFORM_LIMITS.tiktok.primary_text_max_chars);
  }
  return limits.length > 0 ? Math.min(...limits) : null;
}

/**
 * Run every check against a piece of generated ad copy.
 *
 * @param input the generated headline/body/description text
 * @param platforms which platforms this ad is meant to publish to — the
 *   character-limit checks only apply the limits relevant to platforms
 *   actually selected, since an ad that's Meta-only doesn't need to meet
 *   Google's stricter 30-character headline rule.
 */
export function checkAdCopy(
  input: AdCopyCheckInput,
  platforms: PublishingPlatform[],
): AdCopyCheckResult {
  const claimIssues: ClaimIssue[] = [
    ...scanTextForClaims("headline", input.headline),
    ...scanTextForClaims("body", input.body),
    ...scanTextForClaims("description", input.description),
  ];

  const lengthIssues: LengthIssue[] = [];
  const headlineLimit = strictestHeadlineLimit(platforms);
  if (headlineLimit !== null && input.headline && input.headline.length > headlineLimit) {
    lengthIssues.push({
      field: "headline",
      limit: headlineLimit,
      actualLength: input.headline.length,
    });
  }
  const descriptionLimit = strictestDescriptionLimit(platforms);
  const descriptionText = input.description ?? input.body ?? null;
  if (
    descriptionLimit !== null &&
    descriptionText &&
    descriptionText.length > descriptionLimit
  ) {
    lengthIssues.push({
      field: input.description ? "description" : "body",
      limit: descriptionLimit,
      actualLength: descriptionText.length,
    });
  }

  return {
    passed: claimIssues.length === 0 && lengthIssues.length === 0,
    claimIssues,
    lengthIssues,
  };
}
