// Audience (age / gender) data reported by the ad platforms, normalised to one
// shape so it can be stored per platform.
//
// This is measured data about who responded to an ad ON THAT PLATFORM. It is
// aggregate counts only (never individuals). It is private to the ad's owner
// (and the closed-loop learning); it is never shown publicly and never blended
// across platforms, because the same ad reaches different people on different
// platforms.

export type DemographicDimension = "age" | "gender";

export interface DemographicRow {
  dimension: DemographicDimension;
  // Canonical label: age -> "13-17" | "18-24" | "25-34" | "35-44" | "45-54" |
  // "55-64" | "55+" | "65+" | "unknown"; gender -> "female" | "male" | "unknown".
  bucket: string;
  impressions: number;
  clicks: number;
  spend: number;
  reach: number;
}

const AGE_BUCKETS = new Set([
  "13-17",
  "18-24",
  "25-34",
  "35-44",
  "45-54",
  "55-64",
  "55+",
  "65+",
  "unknown",
]);

/** Map a platform's age label (any of the known spellings) to a canonical bucket. */
export function normalizeAgeBucket(raw: unknown): string {
  if (typeof raw !== "string") return "unknown";
  const value = raw.trim().toUpperCase();
  if (!value) return "unknown";

  // Meta: "18-24", "65+"
  const direct = value.replace(/\s+/g, "");
  if (AGE_BUCKETS.has(direct.toLowerCase())) return direct.toLowerCase();

  // Google Ads: AGE_RANGE_18_24, AGE_RANGE_65_UP, AGE_RANGE_UNDETERMINED
  // TikTok: AGE_13_17, AGE_55_100
  const match = value.match(/^AGE(?:_RANGE)?_(\d{2})_(\d{2,3}|UP)$/);
  if (match) {
    const low = Number(match[1]);
    const highRaw = match[2];
    if (highRaw === "UP" || Number(highRaw) >= 100) {
      return low >= 65 ? "65+" : `${low}+`;
    }
    const candidate = `${low}-${highRaw}`;
    return AGE_BUCKETS.has(candidate) ? candidate : "unknown";
  }
  return "unknown";
}

/** Map a platform's gender label to "female" | "male" | "unknown". */
export function normalizeGenderBucket(raw: unknown): string {
  if (typeof raw !== "string") return "unknown";
  const value = raw.trim().toUpperCase();
  if (value === "FEMALE" || value === "GENDER_FEMALE") return "female";
  if (value === "MALE" || value === "GENDER_MALE") return "male";
  return "unknown";
}

const toNumber = (value: unknown): number => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Merge rows with the same dimension+bucket (summing the counts). */
export function mergeDemographicRows(rows: DemographicRow[]): DemographicRow[] {
  const merged = new Map<string, DemographicRow>();
  for (const row of rows) {
    const key = `${row.dimension}:${row.bucket}`;
    const existing = merged.get(key);
    if (existing) {
      existing.impressions += row.impressions;
      existing.clicks += row.clicks;
      existing.spend += row.spend;
      existing.reach += row.reach;
    } else {
      merged.set(key, { ...row });
    }
  }
  return Array.from(merged.values());
}

export function buildDemographicRow(
  dimension: DemographicDimension,
  rawBucket: unknown,
  counts: {
    impressions?: unknown;
    clicks?: unknown;
    spend?: unknown;
    reach?: unknown;
  },
): DemographicRow {
  return {
    dimension,
    bucket: dimension === "age"
      ? normalizeAgeBucket(rawBucket)
      : normalizeGenderBucket(rawBucket),
    impressions: toNumber(counts.impressions),
    clicks: toNumber(counts.clicks),
    spend: toNumber(counts.spend),
    reach: toNumber(counts.reach),
  };
}

// ---- Google Ads / YouTube (Google Ads API) ---------------------------------

/** GAQL for one audience dimension of a campaign, last 30 days. */
export function buildGoogleAudienceQuery(
  dimension: DemographicDimension,
  campaignResourceName: string,
  startIso: string,
  endIso: string,
): string {
  const view = dimension === "age" ? "age_range_view" : "gender_view";
  const field = dimension === "age"
    ? "ad_group_criterion.age_range.type"
    : "ad_group_criterion.gender.type";
  return `
      SELECT
        ${field},
        metrics.impressions,
        metrics.clicks,
        metrics.cost_micros
      FROM ${view}
      WHERE campaign.resource_name = '${campaignResourceName}'
        AND segments.date BETWEEN '${startIso}' AND '${endIso}'
    `;
}

/** Turn Google Ads search results for an audience query into normalised rows. */
export function parseGoogleAudienceResults(
  dimension: DemographicDimension,
  results: unknown,
): DemographicRow[] {
  if (!Array.isArray(results)) return [];
  const rows: DemographicRow[] = [];
  for (const entry of results) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as {
      adGroupCriterion?: {
        ageRange?: { type?: unknown };
        gender?: { type?: unknown };
      };
      metrics?: {
        impressions?: unknown;
        clicks?: unknown;
        costMicros?: unknown;
      };
    };
    const rawBucket = dimension === "age"
      ? record.adGroupCriterion?.ageRange?.type
      : record.adGroupCriterion?.gender?.type;
    rows.push(
      buildDemographicRow(dimension, rawBucket, {
        impressions: record.metrics?.impressions,
        clicks: record.metrics?.clicks,
        spend: toNumber(record.metrics?.costMicros) / 1_000_000,
      }),
    );
  }
  return mergeDemographicRows(rows);
}

// ---- Optional public label -------------------------------------------------
// Only for ads whose owner switched the label on. Built from ONE platform's
// numbers (the one where the ad reached the most people), never blended.

/** Smallest number of impressions on one platform before a label can show. */
export const PUBLIC_LABEL_MIN_IMPRESSIONS = 1000;
/** A group must make up at least this share of the platform's known-age reach. */
export const PUBLIC_LABEL_MIN_SHARE = 0.3;
/** Platforms not used for public labels (terms not yet confirmed). */
export const PUBLIC_LABEL_EXCLUDED_PLATFORMS = new Set(["tiktok_ads"]);

const UNDER_18 = "13-17";

export interface StoredAudienceRow {
  platform: string;
  dimension: string;
  bucket: string;
  impressions: number;
}

/** "Popular with ages 25-34", or null when nothing should be shown. */
export function computePublicAudienceLabel(
  rows: StoredAudienceRow[],
): string | null {
  const ageRows = rows.filter((row) =>
    row.dimension === "age" &&
    row.bucket !== "unknown" &&
    !PUBLIC_LABEL_EXCLUDED_PLATFORMS.has(row.platform) &&
    toNumber(row.impressions) > 0
  );

  const totals = new Map<string, number>();
  for (const row of ageRows) {
    totals.set(
      row.platform,
      (totals.get(row.platform) ?? 0) + toNumber(row.impressions),
    );
  }
  let platform: string | null = null;
  let platformTotal = 0;
  for (const [name, total] of totals) {
    if (total > platformTotal) {
      platform = name;
      platformTotal = total;
    }
  }
  if (!platform || platformTotal < PUBLIC_LABEL_MIN_IMPRESSIONS) return null;

  let top: { bucket: string; impressions: number } | null = null;
  for (const row of ageRows) {
    if (row.platform !== platform) continue;
    const impressions = toNumber(row.impressions);
    if (!top || impressions > top.impressions) {
      top = { bucket: row.bucket, impressions };
    }
  }
  // Never name a child age group. If it is the biggest group, show nothing
  // rather than point to a different group and mislead.
  if (!top || top.bucket === UNDER_18) return null;
  if (top.impressions / platformTotal < PUBLIC_LABEL_MIN_SHARE) return null;

  return `Popular with ages ${top.bucket}`;
}
