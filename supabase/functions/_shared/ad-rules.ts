// Adverteese ad generation rules — single source of truth.
//
// This mirrors the "Knowledge Base" workflow from the n8n build: a fixed,
// hand-maintained list of platform limits, house rules, and forbidden claim
// patterns. Nothing here calls an AI model — it's just data that other
// functions (the copy generators, the deterministic checks step) read from,
// so every generator and every check uses the exact same rules.
//
// IMPORTANT: platform character limits change over time. Whoever maintains
// this file should re-check the current Google Ads and Meta Ads documented
// limits every few months, not just trust these numbers forever.

/** Character limits per platform/field, as documented by each platform. */
export const PLATFORM_LIMITS = {
  google_rsa: {
    headline_max_chars: 30,
    description_max_chars: 90,
    // Google Responsive Search Ads require at least this many headlines
    // and descriptions to serve properly.
    min_headlines: 3,
    min_descriptions: 2,
  },
  meta: {
    // Meta's own guidance: text longer than this gets truncated in most
    // placements, so we treat it as a hard limit rather than a suggestion.
    primary_text_recommended_chars: 125,
    headline_max_chars: 40,
    description_max_chars: 30,
  },
  tiktok: {
    primary_text_max_chars: 100,
    // TikTok ads don't have a separate "headline" field like Google/Meta/
    // YouTube do — this is the display name shown with the ad, which
    // tiktok-ads-integration derives from the ad's title and silently
    // truncates to this length at publish time (see
    // normalizeTikTokDisplayName). Checked against the same "headline"
    // field as the other platforms for that reason.
    display_name_max_chars: 40,
  },
  youtube: {
    headline_max_chars: 30,
    description_max_chars: 90,
  },
} as const;

/**
 * House rules that apply across every platform, in plain language.
 * These are documentation for humans (and future prompts) — the actual
 * enforcement of the claim-related ones happens via FORBIDDEN_CLAIM_PATTERNS
 * below, since "no unverified claims" isn't something code can check on its
 * own without a concrete pattern to match against.
 */
export const HOUSE_RULES = [
  "No unverified numeric or percentage claims (e.g. a specific %, £, or $ figure) unless it came directly from the client's own verified brief or website content.",
  "One clear call-to-action per ad — do not stack multiple competing CTAs.",
  "Do not claim a certification, award, or trust signal unless it was explicitly provided for that specific service by the client.",
  "Do not invent urgency (e.g. a deadline or limited-time claim) unless the client's brief states one.",
  "Default tone: clear and benefit-led, not hype-driven, unless the client's brief asks for a specific different tone.",
] as const;

/**
 * Forbidden claim patterns — case-insensitive regexes. If AI-generated ad
 * copy matches any of these, it should be flagged (not silently rejected —
 * a human or the revise-once step decides what to do with the flag).
 *
 * This list mirrors n8n's forbidden_claim_patterns and is deliberately
 * narrow: it only catches patterns someone thought to write down in
 * advance. It is a backstop, not a full compliance guarantee — the human
 * approval step in admin-ads still matters even after this exists.
 */
export const FORBIDDEN_CLAIM_PATTERNS: { label: string; pattern: RegExp }[] = [
  {
    label: "unverified percentage claim",
    pattern: /\b\d{1,3}(\.\d+)?\s?%/,
  },
  {
    label: "unverified currency figure",
    pattern: /[£$€]\s?\d+([.,]\d+)?/,
  },
  {
    label: "absolute guarantee language",
    pattern: /\b(guarantee(d)?|100%\s*safe|risk[- ]free|no\s*risk)\b/i,
  },
  {
    label: "superlative without basis",
    pattern: /\b(best|#1|number\s*one|top[- ]rated|leading)\b/i,
  },
  {
    label: "medical or health outcome claim",
    pattern: /\b(cure[sd]?|heal[s]?|treat[s]?\s+\w+\s+disease|diagnos\w*)\b/i,
  },
  {
    label: "fabricated urgency",
    pattern: /\b(only\s+\d+\s+(left|spots?|slots?)|ends?\s+(today|tonight)|last\s+chance)\b/i,
  },
] as const;

export type PlatformLimits = typeof PLATFORM_LIMITS;
export type ForbiddenPattern = typeof FORBIDDEN_CLAIM_PATTERNS[number];
