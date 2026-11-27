import { describe, expect, test } from "vitest";
import {
  classifyProviderError,
} from "./publish-error-taxonomy.ts";

describe("classifyProviderError", () => {
  test("classifies missing config", () => {
    const result = classifyProviderError(
      "google_ads",
      "Google Ads developer token is not configured.",
    );
    expect(result.errorClass).toBe("config_missing");
    expect(result.errorCode).toBe("CONFIG_MISSING");
  });

  test("classifies billing not ready", () => {
    const result = classifyProviderError(
      "tiktok_ads",
      "TikTok API error: Complete payment to continue",
    );
    expect(result.errorClass).toBe("billing_not_ready");
    expect(result.retryable).toBe(false);
  });

  test("classifies targeting errors", () => {
    const result = classifyProviderError(
      "tiktok_ads",
      "TikTok AdGroup API error: Missing required field(s): placements.",
    );
    expect(result.errorClass).toBe("targeting_invalid");
  });

  test("extracts provider request id when supplied", () => {
    const result = classifyProviderError(
      "google_ads",
      "Google Ads API 403",
      { requestId: "abc-123" },
    );
    expect(result.providerRequestId).toBe("abc-123");
  });
});
