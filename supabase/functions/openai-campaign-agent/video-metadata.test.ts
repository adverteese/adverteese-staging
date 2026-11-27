import { describe, expect, it } from "vitest";

import { extractVideoMetadata } from "./video-metadata";

describe("extractVideoMetadata", () => {
  it("returns empty metadata for invalid input", () => {
    expect(extractVideoMetadata(null)).toEqual({});
    expect(extractVideoMetadata(undefined)).toEqual({});
  });

  it("prefers direct video fields when available", () => {
    const result = extractVideoMetadata({
      id: "job-123",
      video: {
        url: "https://example.com/video.mp4",
        thumbnail_url: "https://example.com/thumb.png",
      },
    });

    expect(result).toEqual({
      jobId: "job-123",
      url: "https://example.com/video.mp4",
      thumbnailUrl: "https://example.com/thumb.png",
    });
  });

  it("captures nested output content when video field is missing", () => {
    const result = extractVideoMetadata({
      output: [
        {
          id: "abc",
          content: [
            {
              asset_url: "https://example.com/video-output.mp4",
              thumbnail_url: "https://example.com/video-thumb.png",
            },
          ],
        },
      ],
    });

    expect(result).toEqual({
      jobId: "abc",
      url: "https://example.com/video-output.mp4",
      thumbnailUrl: "https://example.com/video-thumb.png",
    });
  });

  it("aggregates error messages from multiple sources", () => {
    const result = extractVideoMetadata({
      status: "failed",
      error: { message: "Primary error" },
      errors: [
        "Secondary issue",
        { message: "Tertiary problem" },
      ],
    });

    expect(result).toEqual({
      errorMessage: "Primary error; Secondary issue; Tertiary problem",
    });
  });
});
