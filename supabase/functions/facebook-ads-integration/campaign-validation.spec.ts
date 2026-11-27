import { describe, expect, it } from "vitest";
import { validateCampaignPayload } from "./campaign-validation.ts";

describe("validateCampaignPayload", () => {
  it("accepts a fully valid payload", () => {
    const issues = validateCampaignPayload({
      name: "Campaign",
      description: "Desc",
      imageUrl: "https://example.com/image.jpg",
      ctaText: "Learn More",
      ctaUrl: "https://example.com",
      budget: 50,
      placement: ["instagram_feed", "instagram_story"],
    }, "instagram_ads");

    expect(issues).toEqual([]);
  });

  it("flags missing required fields", () => {
    const issues = validateCampaignPayload({}, "facebook_ads");
    expect(issues.map((issue) => issue.field)).toEqual([
      "name",
      "description",
      "ctaText",
      "imageUrl",
      "ctaUrl",
      "budget",
    ]);
  });

  it("rejects invalid URLs and non-positive budget", () => {
    const issues = validateCampaignPayload({
      name: "Campaign",
      description: "Desc",
      imageUrl: "not-a-url",
      ctaText: "Go",
      ctaUrl: "ftp://example.com",
      budget: 0,
    }, "facebook_ads");

    expect(issues).toEqual([
      {
        field: "imageUrl",
        message: "Image URL must be an absolute HTTP(S) URL.",
      },
      { field: "ctaUrl", message: "CTA URL must be an absolute HTTP(S) URL." },
      { field: "budget", message: "Budget must be a positive number." },
    ]);
  });

  it("instagram_ads rejects facebook placements", () => {
    const issues = validateCampaignPayload({
      name: "Campaign",
      description: "Desc",
      imageUrl: "https://example.com/image.jpg",
      ctaText: "Learn More",
      ctaUrl: "https://example.com",
      budget: 50,
      placement: ["facebook_feed"],
    }, "instagram_ads");

    expect(issues).toContainEqual({
      field: "placement",
      message:
        'Placement "facebook_feed" is not allowed for instagram_ads. Allowed placements: meta_reels_stories_feed_combo, instagram_feed, instagram_story, instagram_reels, instagram_explore.',
    });
  });

  it("facebook_ads rejects instagram placements", () => {
    const issues = validateCampaignPayload({
      name: "Campaign",
      description: "Desc",
      imageUrl: "https://example.com/image.jpg",
      ctaText: "Learn More",
      ctaUrl: "https://example.com",
      budget: 50,
      placement: ["instagram_story"],
    }, "facebook_ads");

    expect(issues).toContainEqual({
      field: "placement",
      message:
        'Placement "instagram_story" is not allowed for facebook_ads. Allowed placements: meta_reels_stories_feed_combo, facebook_feed, facebook_right_column, facebook_instream_video, facebook_search, facebook_instant_article, facebook_story, facebook_reels, facebook_marketplace.',
    });
  });

  it("accepts valid instagram placements", () => {
    const issues = validateCampaignPayload({
      name: "Campaign",
      description: "Desc",
      imageUrl: "https://example.com/image.jpg",
      ctaText: "Learn More",
      ctaUrl: "https://example.com",
      budget: 50,
      placement: [
        "instagram_feed",
        "instagram_story",
        "instagram_reels",
        "instagram_explore",
      ],
    }, "instagram_ads");

    expect(issues).toEqual([]);
  });

  it("accepts legacy video feeds alias and extended facebook placements", () => {
    const issues = validateCampaignPayload({
      name: "Campaign",
      description: "Desc",
      imageUrl: "https://example.com/image.jpg",
      ctaText: "Learn More",
      ctaUrl: "https://example.com",
      budget: 50,
      placement: [
        "facebook_video_feeds",
        "facebook_right_column",
        "facebook_instream_video",
        "facebook_search",
        "facebook_instant_article",
      ],
    }, "facebook_ads");

    expect(issues).toEqual([]);
  });
});
