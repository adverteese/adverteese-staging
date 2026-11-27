/**
 * How it works: Provides helpers for marking and detecting service-to-service Edge Function requests.
 * How to run: Import `ensureInternalCallHeaders` before invoking another function and use
 * `hasInternalCallHeader` to inspect inbound requests.
 * Assumptions: Callers supply mutable header records when mutating; header detection accepts either
 * `Headers` or plain records.
 * Limits: Detection only checks for the literal boolean string `true`; callers must ensure they set
 * that exact value when marking requests.
 */
export const INTERNAL_CALL_HEADER = "x-internal-call";

export type HeaderRecord = Record<string, string> | undefined;

type HeaderInput =
  | Headers
  | Record<string, string | null | undefined>
  | undefined;

function readHeader(headers: HeaderInput, name: string): string | undefined {
  if (!headers) return undefined;

  if (typeof (headers as Headers).get === "function") {
    try {
      const value = (headers as Headers).get(name);
      return value === null ? undefined : value;
    } catch {
      // Fall through to record-based lookup if `.get` throws for any reason.
    }
  }

  const record = headers as Record<string, string | null | undefined>;
  const lowerName = name.toLowerCase();
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() === lowerName) {
      const value = record[key];
      return typeof value === "string" ? value : undefined;
    }
  }

  return undefined;
}

/**
 * Ensures the caller headers include the Supabase-recognized internal-call marker.
 * Existing headers are preserved; an existing internal-call flag is normalized to `true`.
 */
export function ensureInternalCallHeaders(
  headers?: Record<string, string>,
): Record<string, string> {
  const normalized: Record<string, string> = { ...(headers ?? {}) };

  const existing = normalized[INTERNAL_CALL_HEADER];
  if (typeof existing === "string" && existing.toLowerCase() === "true") {
    normalized[INTERNAL_CALL_HEADER] = "true";
    return normalized;
  }

  normalized[INTERNAL_CALL_HEADER] = "true";
  return normalized;
}

/**
 * Detects whether inbound headers explicitly mark the request as an internal function invocation.
 */
export function hasInternalCallHeader(headers: HeaderInput): boolean {
  const value = readHeader(headers, INTERNAL_CALL_HEADER);
  return typeof value === "string" && value.toLowerCase() === "true";
}

export interface InternalInvocationAnalysisOptions {
  headers: HeaderInput;
  token: string | null | undefined;
  serviceRoleKey?: string | null;
}

export interface InternalInvocationAnalysisResult {
  isMarkedInternal: boolean;
  isServiceRoleToken: boolean;
  isTrustedInternal: boolean;
}

/**
 * Evaluates inbound requests to determine whether they are trusted internal invocations.
 * The call is trusted when both the request token matches the configured service-role key and the
 * caller explicitly marks the invocation as internal.
 */
export function analyzeInternalInvocation({
  headers,
  token,
  serviceRoleKey,
}: InternalInvocationAnalysisOptions): InternalInvocationAnalysisResult {
  const resolvedServiceRoleKey = serviceRoleKey ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const normalizedToken = token ?? "";
  const isServiceRoleToken = Boolean(resolvedServiceRoleKey) &&
    normalizedToken === resolvedServiceRoleKey;
  const isMarkedInternal = hasInternalCallHeader(headers);

  return {
    isMarkedInternal,
    isServiceRoleToken,
    isTrustedInternal: isServiceRoleToken && isMarkedInternal,
  };
}
