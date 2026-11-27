import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import type { PublishingPlatform } from "./social-connections.ts";
import { checkFacebookPaymentMethod } from "../facebook-ads-integration/payment-check.ts";

export type BillingStatus = "verified" | "unverified" | "unknown" | "error";

export interface BillingReadinessResult {
  success: boolean;
  billingStatus: BillingStatus;
  billingCheckedAt: string | null;
  billingMessage: string | null;
  billingEvidence: Record<string, unknown> | null;
}

export interface PlatformConnectionRecord {
  id: string;
  user_id: string;
  platform: PublishingPlatform;
  account_id: string | null;
  access_token: string | null;
  status: string;
}

const nowIso = () => new Date().toISOString();

const ok = (
  status: BillingStatus,
  message: string | null,
  evidence: Record<string, unknown> | null,
): BillingReadinessResult => ({
  success: status === "verified",
  billingStatus: status,
  billingCheckedAt: nowIso(),
  billingMessage: message,
  billingEvidence: evidence,
});

const parseNumericValue = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
};

const extractTikTokAdvertiserData = (
  payloadData: unknown,
): {
  status: string | null;
  balance: number | string | null;
  currency: string | null;
} | null => {
  if (!payloadData || typeof payloadData !== "object") return null;
  const data = payloadData as {
    list?: Array<Record<string, unknown>>;
    advertiser_ids?: Array<Record<string, unknown>>;
    status?: unknown;
    balance?: unknown;
    currency?: unknown;
  };

  const source = (Array.isArray(data.list) && data.list.length > 0
    ? data.list[0]
    : Array.isArray(data.advertiser_ids) && data.advertiser_ids.length > 0
    ? data.advertiser_ids[0]
    : data) as Record<string, unknown>;

  const status = typeof source.status === "string" ? source.status : null;
  const currency = typeof source.currency === "string" ? source.currency : null;
  const balanceValue = source.balance;
  const balance = typeof balanceValue === "number" || typeof balanceValue === "string"
    ? balanceValue
    : null;

  if (!status && balance == null && !currency) {
    return null;
  }

  return { status, balance, currency };
};

async function verifyMetaBilling(
  connection: PlatformConnectionRecord,
): Promise<BillingReadinessResult> {
  if (!connection.access_token || !connection.account_id) {
    return ok(
      "unknown",
      "Missing ad account or access token for billing verification.",
      null,
    );
  }
  try {
    const check = await checkFacebookPaymentMethod(
      connection.access_token,
      connection.account_id,
    );
    if (check.status === "verified") {
      return ok("verified", null, {
        provider: "meta",
        status: check.status,
      });
    }
    if (check.status === "verified_missing_payment_method") {
      return ok(
        "unverified",
        check.reason || "No payment method found for this Meta ad account.",
        {
          provider: "meta",
          status: check.status,
        },
      );
    }
    return ok(
      check.status === "error" ? "error" : "unknown",
      check.reason || "Could not confirm Meta payment method for this account.",
      {
        provider: "meta",
        status: check.status,
      },
    );
  } catch (error) {
    return ok(
      "error",
      error instanceof Error
        ? error.message
        : "Meta billing verification failed.",
      { provider: "meta" },
    );
  }
}

async function verifyTikTokBilling(
  connection: PlatformConnectionRecord,
): Promise<BillingReadinessResult> {
  if (!connection.access_token || !connection.account_id) {
    return ok(
      "unknown",
      "Missing TikTok advertiser account or access token for billing verification.",
      null,
    );
  }

  try {
    const accountId = connection.account_id;
    if (!/^\d+$/.test(accountId)) {
      return ok(
        "unknown",
        "TikTok advertiser ID is invalid. Reconnect and select a valid TikTok Ads advertiser account.",
        { provider: "tiktok", accountId },
      );
    }
    const appId = (Deno.env.get("SOCIAL_TIKTOK_CLIENT_ID") ?? "").trim();
    const appSecret = (Deno.env.get("SOCIAL_TIKTOK_CLIENT_SECRET") ?? "").trim();
    const fields = encodeURIComponent(
      JSON.stringify(["advertiser_id", "name", "currency", "status", "balance"]),
    );
    const requests: Array<{
      url: string;
      headers: Record<string, string>;
    }> = [
      {
        url:
          `https://business-api.tiktok.com/open_api/v1.3/advertiser/info/?advertiser_id=${
            encodeURIComponent(accountId)
          }&fields=${fields}`,
        headers: { "Access-Token": connection.access_token },
      },
      {
        url:
          `https://business-api.tiktok.com/open_api/v1.3/advertiser/info/?advertiser_ids=${
            encodeURIComponent(JSON.stringify([accountId]))
          }&fields=${fields}`,
        headers: { "Access-Token": connection.access_token },
      },
    ];

    let lastCode: number | null = null;
    let lastMessage: string | null = null;
    let lastHttpStatus: number | null = null;
    let sawScopeError = false;

    for (const request of requests) {
      const response = await fetch(request.url, { headers: request.headers });
      lastHttpStatus = response.status;
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return ok(
            "unverified",
            "TikTok account does not have billing-ready advertiser access.",
            { provider: "tiktok", status: response.status, accountId },
          );
        }
        continue;
      }

      const payload = await response.json() as {
        code?: number;
        message?: string;
        data?: unknown;
      };
      lastCode = typeof payload.code === "number" ? payload.code : null;
      lastMessage = payload.message ?? null;
      if (payload.code === 0) {
        const advertiserData = extractTikTokAdvertiserData(payload.data);
        const advertiserStatus = advertiserData?.status?.toUpperCase() ?? null;
        const advertiserBalance = parseNumericValue(advertiserData?.balance);
        const advertiserCurrency = advertiserData?.currency ?? null;

        if (
          advertiserStatus &&
          (
            advertiserStatus.includes("UNAUDITED") ||
            advertiserStatus.includes("DISABLE") ||
            advertiserStatus.includes("SUSPEND")
          )
        ) {
          return ok(
            "unverified",
            "TikTok advertiser billing is not active yet. Complete account payment/verification in TikTok Ads Manager, then reconnect or refresh billing.",
            {
              provider: "tiktok",
              accountId,
              status: advertiserStatus,
              balance: advertiserBalance,
              currency: advertiserCurrency,
            },
          );
        }

        if (
          advertiserStatus?.includes("SELF_SERVICE") &&
          advertiserBalance != null &&
          advertiserBalance <= 0
        ) {
          return ok(
            "unverified",
            "TikTok advertiser balance is empty. Add funds in TikTok Ads Manager and retry.",
            {
              provider: "tiktok",
              accountId,
              status: advertiserStatus,
              balance: advertiserBalance,
              currency: advertiserCurrency,
            },
          );
        }

        return ok("verified", null, {
          provider: "tiktok",
          accountId,
          status: advertiserStatus,
          balance: advertiserBalance,
          currency: advertiserCurrency,
        });
      }
      if (/lacks the required scope/i.test(lastMessage ?? "")) {
        sawScopeError = true;
      }
    }

    // Fallback for tokens that can list advertisers but are blocked from advertiser/info.
    if (appId && appSecret) {
      const fallbackRequests: Array<{
        url: string;
        method: "GET" | "POST";
        headers: Record<string, string>;
        body?: string;
      }> = [
        {
          url:
            `https://business-api.tiktok.com/open_api/v1.3/oauth2/advertiser/get/?app_id=${
              encodeURIComponent(appId)
            }&secret=${encodeURIComponent(appSecret)}&access_token=${
              encodeURIComponent(connection.access_token)
            }`,
          method: "GET",
          headers: {},
        },
        {
          url: "https://business-api.tiktok.com/open_api/v1.3/oauth2/advertiser/get/",
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            app_id: appId,
            secret: appSecret,
            access_token: connection.access_token,
          }),
        },
      ];

      for (const fallbackRequest of fallbackRequests) {
        const fallbackResponse = await fetch(fallbackRequest.url, {
          method: fallbackRequest.method,
          headers: fallbackRequest.headers,
          body: fallbackRequest.body,
        });
        lastHttpStatus = fallbackResponse.status;
        if (!fallbackResponse.ok) {
          continue;
        }

        const payload = await fallbackResponse.json() as {
          code?: number;
          message?: string;
          data?: {
            advertiser_ids?: Array<
              { advertiser_id?: string | number } | string | number
            >;
          };
        };
        lastCode = typeof payload.code === "number" ? payload.code : null;
        lastMessage = payload.message ?? null;
        if (/lacks the required scope/i.test(lastMessage ?? "")) {
          sawScopeError = true;
        }

        if (payload.code !== 0) {
          continue;
        }

        const advertiserValues = Array.isArray(payload.data?.advertiser_ids)
          ? payload.data!.advertiser_ids
          : [];
        const advertiserIds = advertiserValues
          .map((entry) => {
            if (entry == null) return null;
            if (typeof entry === "string" || typeof entry === "number") {
              return String(entry);
            }
            if (
              typeof entry === "object" &&
              "advertiser_id" in entry &&
              entry.advertiser_id != null
            ) {
              return String(entry.advertiser_id);
            }
            return null;
          })
          .filter((id): id is string => id !== null);

        const hasAccount = advertiserIds.some((id) =>
          id === String(accountId)
        );
        if (hasAccount) {
          return ok("verified", null, {
            provider: "tiktok",
            accountId,
            fallback: "oauth2/advertiser/get",
          });
        }

        return ok(
          "unverified",
          "Connected TikTok token does not include the selected advertiser account.",
          {
            provider: "tiktok",
            accountId,
            fallback: "oauth2/advertiser/get",
            advertiserCount: advertiserIds.length,
          },
        );
      }
    }

    if (sawScopeError) {
      return ok(
        "unverified",
        "TikTok authorization is missing required API scopes. Reconnect this account after granting advertiser/account read permissions in your TikTok app.",
        {
          provider: "tiktok",
          accountId,
          code: lastCode,
          status: lastHttpStatus,
          message: lastMessage,
        },
      );
    }

    const normalizedMessage = (lastMessage ?? "").trim();
    if (/missing data for required fields/i.test(normalizedMessage)) {
      return ok(
        "unknown",
        "TikTok billing check could not validate advertiser details. Reconnect the account or choose a different advertiser.",
        {
          provider: "tiktok",
          accountId,
          code: lastCode,
          status: lastHttpStatus,
          message: lastMessage,
        },
      );
    }

    return ok(
      "unknown",
      normalizedMessage || "TikTok billing verification did not complete.",
      {
        provider: "tiktok",
        accountId,
        code: lastCode,
        status: lastHttpStatus,
        message: lastMessage,
      },
    );
  } catch (error) {
    return ok(
      "error",
      error instanceof Error
        ? error.message
        : "TikTok billing verification failed.",
      { provider: "tiktok" },
    );
  }
}

async function verifyGoogleFamilyBilling(
  connection: PlatformConnectionRecord,
  supabase?: SupabaseClient,
): Promise<BillingReadinessResult> {
  if (!connection.access_token || !connection.account_id) {
    return ok(
      "unknown",
      "Missing Google Ads account or access token for billing verification.",
      null,
    );
  }

  const normalizeCustomerId = (value: string | null | undefined): string => {
    if (!value) return "";
    const digitsOnly = value.replace(/[^\d]/g, "");
    return digitsOnly.length === 10 ? digitsOnly : "";
  };

  const envDeveloperToken = (Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN") ?? "")
    .trim();
  const envCustomerId = normalizeCustomerId(
    Deno.env.get("GOOGLE_ADS_CUSTOMER_ID") ?? "",
  );
  const envLoginCustomerId = normalizeCustomerId(
    Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID") ?? "",
  );

  let configDeveloperToken = "";
  let configCustomerId = "";
  let configLoginCustomerId = "";
  if (supabase) {
    const { data: config, error } = await supabase
      .from("platform_configurations")
      .select("developer_token, api_key, api_secret")
      .eq("platform", "google_ads")
      .maybeSingle<{
        developer_token?: string | null;
        api_key?: string | null;
        api_secret?: string | null;
      }>();
    if (!error) {
      configDeveloperToken = (config?.developer_token ?? "").trim();
      configCustomerId = normalizeCustomerId(config?.api_key ?? "");
      configLoginCustomerId = normalizeCustomerId(config?.api_secret ?? "");
    }
  }

  const developerToken = envDeveloperToken || configDeveloperToken;
  const loginCustomerId = envLoginCustomerId || configLoginCustomerId;

  if (!developerToken) {
    return ok(
      "unknown",
      "Google Ads developer token is not configured.",
      { provider: "google" },
    );
  }

  const customerCandidates = [
    normalizeCustomerId(connection.account_id),
    envCustomerId,
    configCustomerId,
  ].filter((value, index, array): value is string =>
    Boolean(value) && array.indexOf(value) === index
  );

  if (!customerCandidates.length) {
    return ok(
      "unknown",
      "Google Ads customer ID is missing or invalid for this connection.",
      { provider: "google", accountId: connection.account_id },
    );
  }

  const loginHeaderCandidates = [
    loginCustomerId,
    "",
    ...customerCandidates,
  ].filter((value, index, array) => array.indexOf(value) === index);

  const attemptedChecks: Array<{
    endpoint: "customer" | "accessible";
    customerId?: string;
    loginCustomerId: string | null;
    status: number;
  }> = [];
  let sawAuthError = false;
  let sawNotFound = false;
  let sawAccessibleSuccess = false;
  let maxAccessibleCount = 0;
  const accessibleSamples = new Set<string>();
  let lastStatus: number | null = null;

  try {
    const baseHeaders: Record<string, string> = {
      Authorization: `Bearer ${connection.access_token}`,
      "developer-token": developerToken,
    };

    for (const customerId of customerCandidates) {
      for (const loginHeaderId of loginHeaderCandidates) {
        const response = await fetch(
          `https://googleads.googleapis.com/v23/customers/${customerId}`,
          {
            headers: {
              ...baseHeaders,
              ...(loginHeaderId
                ? { "login-customer-id": loginHeaderId }
                : {}),
            },
          },
        );
        attemptedChecks.push({
          endpoint: "customer",
          customerId,
          loginCustomerId: loginHeaderId || null,
          status: response.status,
        });
        lastStatus = response.status;

        if (response.ok) {
          return ok("verified", null, {
            provider: "google",
            customerId,
            loginCustomerId: loginHeaderId || null,
            method: "customer_get",
          });
        }
        if (response.status === 401 || response.status === 403) {
          sawAuthError = true;
          continue;
        }
        if (response.status === 404) {
          sawNotFound = true;
        }
      }
    }

    for (const loginHeaderId of loginHeaderCandidates) {
      const response = await fetch(
        "https://googleads.googleapis.com/v23/customers:listAccessibleCustomers",
        {
          headers: {
            ...baseHeaders,
            ...(loginHeaderId
              ? { "login-customer-id": loginHeaderId }
              : {}),
          },
        },
      );
      attemptedChecks.push({
        endpoint: "accessible",
        loginCustomerId: loginHeaderId || null,
        status: response.status,
      });
      lastStatus = response.status;

      if (response.ok) {
        sawAccessibleSuccess = true;
        const payload = await response.json().catch(() => ({})) as {
          resourceNames?: string[];
        };
        const accessibleIds = Array.isArray(payload.resourceNames)
          ? payload.resourceNames
            .map((resourceName) => {
              const match = /^customers\/(\d{10})$/u.exec(resourceName);
              return match?.[1] ?? null;
            })
            .filter((value): value is string => Boolean(value))
          : [];
        maxAccessibleCount = Math.max(maxAccessibleCount, accessibleIds.length);
        accessibleIds.slice(0, 5).forEach((id) => accessibleSamples.add(id));
        const matchedCustomerId = customerCandidates.find((candidate) =>
          accessibleIds.includes(candidate)
        );
        if (matchedCustomerId) {
          return ok("verified", null, {
            provider: "google",
            customerId: matchedCustomerId,
            loginCustomerId: loginHeaderId || null,
            method: "list_accessible_customers",
            accessibleCount: accessibleIds.length,
          });
        }
        if (accessibleIds.length > 0) {
          return ok(
            "unverified",
            "Google token is valid but does not include access to the configured Ads customer ID.",
            {
              provider: "google",
              customerCandidates,
              loginCustomerId: loginHeaderId || null,
              accessibleCount: accessibleIds.length,
            },
          );
        }
      } else if (response.status === 401 || response.status === 403) {
        sawAuthError = true;
      } else if (response.status === 404) {
        sawNotFound = true;
      }
    }

    if (sawAccessibleSuccess && maxAccessibleCount === 0) {
      return ok(
        "unverified",
        "Google OAuth user has no accessible Google Ads customers. Reconnect using a Google account that has access to your Ads account.",
        {
          provider: "google",
          customerCandidates,
          hasLoginCustomerId: Boolean(loginCustomerId),
          attemptedChecks,
        },
      );
    }

    if (sawAuthError) {
      return ok(
        "unverified",
        "Google account does not have billing-ready access to this Ads customer.",
        {
          provider: "google",
          customerCandidates,
          hasLoginCustomerId: Boolean(loginCustomerId),
          attemptedChecks,
        },
      );
    }
    if (sawNotFound) {
      return ok(
        "unknown",
        `Google billing verification returned 404. Verify GOOGLE_ADS_CUSTOMER_ID and GOOGLE_ADS_LOGIN_CUSTOMER_ID (manager ID) settings.`,
        {
          provider: "google",
          customerCandidates,
          hasLoginCustomerId: Boolean(loginCustomerId),
          attemptedChecks,
        },
      );
    }

    return ok(
      "unknown",
      `Google billing verification returned ${
        lastStatus ?? "an unexpected response"
      }.`,
      {
        provider: "google",
        customerCandidates,
        accessibleSamples: Array.from(accessibleSamples),
        hasLoginCustomerId: Boolean(loginCustomerId),
        attemptedChecks,
      },
    );
  } catch (error) {
    return ok(
      "error",
      error instanceof Error
        ? error.message
        : "Google billing verification failed.",
      {
        provider: "google",
        customerCandidates,
        hasLoginCustomerId: Boolean(loginCustomerId),
        attemptedChecks,
      },
    );
  }
}

export async function evaluateBillingReadiness(
  connection: PlatformConnectionRecord,
  supabase?: SupabaseClient,
): Promise<BillingReadinessResult> {
  if (connection.status !== "connected") {
    return ok(
      "unverified",
      "Connection is not currently connected.",
      { status: connection.status },
    );
  }
  switch (connection.platform) {
    case "facebook_ads":
    case "instagram_ads":
      return verifyMetaBilling(connection);
    case "tiktok_ads":
      return verifyTikTokBilling(connection);
    case "google_ads":
    case "youtube_ads":
      return verifyGoogleFamilyBilling(connection, supabase);
    default:
      return ok(
        "unknown",
        "Billing verification is not implemented for this platform.",
        null,
      );
  }
}

export async function persistBillingReadiness(
  supabase: SupabaseClient,
  connectionId: string,
  result: BillingReadinessResult,
): Promise<void> {
  await supabase
    .from("user_platform_connections")
    .update({
      billing_status: result.billingStatus,
      billing_checked_at: result.billingCheckedAt,
      billing_message: result.billingMessage,
      billing_evidence: result.billingEvidence,
    })
    .eq("id", connectionId);
}
