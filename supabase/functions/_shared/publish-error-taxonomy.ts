export type ProviderErrorClass =
  | "config_missing"
  | "auth_missing_scope"
  | "token_invalid_or_expired"
  | "billing_not_ready"
  | "permission_denied"
  | "targeting_invalid"
  | "creative_invalid"
  | "provider_transient"
  | "provider_permanent";

export interface ClassifiedProviderError {
  errorClass: ProviderErrorClass;
  errorCode: string;
  retryable: boolean;
  message: string;
  providerRequestId?: string | null;
}

const DEFAULT_CLASSIFICATION: ClassifiedProviderError = {
  errorClass: "provider_permanent",
  errorCode: "PROVIDER_PERMANENT",
  retryable: false,
  message: "Provider returned a permanent error.",
  providerRequestId: null,
};

function normalizeMessage(message: string | null | undefined): string {
  return (message ?? "").trim();
}

function looksLikeTransient(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("temporarily unavailable") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("try again later") ||
    lower.includes("internal server error") ||
    /\b5\d\d\b/.test(lower);
}

function extractProviderRequestId(
  details: unknown,
): string | null {
  if (!details || typeof details !== "object") return null;
  const candidates = [
    "requestId",
    "request_id",
    "x-request-id",
    "request-id",
    "trace_id",
    "traceId",
  ];
  for (const key of candidates) {
    const value = (details as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

export function classifyProviderError(
  platform: string,
  message: string | null | undefined,
  details?: unknown,
): ClassifiedProviderError {
  const normalized = normalizeMessage(message);
  if (!normalized) {
    return {
      ...DEFAULT_CLASSIFICATION,
      message: "Provider returned an unknown error.",
      providerRequestId: extractProviderRequestId(details),
    };
  }

  const lower = normalized.toLowerCase();

  if (
    lower.includes("not configured") ||
    lower.includes("credentials incomplete") ||
    lower.includes("api credentials not configured")
  ) {
    return {
      errorClass: "config_missing",
      errorCode: "CONFIG_MISSING",
      retryable: false,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  if (
    lower.includes("scope") ||
    lower.includes("permission scope") ||
    lower.includes("missing required api scopes")
  ) {
    return {
      errorClass: "auth_missing_scope",
      errorCode: "AUTH_SCOPE_MISSING",
      retryable: false,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  if (
    lower.includes("access_token is empty") ||
    lower.includes("token expired") ||
    lower.includes("invalid access token") ||
    lower.includes("oauth") && lower.includes("token")
  ) {
    return {
      errorClass: "token_invalid_or_expired",
      errorCode: "TOKEN_INVALID_OR_EXPIRED",
      retryable: false,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  if (
    lower.includes("billing") ||
    lower.includes("payment") ||
    lower.includes("complete payment to continue") ||
    lower.includes("needs billing") ||
    lower.includes("not billable")
  ) {
    return {
      errorClass: "billing_not_ready",
      errorCode: "BILLING_NOT_READY",
      retryable: false,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  if (
    lower.includes("permission denied") ||
    lower.includes("doesn't have permission") ||
    lower.includes("does not have permission") ||
    lower.includes("forbidden") ||
    lower.includes("unauthorized")
  ) {
    return {
      errorClass: "permission_denied",
      errorCode: "PERMISSION_DENIED",
      retryable: false,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  if (
    lower.includes("location_ids") ||
    lower.includes("zipcode_ids") ||
    lower.includes("placements") ||
    lower.includes("targeting") ||
    lower.includes("frequency cap")
  ) {
    return {
      errorClass: "targeting_invalid",
      errorCode: "TARGETING_INVALID",
      retryable: false,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  if (
    lower.includes("creative") ||
    lower.includes("image") ||
    lower.includes("video") ||
    lower.includes("asset")
  ) {
    return {
      errorClass: "creative_invalid",
      errorCode: "CREATIVE_INVALID",
      retryable: false,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  if (looksLikeTransient(lower)) {
    return {
      errorClass: "provider_transient",
      errorCode: "PROVIDER_TRANSIENT",
      retryable: true,
      message: normalized,
      providerRequestId: extractProviderRequestId(details),
    };
  }

  return {
    ...DEFAULT_CLASSIFICATION,
    message: normalized,
    providerRequestId: extractProviderRequestId(details),
  };
}

export function asPublicationErrorMetadata(
  platform: string,
  message: string | null | undefined,
  details?: unknown,
): Record<string, unknown> {
  const classified = classifyProviderError(platform, message, details);
  return {
    error_class: classified.errorClass,
    error_code: classified.errorCode,
    provider_request_id: classified.providerRequestId ?? null,
    retryable: classified.retryable,
  };
}
