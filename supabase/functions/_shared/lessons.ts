// Turns one business's past ads into a few plain lessons.
//
// Rules that keep it honest:
// - A business only ever learns from its OWN ads.
// - A lesson needs at least MIN_ELIGIBLE_ADS ads that each had at least
//   MIN_VIEWS views, and the winner must beat the other side by a clear margin.
// - Wording is "tends to", never "will", and always says how many ads were
//   compared.
// - Audience (age/gender) data is never used here.

export const MIN_ELIGIBLE_ADS = 3;
export const MIN_VIEWS = 100;
/** The better side must beat the other by at least this factor. */
export const MIN_WIN_RATIO = 1.25;
/** One platform must be best in at least this share of ads. */
export const MIN_PLATFORM_SHARE = 0.6;
/** An edit habit needs the same change on at least this many ads. */
export const MIN_EDIT_ADS = 3;
const MAX_PRINCIPLE_LESSONS = 2;

/** Plans (and admin access) that include learning from past ads. */
const PREMIUM_TIERS = new Set(["premium", "enterprise", "admin"]);

export function isPremiumTier(tier: unknown): boolean {
  return typeof tier === "string" && PREMIUM_TIERS.has(tier.trim().toLowerCase());
}

export interface ImpactRowForLessons {
  ad_id: string;
  has_video: boolean | null;
  platform_impressions: number | null;
  platform_clicks: number | null;
  adverteese_views: number | null;
  adverteese_clicks: number | null;
  best_platform: string | null;
  principles_applied: string[] | null;
}

/** The most recent button text a client changed an ad to. */
export interface ButtonEdit {
  ad_id: string;
  cta_text: string;
}

export interface Lesson {
  key: string;
  kind: "media_type" | "best_platform" | "principle" | "button_habit";
  lesson: string;
  ads_compared: number;
  evidence: Record<string, unknown>;
}

const PLATFORM_NAME: Record<string, string> = {
  facebook_ads: "Facebook",
  instagram_ads: "Instagram",
  google_ads: "Google",
  youtube_ads: "YouTube",
  tiktok_ads: "TikTok",
};

const num = (value: number | null | undefined): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const viewsOf = (row: ImpactRowForLessons) =>
  num(row.platform_impressions) + num(row.adverteese_views);
const clicksOf = (row: ImpactRowForLessons) =>
  num(row.platform_clicks) + num(row.adverteese_clicks);

function rateOf(rows: ImpactRowForLessons[]): number {
  const views = rows.reduce((sum, row) => sum + viewsOf(row), 0);
  const clicks = rows.reduce((sum, row) => sum + clicksOf(row), 0);
  return views > 0 ? clicks / views : 0;
}

const round2 = (value: number) => Math.round(value * 10000) / 100;

function principleLabel(raw: string): string {
  return raw.replace(/[_-]+/g, " ").trim().toLowerCase();
}

/** Ads with enough views for their results to mean something. */
export function eligibleAds(rows: ImpactRowForLessons[]): ImpactRowForLessons[] {
  return rows.filter((row) => viewsOf(row) >= MIN_VIEWS);
}

export function deriveLessons(
  rows: ImpactRowForLessons[],
  buttonEdits: ButtonEdit[] = [],
): Lesson[] {
  const lessons: Lesson[] = [];
  const eligible = eligibleAds(rows);

  if (eligible.length >= MIN_ELIGIBLE_ADS) {
    // 1. Video or image
    const videos = eligible.filter((row) => row.has_video === true);
    const images = eligible.filter((row) => row.has_video !== true);
    if (videos.length > 0 && images.length > 0) {
      const videoRate = rateOf(videos);
      const imageRate = rateOf(images);
      const [winner, loser, winRate, loseRate] = videoRate >= imageRate
        ? ["video", "image", videoRate, imageRate]
        : ["image", "video", imageRate, videoRate];
      if (loseRate > 0 ? winRate / loseRate >= MIN_WIN_RATIO : winRate > 0) {
        lessons.push({
          key: "media_type",
          kind: "media_type",
          lesson:
            `Your ${winner} ads tend to get more clicks than your ${loser} ads (${eligible.length} ads compared).`,
          ads_compared: eligible.length,
          evidence: {
            video_ads: videos.length,
            image_ads: images.length,
            video_click_rate_pct: round2(videoRate),
            image_click_rate_pct: round2(imageRate),
          },
        });
      }
    }

    // 2. Best platform
    const withBest = eligible.filter((row) => row.best_platform);
    if (withBest.length >= MIN_ELIGIBLE_ADS) {
      const counts = new Map<string, number>();
      for (const row of withBest) {
        counts.set(row.best_platform!, (counts.get(row.best_platform!) ?? 0) + 1);
      }
      const [platform, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      if (count / withBest.length >= MIN_PLATFORM_SHARE) {
        lessons.push({
          key: "best_platform",
          kind: "best_platform",
          lesson: `${PLATFORM_NAME[platform] ?? platform} has been your best platform in ${count} of ${withBest.length} ads.`,
          ads_compared: withBest.length,
          evidence: { platform, ads_where_best: count, ads_with_results: withBest.length },
        });
      }
    }

    // 3. Principles Anabel applied
    const principles = new Set<string>();
    for (const row of eligible) {
      for (const principle of row.principles_applied ?? []) principles.add(principle);
    }
    const candidates: { principle: string; ratio: number; withCount: number }[] = [];
    for (const principle of principles) {
      const withP = eligible.filter((row) => (row.principles_applied ?? []).includes(principle));
      const withoutP = eligible.filter((row) => !(row.principles_applied ?? []).includes(principle));
      // Needs at least two ads using it, so one lucky ad is not a pattern.
      if (withP.length < 2 || withoutP.length < 1) continue;
      const withRate = rateOf(withP);
      const withoutRate = rateOf(withoutP);
      if (withRate <= 0) continue;
      const ratio = withoutRate > 0 ? withRate / withoutRate : Number.POSITIVE_INFINITY;
      if (ratio >= MIN_WIN_RATIO) {
        candidates.push({ principle, ratio, withCount: withP.length });
      }
    }
    candidates.sort((a, b) => b.ratio - a.ratio || b.withCount - a.withCount);
    for (const candidate of candidates.slice(0, MAX_PRINCIPLE_LESSONS)) {
      lessons.push({
        key: `principle:${candidate.principle}`,
        kind: "principle",
        lesson:
          `Ads that used ${principleLabel(candidate.principle)} tend to get more clicks (${eligible.length} ads compared).`,
        ads_compared: eligible.length,
        evidence: { principle: candidate.principle, ads_using_it: candidate.withCount },
      });
    }
  }

  // 4. Button habit: the same change on several ads.
  const byText = new Map<string, { text: string; ads: Set<string> }>();
  for (const edit of buttonEdits) {
    const text = edit.cta_text.trim();
    if (!text) continue;
    const norm = text.toLowerCase();
    const entry = byText.get(norm) ?? { text, ads: new Set<string>() };
    entry.ads.add(edit.ad_id);
    byText.set(norm, entry);
  }
  const habit = [...byText.values()].sort((a, b) => b.ads.size - a.ads.size)[0];
  if (habit && habit.ads.size >= MIN_EDIT_ADS) {
    lessons.push({
      key: "button_habit",
      kind: "button_habit",
      lesson: `You usually change the button to "${habit.text}" (${habit.ads.size} of your ads).`,
      ads_compared: habit.ads.size,
      evidence: { button_text: habit.text, ads: habit.ads.size },
    });
  }

  return lessons;
}

/** Plain text block for the Strategist and Creator. Suggestions, not facts. */
export function formatLessonsForPrompt(lessonTexts: string[]): string | null {
  const lines = lessonTexts.map((text) => text.trim()).filter(Boolean).slice(0, 5);
  if (lines.length === 0) return null;
  return lines.map((line) => `- ${line}`).join("\n");
}
