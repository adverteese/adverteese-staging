import { describe, expect, it } from "vitest";
import { parseCopyPackResponse } from "./response.ts";

describe("parseCopyPackResponse", () => {
  it("handles fenced json responses", () => {
    const mockResponse = [
      "Here is your ad copy:",
      "",
      "```json",
      "{",
      '  "locale": "en-US",',
      '  "rsa": {',
      '    "headlines": ["Headline 1", "Headline 2"],',
      '    "descriptions": ["Description A", "Description B"],',
      '    "paths": ["path-one", "path-two"]',
      "  },",
      '  "hashtags": {',
      '    "core": ["#core"],',
      '    "niche": ["#niche"],',
      '    "seasonal": ["#seasonal"]',
      "  }",
      "}",
      "```",
      "",
    ].join("\n");

    const result = parseCopyPackResponse(mockResponse);

    expect(result).not.toBeNull();
    expect(result?.rsa.headlines).toEqual(["Headline 1", "Headline 2"]);
    expect(result?.rsa.descriptions).toEqual([
      "Description A",
      "Description B",
    ]);
    expect(result?.hashtags.core).toEqual(["#core"]);
    expect(result?.hashtags.niche).toEqual(["#niche"]);
    expect(result?.hashtags.seasonal).toEqual(["#seasonal"]);
  });

  it("supplies a default locale when missing", () => {
    const mockResponse = JSON.stringify({
      rsa: {
        headlines: ["Headline 1", "Headline 2"],
        descriptions: ["Description A", "Description B"],
        paths: ["path-one", "path-two"],
      },
      hashtags: {
        core: ["#core"],
        niche: ["#niche"],
        seasonal: ["#seasonal"],
      },
    });

    const result = parseCopyPackResponse(mockResponse);

    expect(result).toEqual({
      locale: "en-US",
      rsa: {
        headlines: ["Headline 1", "Headline 2"],
        descriptions: ["Description A", "Description B"],
        paths: ["path-one", "path-two"],
      },
      hashtags: {
        core: ["#core"],
        niche: ["#niche"],
        seasonal: ["#seasonal"],
      },
    });
  });

  it("parses newline and comma delimited strings into arrays", () => {
    const mockResponse = JSON.stringify({
      locale: "en-GB",
      rsa: {
        headlines: "Headline One\nHeadline Two",
        descriptions: "Description one, Description two",
        paths: "path-one, path-two",
      },
      hashtags: {
        core: "#coreOne, #coreTwo",
        niche: "#nicheOne\n#nicheTwo",
        seasonal: "#seasonal",
      },
    });

    const result = parseCopyPackResponse(mockResponse);

    expect(result).toEqual({
      locale: "en-GB",
      rsa: {
        headlines: ["Headline One", "Headline Two"],
        descriptions: ["Description one", "Description two"],
        paths: ["path-one", "path-two"],
      },
      hashtags: {
        core: ["#coreOne", "#coreTwo"],
        niche: ["#nicheOne", "#nicheTwo"],
        seasonal: ["#seasonal"],
      },
    });
  });

  it("parses plain object responses into arrays", () => {
    const mockResponse = JSON.stringify({
      rsa: {
        headlines: { primary: "Headline 1", secondary: "Headline 2" },
        descriptions: { main: "Description A", alt: "Description B" },
        paths: { first: "path-one", second: "path-two" },
      },
      hashtags: {
        core: { main: "#core" },
        niche: { focused: "#niche" },
        seasonal: { timely: "#seasonal" },
      },
    });

    const result = parseCopyPackResponse(mockResponse);

    expect(result).toEqual({
      locale: "en-US",
      rsa: {
        headlines: ["Headline 1", "Headline 2"],
        descriptions: ["Description A", "Description B"],
        paths: ["path-one", "path-two"],
      },
      hashtags: {
        core: ["#core"],
        niche: ["#niche"],
        seasonal: ["#seasonal"],
      },
    });
  });
});
