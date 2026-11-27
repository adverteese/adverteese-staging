export interface VideoMetadata {
  url?: string;
  thumbnailUrl?: string;
  jobId?: string;
  errorMessage?: string;
}

const getNestedValue = (
  value: unknown,
  path: Array<string | number>,
): unknown => {
  let current: unknown = value;
  for (const key of path) {
    if (!current || typeof current !== "object") {
      return undefined;
    }
    const record = current as Record<string | number, unknown>;
    current = record[key];
  }
  return current;
};

const getNestedString = (
  value: unknown,
  path: Array<string | number>,
): string | undefined => {
  const result = getNestedValue(value, path);
  if (typeof result === "string") {
    const trimmed = result.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  return undefined;
};

const collectErrors = (source: unknown): string[] => {
  const errors: string[] = [];
  const primaryError = getNestedString(source, ["error", "message"]);
  if (primaryError) {
    errors.push(primaryError);
  }

  const errorList = getNestedValue(source, ["errors"]);
  if (Array.isArray(errorList)) {
    for (const entry of errorList) {
      if (typeof entry === "string" && entry.trim().length > 0) {
        errors.push(entry.trim());
      } else if (entry && typeof entry === "object") {
        const message = getNestedString(entry, ["message"]);
        if (message) errors.push(message);
      }
    }
  }

  const statusValue = getNestedString(source, ["status"]);
  if (
    statusValue && statusValue.toLowerCase() === "failed" && errors.length === 0
  ) {
    errors.push("Video generation failed");
  }

  return errors;
};

export function extractVideoMetadata(source: unknown): VideoMetadata {
  const metadata: VideoMetadata = {};
  if (!source || typeof source !== "object") {
    return metadata;
  }

  const errors = collectErrors(source);
  if (errors.length > 0) {
    metadata.errorMessage = errors.join("; ");
  }

  const urlCandidates = [
    getNestedString(source, ["video", "url"]),
    getNestedString(source, ["video", "download_url"]),
    getNestedString(source, ["video", "content_url"]),
    getNestedString(source, ["result", "video_url"]),
    getNestedString(source, ["result", "url"]),
    getNestedString(source, ["video_url"]),
    getNestedString(source, ["url"]),
    getNestedString(source, ["data", 0, "url"]),
    getNestedString(source, ["data", 0, "video_url"]),
    getNestedString(source, ["data", 0, "content_url"]),
    getNestedString(source, ["output", 0, "content", 0, "asset_url"]),
    getNestedString(source, ["output", 0, "content", 0, "video_url"]),
  ];
  metadata.url = urlCandidates.find((value): value is string => Boolean(value));

  const thumbnailCandidates = [
    getNestedString(source, ["video", "thumbnail_url"]),
    getNestedString(source, ["result", "thumbnail_url"]),
    getNestedString(source, ["thumbnail_url"]),
    getNestedString(source, ["data", 0, "thumbnail_url"]),
    getNestedString(source, ["output", 0, "content", 0, "thumbnail_url"]),
  ];
  metadata.thumbnailUrl = thumbnailCandidates.find((value): value is string =>
    Boolean(value)
  );

  const jobIdCandidates = [
    getNestedString(source, ["id"]),
    getNestedString(source, ["video", "id"]),
    getNestedString(source, ["result", "id"]),
    getNestedString(source, ["data", 0, "id"]),
    getNestedString(source, ["output", 0, "id"]),
  ];
  metadata.jobId = jobIdCandidates.find((value): value is string =>
    Boolean(value)
  );

  return metadata;
}
