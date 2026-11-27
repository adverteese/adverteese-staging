// Adds a small, quiet label to a business's website link so that THEIR own
// website statistics (for example Google Analytics) can show visitors that
// came from an Adverteese ad.
//
// Rules that keep this safe:
// - Only normal web links (http/https) are touched. Phone, email, WhatsApp
//   and any other kind of link are returned exactly as given.
// - Anything already on the link stays (including labels the business added
//   themselves, other settings, and the #section part).
// - If the business already labelled the link, we do not overwrite it.
// - If anything looks wrong, the original link is returned unchanged.

export type LinkMedium = "paid_social" | "cpc" | "paid_video" | "ads_page";

export interface LinkTagOptions {
  medium: LinkMedium;
  campaign?: string | null;
  source?: string;
}

const MAX_CAMPAIGN_CHARS = 50;

export function slugifyCampaign(raw: string | null | undefined): string {
  return String(raw ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_CAMPAIGN_CHARS)
    .replace(/-+$/g, "");
}

export function tagWebsiteLink(
  url: string | null | undefined,
  options: LinkTagOptions,
): string | null | undefined {
  if (typeof url !== "string") return url;
  const trimmed = url.trim();
  if (!trimmed) return url;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return url;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return url;

  const params = parsed.searchParams;
  if (!params.has("utm_source")) params.set("utm_source", options.source ?? "adverteese");
  if (!params.has("utm_medium")) params.set("utm_medium", options.medium);
  const campaign = slugifyCampaign(options.campaign);
  if (campaign && !params.has("utm_campaign")) params.set("utm_campaign", campaign);
  return parsed.toString();
}

/** Which label each platform's visitors get. */
export const PLATFORM_LINK_MEDIUM: Record<string, LinkMedium> = {
  facebook_ads: "paid_social",
  instagram_ads: "paid_social",
  tiktok_ads: "paid_social",
  google_ads: "cpc",
  youtube_ads: "paid_video",
};
