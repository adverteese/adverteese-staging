export interface CopyPackResponse {
  locale: string;
  rsa: {
    headlines: string[];
    descriptions: string[];
    paths: string[];
  };
  hashtags: {
    core: string[];
    niche: string[];
    seasonal: string[];
  };
  budget?: string;
}

type CopyPackResponseCandidate = {
  locale?: unknown;
  rsa?: unknown;
  hashtags?: unknown;
  budget?: unknown;
};

function extractJsonFromFences(content: string): string | null {
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/i;
  const match = content.match(fenceRegex);
  if (match && match[1]) {
    const inner = match[1].trim();
    if (inner.length > 0) return inner;
  }
  return null;
}

function extractJsonFromText(content: string): string | null {
  const firstBrace = content.indexOf("{");
  const lastBrace = content.lastIndexOf("}");

  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  return content.slice(firstBrace, lastBrace + 1).trim();
}

export function sanitizeJsonContent(content: string): string | null {
  if (!content) return null;

  const trimmed = content.trim();
  if (!trimmed) return null;

  const fenced = extractJsonFromFences(trimmed);
  if (fenced) return fenced;

  const sliced = extractJsonFromText(trimmed);
  if (sliced) return sliced;

  return trimmed;
}

export function normalizeStringArray(value: unknown): string[] {
  const results: string[] = [];

  const handleValue = (input: unknown) => {
    if (typeof input === "string") {
      const segments = input
        .split(/[\r\n,]+/)
        .map((segment) => segment.trim())
        .filter((segment) => segment.length > 0);

      if (segments.length > 0) {
        results.push(...segments);
      }
      return;
    }

    if (Array.isArray(input)) {
      for (const item of input) {
        handleValue(item);
      }
      return;
    }

    if (input && typeof input === "object") {
      const entries = Object.values(input as Record<string, unknown>);
      for (const item of entries) {
        handleValue(item);
      }
    }
  };

  handleValue(value);

  return results;
}

export function parseCopyPackResponse(
  content: string,
): CopyPackResponse | null {
  const sanitized = sanitizeJsonContent(content);
  if (!sanitized) return null;

  try {
    const parsed = JSON.parse(sanitized) as CopyPackResponseCandidate;
    if (!parsed || typeof parsed !== "object") return null;

    const rsaSource = parsed.rsa && typeof parsed.rsa === "object"
      ? (parsed.rsa as Record<string, unknown>)
      : {};
    const hashtagsSource =
      parsed.hashtags && typeof parsed.hashtags === "object"
        ? (parsed.hashtags as Record<string, unknown>)
        : {};

    const locale =
      typeof parsed.locale === "string" && parsed.locale.trim().length > 0
        ? parsed.locale
        : "en-US";

    const response: CopyPackResponse = {
      locale,
      rsa: {
        headlines: normalizeStringArray(rsaSource.headlines),
        descriptions: normalizeStringArray(rsaSource.descriptions),
        paths: normalizeStringArray(rsaSource.paths),
      },
      hashtags: {
        core: normalizeStringArray(hashtagsSource.core),
        niche: normalizeStringArray(hashtagsSource.niche),
        seasonal: normalizeStringArray(hashtagsSource.seasonal),
      },
    };

    if (typeof parsed.budget === "string") {
      response.budget = parsed.budget;
    }

    return response;
  } catch {
    return null;
  }
}
