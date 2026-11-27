/**
 * How it works: Provides a resilient helper to verify whether a Facebook Ad Account has a payment method.
 * How to run: Import `checkFacebookPaymentMethod` and call it before creating campaigns.
 * Assumptions: The caller passes a valid marketing API access token and ad account ID.
 * Limits: Permissions or API outages may force us to skip verification; callers should surface warnings upstream.
 */
export type PaymentMethodCheckResult =
  | { status: "verified" }
  | { status: "verified_missing_payment_method"; reason: string }
  | { status: "skipped"; reason: string }
  | { status: "error"; reason: string };

export interface PaymentMethodCheckOptions {
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  log?: (event: string, details?: Record<string, unknown>) => void;
}

interface FacebookErrorPayload {
  error?: {
    code?: number;
    error_subcode?: number;
    message?: string;
    type?: string;
  };
}

type FundingSourceDetails =
  | null
  | undefined
  | Record<string, unknown>
  | Array<Record<string, unknown>>;

function extractEntries(
  details: FundingSourceDetails,
): Record<string, unknown>[] {
  if (!details) return [];
  if (Array.isArray(details)) {
    return details.filter((value): value is Record<string, unknown> => !!value);
  }
  if (typeof details === "object") {
    const record = details as Record<string, unknown>;
    if (Array.isArray(record.data)) {
      return record.data.filter((value): value is Record<string, unknown> =>
        !!value
      );
    }
    return [record];
  }
  return [];
}

const POSITIVE_KEYS = [
  "id",
  "funding_source_id",
  "credit_card_id",
  "funding_source_type",
  "display_string",
];
const NEGATIVE_BOOLEAN_KEYS = [
  "has_payment_method",
  "has_funding_source",
  "is_enabled",
];

function hasPositiveEvidence(entry: Record<string, unknown>): boolean {
  return POSITIVE_KEYS.some((key) => {
    const value = entry[key];
    if (typeof value === "string") return value.trim().length > 0;
    if (typeof value === "number") return Number.isFinite(value);
    return false;
  });
}

function hasNegativeEvidence(entry: Record<string, unknown>): boolean {
  if (
    NEGATIVE_BOOLEAN_KEYS.some((key) => entry[key] === false) ||
    ("funding_source_id" in entry &&
      (entry.funding_source_id === null || entry.funding_source_id === ""))
  ) {
    return true;
  }
  return false;
}

function analyzeFundingSourceDetails(details: FundingSourceDetails): {
  outcome: "has-payment" | "no-payment" | "inconclusive";
  evidence?: Record<string, unknown>[];
} {
  if (!details) {
    return { outcome: "inconclusive" };
  }

  const entries = extractEntries(details);
  if (entries.length === 0 && typeof details === "object") {
    const record = details as Record<string, unknown>;
    if (NEGATIVE_BOOLEAN_KEYS.some((key) => record[key] === false)) {
      return { outcome: "no-payment", evidence: [record] };
    }
  }

  const positives = entries.filter((entry) => hasPositiveEvidence(entry));
  if (positives.length > 0) {
    return { outcome: "has-payment", evidence: positives };
  }

  if (
    entries.length > 0 && entries.every((entry) => hasNegativeEvidence(entry))
  ) {
    return { outcome: "no-payment", evidence: entries };
  }

  return { outcome: "inconclusive", evidence: entries };
}

function shouldSkipVerification(
  status: number,
  code?: number,
  subcode?: number,
  message?: string,
): boolean {
  if (status === 403) return true; // Permission denied implies the token cannot see billing data.
  if (status === 400 && code === 100) {
    if (subcode === 33) return true; // Field missing / not accessible.
    if (message?.toLowerCase().includes("funding_source_details")) return true;
  }
  if (status === 400 && code === 10) return true; // Permission error.
  return false;
}

export async function checkFacebookPaymentMethod(
  accessToken: string,
  adAccountId: string,
  options: PaymentMethodCheckOptions = {},
): Promise<PaymentMethodCheckResult> {
  const fetcher = options.fetchImpl ?? fetch;
  const configuredVersion = typeof Deno !== "undefined"
      ? Deno.env.get("FACEBOOK_GRAPH_API_VERSION")?.trim()
      : undefined;
  let normalizedVersion = "v25.0";
  if (configuredVersion) {
    if (/^v\d+\.\d+$/i.test(configuredVersion)) {
      normalizedVersion = configuredVersion.toLowerCase();
    } else if (/^\d+\.\d+$/.test(configuredVersion)) {
      normalizedVersion = `v${configuredVersion}`;
    } else if (/^\d+$/.test(configuredVersion)) {
      normalizedVersion = `v${configuredVersion}.0`;
    }
  }
  const baseUrl = options.baseUrl ??
    `https://graph.facebook.com/${normalizedVersion}`;
  const log = options.log ?? (() => {});
  const url =
    `${baseUrl}/act_${adAccountId}?fields=funding_source_details&access_token=${accessToken}`;

  let response: Response;
  try {
    response = await fetcher(url);
  } catch (error) {
    const reason =
      "Unable to verify Facebook payment method due to a network error. Continuing, but monitor billing configuration.";
    log("Payment method fetch failed", {
      error: error instanceof Error ? error.message : String(error),
      reason,
    });
    return {
      status: "error",
      reason,
    };
  }

  if (!response.ok) {
    const raw = await response.text();
    let parsed: FacebookErrorPayload | undefined;
    try {
      parsed = raw ? (JSON.parse(raw) as FacebookErrorPayload) : undefined;
    } catch {
      // ignore malformed JSON
    }

    const code = parsed?.error?.code;
    const subcode = parsed?.error?.error_subcode;
    const message = parsed?.error?.message ?? raw;

    if (shouldSkipVerification(response.status, code, subcode, message)) {
      const reason =
        "Facebook payment method verification skipped because billing details are not accessible with the provided token.";
      log("Payment method verification skipped", {
        status: response.status,
        code,
        subcode,
        message,
        reason,
      });
      return {
        status: "skipped",
        reason,
      };
    }

    log("Payment method verification failed", {
      status: response.status,
      code,
      subcode,
      message,
    });

    if (code === 190 || response.status === 401) {
      throw new Error(`Payment method check failed (401): ${message}`);
    }

    return {
      status: "error",
      reason: `Payment method check failed (${response.status}): ${message}`,
    };
  }

  try {
    const result = await response.json();
    const analysis = analyzeFundingSourceDetails(
      result?.funding_source_details as FundingSourceDetails,
    );

    if (analysis.outcome === "has-payment") {
      log("Payment method verification completed", {
        evidenceCount: analysis.evidence?.length ?? 0,
      });
      return {
        status: "verified",
      };
    }

    if (analysis.outcome === "no-payment") {
      const reason =
        "Facebook ad account has no funding source configured. Campaign creation will be blocked until billing is added.";
      log("Payment method verification confirmed missing payment method", {
        evidenceCount: analysis.evidence?.length ?? 0,
        reason,
      });
      return {
        status: "verified_missing_payment_method",
        reason,
      };
    }

    const reason =
      "Facebook did not return billing details for this ad account. Continuing with campaign creation; verify payment setup in Business Manager.";
    log("Payment method verification inconclusive", {
      evidenceCount: analysis.evidence?.length ?? 0,
      reason,
    });
    return {
      status: "skipped",
      reason,
    };
  } catch (error) {
    const reason =
      "Unable to parse Facebook billing details. Assuming a payment method exists; verify billing in Facebook Business Manager.";
    log("Payment method parse failed", {
      error: error instanceof Error ? error.message : String(error),
      reason,
    });
    return {
      status: "skipped",
      reason,
    };
  }
}
