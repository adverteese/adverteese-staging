import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { encode as encodeBase64 } from "https://deno.land/std@0.190.0/encoding/base64.ts";
import { Image } from "https://deno.land/x/imagescript@1.2.15/mod.ts";
import { analyzeInternalInvocation } from "../_shared/internal-call.ts";
import {
  buildGoogleAudienceQuery,
  type DemographicRow,
  parseGoogleAudienceResults,
} from "../_shared/audience-demographics.ts";
import {
  convertWebpToPngBytes,
  isLikelyWebpImage,
} from "../_shared/webp-conversion.ts";

interface LogDetails {
  [key: string]: unknown;
}

const logStep = (step: string, details?: LogDetails) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : "";
  logger.info(`[YOUTUBE-ADS] ${step}${detailsStr}`);
};

interface YouTubeCampaignData {
  name: string;
  description: string;
  imageUrl: string;
  videoUrl?: string;
  ctaText: string;
  ctaUrl: string;
  budget: number;
  targetAudience?: string;
  keywords?: string[];
  locations?: string[];
  placements?: string[];
  startDate?: string;
  endDate?: string;
  objective?: string;
}

interface YouTubeAdsRequest {
  action:
    | "create_campaign"
    | "update_campaign"
    | "pause_campaign"
    | "resume_campaign"
    | "get_performance"
    | "get_demographics";
  adId: string;
  credentialMode?: "connected_account" | "platform_wallet";
  platformConnectionId?: string;
  campaignData?: YouTubeCampaignData;
  campaignId?: string;
}

const resolveCredentialMode = (
  value: unknown,
): "connected_account" | "platform_wallet" =>
  value === "platform_wallet" ? "platform_wallet" : "connected_account";

interface GoogleAdsCredentials {
  developerToken: string;
  clientId?: string;
  clientSecret?: string;
  fallbackClientId?: string;
  fallbackClientSecret?: string;
  refreshToken?: string;
  accessToken?: string;
  accessTokenExpiresAt?: string | null;
  customerId: string;
  loginCustomerId?: string;
}

interface GoogleAdsTokenResponse {
  access_token: string;
  expires_in?: number;
  token_type?: string;
}

class GoogleAdsApiClient {
  private readonly credentials: GoogleAdsCredentials;
  private accessToken?: string;
  private accessTokenExpiryMs?: number;
  private readonly baseUrl = "https://googleads.googleapis.com/v23";
  public readonly customerId: string;
  public readonly loginCustomerId?: string;

  constructor(credentials: GoogleAdsCredentials) {
    this.credentials = credentials;
    this.customerId = sanitizeCustomerId(credentials.customerId);
    this.loginCustomerId = credentials.loginCustomerId
      ? sanitizeCustomerId(credentials.loginCustomerId)
      : undefined;

    const providedAccessToken = credentials.accessToken?.trim();
    if (providedAccessToken) {
      this.accessToken = providedAccessToken;
    }

    if (credentials.accessTokenExpiresAt) {
      const parsed = Date.parse(credentials.accessTokenExpiresAt);
      if (Number.isFinite(parsed) && parsed > 0) {
        this.accessTokenExpiryMs = parsed;
      }
    }
  }

  private async ensureAccessToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.accessToken) {
      // Always try the cached access token first; refresh only after explicit auth failure.
      return this.accessToken;
    }

    if (this.accessToken && !this.credentials.refreshToken) {
      return this.accessToken;
    }

    if (!this.credentials.refreshToken) {
      throw new Error(
        "YouTube Ads credentials are missing both a valid access token and refresh token.",
      );
    }

    if (
      !this.credentials.clientId || !this.credentials.clientSecret
    ) {
      if (
        !this.credentials.fallbackClientId ||
        !this.credentials.fallbackClientSecret
      ) {
        throw new Error(
          "YouTube Ads credentials are missing OAuth client ID/client secret required for token refresh.",
        );
      }
    }

    const refreshCandidates: Array<{ clientId: string; clientSecret: string }> = [];
    if (this.credentials.clientId && this.credentials.clientSecret) {
      refreshCandidates.push({
        clientId: this.credentials.clientId,
        clientSecret: this.credentials.clientSecret,
      });
    }
    if (this.credentials.fallbackClientId && this.credentials.fallbackClientSecret) {
      const duplicate = refreshCandidates.some((candidate) =>
        candidate.clientId === this.credentials.fallbackClientId &&
        candidate.clientSecret === this.credentials.fallbackClientSecret
      );
      if (!duplicate) {
        refreshCandidates.push({
          clientId: this.credentials.fallbackClientId,
          clientSecret: this.credentials.fallbackClientSecret,
        });
      }
    }

    if (refreshCandidates.length === 0) {
      throw new Error(
        "YouTube Ads credentials are missing OAuth client ID/client secret required for token refresh.",
      );
    }

    let lastOauthPayload: unknown = null;
    let sawUnauthorizedClient = false;
    for (const candidate of refreshCandidates) {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: this.credentials.refreshToken,
          client_id: candidate.clientId,
          client_secret: candidate.clientSecret,
        }).toString(),
      });

      const tokenText = await tokenResponse.text();
      let tokenJson: GoogleAdsTokenResponse;
      try {
        tokenJson = JSON.parse(tokenText) as GoogleAdsTokenResponse;
      } catch {
        throw new Error(
          `Google OAuth returned non-JSON token response: ${tokenText.slice(0, 200)}`,
        );
      }

      if (tokenResponse.ok && tokenJson.access_token) {
        const now = Date.now();
        this.accessToken = tokenJson.access_token;
        this.accessTokenExpiryMs = now + (tokenJson.expires_in ?? 3600) * 1000;
        return this.accessToken;
      }

      lastOauthPayload = tokenJson;
      const oauthError = (tokenJson as { error?: string }).error;
      if (oauthError === "unauthorized_client") {
        sawUnauthorizedClient = true;
      }
    }

    if (sawUnauthorizedClient) {
      throw new Error(
        "Google OAuth unauthorized_client while refreshing access token. " +
          "The refresh token was issued for a different OAuth client or " +
          "the client is not allowed. Align SOCIAL_GOOGLE_CLIENT_ID/" +
          "SOCIAL_GOOGLE_CLIENT_SECRET with the OAuth client used during " +
          "Google/YouTube connect and reconnect the account.",
      );
    }

    throw new Error(
      `Google OAuth error: ${JSON.stringify(lastOauthPayload ?? {})}`,
    );
  }

  private async request<T = unknown>(
    path: string,
    body: unknown,
    method: string = "POST",
  ) {
    const buildHeaders = (accessToken: string): Record<string, string> => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        "developer-token": this.credentials.developerToken,
        "Content-Type": "application/json",
      };
      if (this.loginCustomerId) {
        headers["login-customer-id"] = this.loginCustomerId;
      }
      return headers;
    };
    const url = `${this.baseUrl}/${path}`;
    const serializedBody = body ? JSON.stringify(body) : undefined;

    let accessToken = await this.ensureAccessToken();
    let response = await fetch(url, {
      method,
      headers: buildHeaders(accessToken),
      body: serializedBody,
    });

    if (
      (response.status === 401 || response.status === 403) &&
      this.credentials.refreshToken &&
      this.credentials.clientId &&
      this.credentials.clientSecret
    ) {
      accessToken = await this.ensureAccessToken(true);
      response = await fetch(url, {
        method,
        headers: buildHeaders(accessToken),
        body: serializedBody,
      });
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Google Ads API ${response.status}: ${errorText}`);
    }

    if (
      response.status === 204 || response.headers.get("Content-Length") === "0"
    ) {
      return {} as T;
    }

    return (await response.json()) as T;
  }

  public mutate<T = unknown>(resourcePath: string, body: unknown) {
    return this.request<T>(resourcePath, body, "POST");
  }

  public search<T = unknown>(resourcePath: string, body: unknown) {
    return this.request<T>(resourcePath, body, "POST");
  }

  public async listAccessibleCustomers(): Promise<string[]> {
    const buildHeaders = (accessToken: string): Record<string, string> => {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        "developer-token": this.credentials.developerToken,
      };
      if (this.loginCustomerId) {
        headers["login-customer-id"] = this.loginCustomerId;
      }
      return headers;
    };

    let accessToken = await this.ensureAccessToken();
    let response = await fetch(
      `${this.baseUrl}/customers:listAccessibleCustomers`,
      {
        method: "GET",
        headers: buildHeaders(accessToken),
      },
    );

    if (
      (response.status === 401 || response.status === 403) &&
      this.credentials.refreshToken &&
      this.credentials.clientId &&
      this.credentials.clientSecret
    ) {
      accessToken = await this.ensureAccessToken(true);
      response = await fetch(
        `${this.baseUrl}/customers:listAccessibleCustomers`,
        {
          method: "GET",
          headers: buildHeaders(accessToken),
        },
      );
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Google Ads API ${response.status} listAccessibleCustomers failed: ${errorText}`,
      );
    }

    const payload = await response.json().catch(() => ({}));
    return mapGoogleAccessibleCustomerIds(payload);
  }
}

function sanitizeCustomerId(id: string) {
  return id.replace(/[^0-9]/g, "");
}

function normalizeGoogleCustomerId(value: string | null | undefined): string {
  if (!value) return "";
  const digitsOnly = value.replace(/[^0-9]/g, "");
  return digitsOnly.length === 10 ? digitsOnly : "";
}

function mapGoogleAccessibleCustomerIds(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const resourceNames = (payload as { resourceNames?: unknown }).resourceNames;
  if (!Array.isArray(resourceNames)) return [];
  return resourceNames
    .map((item) => {
      if (typeof item !== "string") return null;
      const match = /^customers\/(\d{10})$/u.exec(item.trim());
      return match?.[1] ?? null;
    })
    .filter((item): item is string => Boolean(item));
}

function isEnabledCustomerStatus(status: unknown): boolean {
  return typeof status === "string" && status.toUpperCase() === "ENABLED";
}

function buildLoginCustomerProbeCandidates(
  configuredLoginCustomerId: string | undefined,
  selectedCustomerId: string,
  targetCustomerId: string,
): Array<string | undefined> {
  const ordered = [
    configuredLoginCustomerId,
    selectedCustomerId,
    undefined,
    targetCustomerId,
  ];
  const seen = new Set<string>();
  const result: Array<string | undefined> = [];
  for (const candidate of ordered) {
    if (!candidate) {
      if (!seen.has("__none__")) {
        seen.add("__none__");
        result.push(undefined);
      }
      continue;
    }
    const normalized = normalizeGoogleCustomerId(candidate);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

interface CustomerProbeResult {
  manager: boolean | null;
  status: string | null;
  usedLoginCustomerId?: string;
  errors: string[];
}

async function probeCustomerInfo(
  credentials: GoogleAdsCredentials,
  customerId: string,
  loginCandidates: Array<string | undefined>,
): Promise<CustomerProbeResult> {
  const errors: string[] = [];
  for (const loginCandidate of loginCandidates) {
    const probeCredentials: GoogleAdsCredentials = {
      ...credentials,
      customerId,
      loginCustomerId: loginCandidate,
    };
    const probeClient = new GoogleAdsApiClient(probeCredentials);
    try {
      const probe = await probeClient.search<{
        results?: Array<{
          customer?: {
            manager?: boolean;
            status?: string;
          };
        }>;
      }>(`customers/${sanitizeCustomerId(customerId)}/googleAds:search`, {
        query: "SELECT customer.manager, customer.status FROM customer LIMIT 1",
      });
      const customer = probe.results?.[0]?.customer;
      return {
        manager: typeof customer?.manager === "boolean" ? customer.manager : null,
        status: typeof customer?.status === "string" ? customer.status : null,
        usedLoginCustomerId: loginCandidate,
        errors,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(
        `login_customer_id=${loginCandidate ?? "none"} -> ${message}`,
      );
    }
  }

  return {
    manager: null,
    status: null,
    errors,
  };
}

interface ManagerDescendantLookupResult {
  customerId: string | null;
  usedLoginCustomerId?: string;
  errors: string[];
}

async function findEnabledNonManagerDescendant(
  credentials: GoogleAdsCredentials,
  managerCustomerId: string,
  loginCandidates: Array<string | undefined>,
): Promise<ManagerDescendantLookupResult> {
  const errors: string[] = [];
  for (const loginCandidate of loginCandidates) {
    const managerCredentials: GoogleAdsCredentials = {
      ...credentials,
      customerId: managerCustomerId,
      loginCustomerId: loginCandidate,
    };
    const managerClient = new GoogleAdsApiClient(managerCredentials);
    try {
      const enabledChildLookup = await managerClient.search<{
        results?: Array<{
          customerClient?: {
            clientCustomer?: string;
          };
        }>;
      }>(`customers/${sanitizeCustomerId(managerCustomerId)}/googleAds:search`, {
        query:
          "SELECT customer_client.client_customer, customer_client.level FROM customer_client WHERE customer_client.manager = FALSE AND customer_client.status = ENABLED ORDER BY customer_client.level ASC LIMIT 1",
      });

      const childCustomerId = extractCustomerIdFromResourceName(
        enabledChildLookup.results?.[0]?.customerClient?.clientCustomer,
      );
      if (childCustomerId) {
        return {
          customerId: childCustomerId,
          usedLoginCustomerId: loginCandidate,
          errors,
        };
      }

      errors.push(
        `login_customer_id=${
          loginCandidate ?? "none"
        } -> no enabled non-manager descendant`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(
        `login_customer_id=${loginCandidate ?? "none"} -> ${message}`,
      );
    }
  }

  return {
    customerId: null,
    errors,
  };
}

function toCampaignResourceName(customerId: string, campaignId: string): string {
  const trimmed = campaignId.trim();
  if (/^customers\/\d{10}\/campaigns\/\d+$/u.test(trimmed)) {
    return trimmed;
  }
  const idMatch = /(\d+)$/u.exec(trimmed);
  if (!idMatch) return trimmed;
  return `customers/${sanitizeCustomerId(customerId)}/campaigns/${idMatch[1]}`;
}

function extractCustomerIdFromResourceName(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const match = /customers\/(\d{10})/u.exec(value);
  return match?.[1] ?? null;
}

async function resolveWritableCampaignCustomer(
  credentials: GoogleAdsCredentials,
): Promise<GoogleAdsCredentials> {
  const selectedCustomerId = sanitizeCustomerId(credentials.customerId);
  if (!selectedCustomerId) return credentials;

  const selectedLoginCandidates = buildLoginCustomerProbeCandidates(
    credentials.loginCustomerId,
    selectedCustomerId,
    selectedCustomerId,
  );
  const selectedProbe = await probeCustomerInfo(
    credentials,
    selectedCustomerId,
    selectedLoginCandidates,
  );
  const isManager = selectedProbe.manager === true;
  const selectedStatus = selectedProbe.status;
  const selectedIsEnabled = isEnabledCustomerStatus(selectedStatus);
  if (!isManager && selectedIsEnabled) {
    return {
      ...credentials,
      customerId: selectedCustomerId,
      loginCustomerId: selectedProbe.usedLoginCustomerId ??
        credentials.loginCustomerId,
    };
  }

  const accessibleIdsSeen = new Set<string>();
  const candidateProbeSummaries: string[] = [];
  const descendantProbeSummaries: string[] = [];
  const selectedProbeErrorSummaries: string[] = [];
  const accessibleLookupErrorSummaries: string[] = [];

  if (selectedProbe.errors.length > 0) {
    selectedProbeErrorSummaries.push(...selectedProbe.errors);
  }

  if (isManager) {
    const selectedDescendant = await findEnabledNonManagerDescendant(
      credentials,
      selectedCustomerId,
      selectedLoginCandidates,
    );
    descendantProbeSummaries.push(
      `${selectedCustomerId}->${selectedDescendant.customerId ?? "none"}(login=${
        selectedDescendant.usedLoginCustomerId ?? "none"
      },errors=${selectedDescendant.errors.length})`,
    );
    if (selectedDescendant.customerId) {
      const validatedDescendant = await probeCustomerInfo(
        credentials,
        selectedDescendant.customerId,
        buildLoginCustomerProbeCandidates(
          selectedDescendant.usedLoginCustomerId ??
            selectedCustomerId,
          selectedCustomerId,
          selectedDescendant.customerId,
        ),
      );
      candidateProbeSummaries.push(
        `validated:${selectedDescendant.customerId}(manager=${
          validatedDescendant.manager ?? "unknown"
        },status=${validatedDescendant.status ?? "unknown"},login=${
          validatedDescendant.usedLoginCustomerId ?? "none"
        },errors=${validatedDescendant.errors.length})`,
      );
      if (
        validatedDescendant.manager === false &&
        isEnabledCustomerStatus(validatedDescendant.status)
      ) {
        return {
          ...credentials,
          customerId: selectedDescendant.customerId,
          loginCustomerId: validatedDescendant.usedLoginCustomerId ??
            selectedCustomerId,
        };
      }
    }
  }

  let accessibleIds: string[] = [];
  const accessibleLoginCandidates = buildLoginCustomerProbeCandidates(
    selectedProbe.usedLoginCustomerId ??
      credentials.loginCustomerId,
    selectedCustomerId,
    selectedCustomerId,
  );
  for (const loginCandidate of accessibleLoginCandidates) {
    const selectedClient = new GoogleAdsApiClient({
      ...credentials,
      customerId: selectedCustomerId,
      loginCustomerId: loginCandidate,
    });
    try {
      const ids = await selectedClient.listAccessibleCustomers();
      for (const id of ids) {
        accessibleIdsSeen.add(id);
      }
      if (ids.length > 0) {
        accessibleIds = ids;
        break;
      }
    } catch (accessibleError) {
      accessibleLookupErrorSummaries.push(
        `login_customer_id=${loginCandidate ?? "none"} -> ${
          accessibleError instanceof Error
            ? accessibleError.message
            : String(accessibleError)
        }`,
      );
    }
  }

  if (accessibleLookupErrorSummaries.length > 0) {
    logStep("Failed to resolve accessible customer fallback", {
      errors: accessibleLookupErrorSummaries.slice(0, 3),
      totalErrors: accessibleLookupErrorSummaries.length,
    });
  }

  const candidates = accessibleIds
    .filter((id) => id !== selectedCustomerId);

  for (const candidateId of candidates) {
    const probe = await probeCustomerInfo(
      credentials,
      candidateId,
      buildLoginCustomerProbeCandidates(
        selectedProbe.usedLoginCustomerId ??
          credentials.loginCustomerId ??
          (isManager ? selectedCustomerId : undefined),
        selectedCustomerId,
        candidateId,
      ),
    );
    candidateProbeSummaries.push(
      `${candidateId}(manager=${probe.manager ?? "unknown"},status=${
        probe.status ?? "unknown"
      },login=${probe.usedLoginCustomerId ?? "none"},errors=${
        probe.errors.length
      })`,
    );

    if (probe.manager === false && isEnabledCustomerStatus(probe.status)) {
      return {
        ...credentials,
        customerId: candidateId,
        loginCustomerId: probe.usedLoginCustomerId ?? credentials.loginCustomerId,
      };
    }

    const shouldTryDescendantLookup = probe.manager === true ||
      probe.manager === null;
    if (shouldTryDescendantLookup) {
      const descendant = await findEnabledNonManagerDescendant(
        credentials,
        candidateId,
        buildLoginCustomerProbeCandidates(
          probe.usedLoginCustomerId ??
            credentials.loginCustomerId ??
            selectedCustomerId,
          selectedCustomerId,
          candidateId,
        ),
      );
      descendantProbeSummaries.push(
        `${candidateId}->${descendant.customerId ?? "none"}(login=${
          descendant.usedLoginCustomerId ?? "none"
        },errors=${descendant.errors.length})`,
      );

      if (descendant.customerId) {
        const validatedDescendant = await probeCustomerInfo(
          credentials,
          descendant.customerId,
          buildLoginCustomerProbeCandidates(
            descendant.usedLoginCustomerId ??
              candidateId,
            selectedCustomerId,
            descendant.customerId,
          ),
        );
        candidateProbeSummaries.push(
          `validated:${descendant.customerId}(manager=${
            validatedDescendant.manager ?? "unknown"
          },status=${validatedDescendant.status ?? "unknown"},login=${
            validatedDescendant.usedLoginCustomerId ?? "none"
          },errors=${validatedDescendant.errors.length})`,
        );
        if (
          validatedDescendant.manager === false &&
          isEnabledCustomerStatus(validatedDescendant.status)
        ) {
          return {
            ...credentials,
            customerId: descendant.customerId,
            loginCustomerId: validatedDescendant.usedLoginCustomerId ??
              candidateId,
          };
        }
      }
    }
  }

  throw new Error(
    `Selected Google Ads account (${selectedCustomerId}) is ${
      isManager ? "a manager" : "not enabled"
    } and no enabled non-manager writable customer was found. Accessible customers: ${
      Array.from(accessibleIdsSeen).join(", ") || "(none)"
    }. Candidate probes: ${
      candidateProbeSummaries.join("; ") || "(none)"
    }. Descendant probes: ${
      descendantProbeSummaries.join("; ") || "(none)"
    }. Selected probes: ${
      selectedProbeErrorSummaries.join("; ") || "(none)"
    }. Accessible lookup errors: ${
      accessibleLookupErrorSummaries.join("; ") || "(none)"
    }. Select a 10-digit non-manager customer ID or reconnect with a Google Ads client account.`,
  );
}

async function fetchImageBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch image asset: ${response.status} ${response.statusText}`,
    );
  }
  const arrayBuffer = await response.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

function encodeImageBytes(bytes: Uint8Array, mimeType: string) {
  return {
    data: encodeBase64(bytes),
    mimeType,
  };
}

const DEMAND_GEN_IMAGE_SIZES = {
  marketingLandscape: { width: 1200, height: 628 },
  squareMarketing: { width: 1200, height: 1200 },
  logo: { width: 512, height: 512 },
};

async function centerCropAndResizeImage(
  sourceBytes: Uint8Array,
  targetWidth: number,
  targetHeight: number,
): Promise<Uint8Array> {
  let image = await Image.decode(sourceBytes);
  const targetRatio = targetWidth / targetHeight;
  const currentRatio = image.width / image.height;

  if (Math.abs(currentRatio - targetRatio) > 0.01) {
    if (currentRatio > targetRatio) {
      const newWidth = Math.max(
        1,
        Math.min(image.width, Math.round(image.height * targetRatio)),
      );
      const offsetX = Math.max(0, Math.floor((image.width - newWidth) / 2));
      image = image.crop(offsetX, 0, newWidth, image.height);
    } else {
      const newHeight = Math.max(
        1,
        Math.min(image.height, Math.round(image.width / targetRatio)),
      );
      const offsetY = Math.max(0, Math.floor((image.height - newHeight) / 2));
      image = image.crop(0, offsetY, image.width, newHeight);
    }
  }

  if (image.width !== targetWidth || image.height !== targetHeight) {
    image = image.resize(targetWidth, targetHeight);
  }

  return await image.encode();
}

async function prepareDemandGenImageVariants(
  sourceUrl: string,
): Promise<{
  logo: { bytes: Uint8Array; mimeType: string };
  marketingLandscape: { bytes: Uint8Array; mimeType: string };
  squareMarketing: { bytes: Uint8Array; mimeType: string };
}> {
  let sourceBytes = await fetchImageBytes(sourceUrl);
  if (isLikelyWebpImage(sourceBytes, undefined, sourceUrl)) {
    try {
      sourceBytes = await convertWebpToPngBytes(sourceBytes);
      logStep("Converted WEBP image to PNG for YouTube Ads assets", {
        sourceUrl,
      });
    } catch (error) {
      throw new Error(
        `WEBP image conversion failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
  const [marketingLandscapeBytes, squareMarketingBytes, logoBytes] =
    await Promise.all([
      centerCropAndResizeImage(
        sourceBytes,
        DEMAND_GEN_IMAGE_SIZES.marketingLandscape.width,
        DEMAND_GEN_IMAGE_SIZES.marketingLandscape.height,
      ),
      centerCropAndResizeImage(
        sourceBytes,
        DEMAND_GEN_IMAGE_SIZES.squareMarketing.width,
        DEMAND_GEN_IMAGE_SIZES.squareMarketing.height,
      ),
      centerCropAndResizeImage(
        sourceBytes,
        DEMAND_GEN_IMAGE_SIZES.logo.width,
        DEMAND_GEN_IMAGE_SIZES.logo.height,
      ),
    ]);

  return {
    logo: { bytes: logoBytes, mimeType: "IMAGE_PNG" },
    marketingLandscape: {
      bytes: marketingLandscapeBytes,
      mimeType: "IMAGE_PNG",
    },
    squareMarketing: {
      bytes: squareMarketingBytes,
      mimeType: "IMAGE_PNG",
    },
  };
}

async function uploadImageAsset(
  client: GoogleAdsApiClient,
  name: string,
  image: { bytes: Uint8Array; mimeType: string },
): Promise<string> {
  const encoded = encodeImageBytes(image.bytes, image.mimeType);
  const result = await client.mutate<{ results: { resourceName: string }[] }>(
    `customers/${client.customerId}/assets:mutate`,
    {
      operations: [
        {
          create: {
            name: truncate(name, 255),
            type: "IMAGE",
            imageAsset: {
              data: encoded.data,
              mimeType: encoded.mimeType,
            },
          },
        },
      ],
    },
  );

  const resourceName = result.results?.[0]?.resourceName;
  if (!resourceName) {
    throw new Error(`Failed to create image asset: ${name}`);
  }
  return resourceName;
}

function truncate(text: string, max: number) {
  if (!text) return "";
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function toGoogleAdsDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const directMatch = /^(\d{4}-\d{2}-\d{2})/u.exec(value.trim());
  if (directMatch) return directMatch[1];

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

function buildCampaignDateWindow(
  startInput: string | undefined,
  endInput: string | undefined,
): {
  startDateTime?: string;
  endDateTime?: string;
  warnings: string[];
} {
  const warnings: string[] = [];
  const todayDate = formatDateOnly(new Date());
  const tomorrowDate = formatDateOnly(addDays(new Date(), 1));

  const rawStartDate = toGoogleAdsDate(startInput);
  const rawEndDate = toGoogleAdsDate(endInput);
  let startDate = rawStartDate;
  let endDate = rawEndDate;

  // Google Ads requires start_date_time to be in the future and at day start.
  if (startDate && startDate <= todayDate) {
    warnings.push(
      `Start date ${startDate} was in the past or today and was shifted to ${tomorrowDate} 00:00:00.`,
    );
    startDate = tomorrowDate;
  }

  if (startDate && endDate && endDate < startDate) {
    warnings.push(
      `End date ${endDate} was before start date ${startDate} and was adjusted to match the start date.`,
    );
    endDate = startDate;
  }

  return {
    startDateTime: startDate ? `${startDate} 00:00:00` : undefined,
    endDateTime: endDate ? `${endDate} 23:59:59` : undefined,
    warnings,
  };
}

function normalizeDistinctValues(
  values: string[] | undefined,
  maxItems: number,
  maxLength: number,
): string[] {
  if (!Array.isArray(values)) return [];
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const compact = value.replace(/\s+/g, " ").trim();
    if (!compact || compact.length > maxLength) continue;
    const key = compact.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(compact);
    if (normalized.length >= maxItems) break;
  }
  return normalized;
}

function normalizeYouTubePlacements(placements: string[] | undefined): string[] {
  const allowed = new Set(["skippable", "non_skippable", "bumper"]);
  return normalizeDistinctValues(placements, 10, 40)
    .map((placement) => placement.toLowerCase())
    .filter((placement) => allowed.has(placement));
}

function resolveYouTubeChannelControls(
  placements: string[] | undefined,
  hasVideoCreative: boolean,
) {
  const normalizedPlacements = normalizeYouTubePlacements(placements);
  if (!normalizedPlacements.length) {
    return {
      normalizedPlacements,
      selectedChannels: {
        gmail: false,
        discover: false,
        display: false,
        youtubeInFeed: true,
        youtubeInStream: hasVideoCreative,
        youtubeShorts: hasVideoCreative,
      },
    };
  }

  const placementSet = new Set(normalizedPlacements);
  const youtubeInStream = hasVideoCreative &&
    (placementSet.has("skippable") || placementSet.has("non_skippable"));
  const youtubeShorts = hasVideoCreative && placementSet.has("bumper");
  const youtubeInFeed = !youtubeInStream && !youtubeShorts;

  return {
    normalizedPlacements,
    selectedChannels: {
      gmail: false,
      discover: false,
      display: false,
      youtubeInFeed,
      youtubeInStream,
      youtubeShorts,
    },
  };
}

function escapeGaqlString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function buildLocationSearchTerms(location: string): string[] {
  const cleaned = location.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const fragments = cleaned
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const terms = [
    cleaned,
    fragments[0],
    fragments[fragments.length - 1],
  ].filter((value): value is string => Boolean(value && value.length > 0));
  return Array.from(new Set(terms));
}

async function resolveGeoTargetConstant(
  client: GoogleAdsApiClient,
  location: string,
): Promise<string | null> {
  for (const term of buildLocationSearchTerms(location)) {
    const escaped = escapeGaqlString(term);
    const query = `
      SELECT
        geo_target_constant.resource_name
      FROM geo_target_constant
      WHERE geo_target_constant.status = ENABLED
        AND geo_target_constant.name = '${escaped}'
      LIMIT 1
    `;
    try {
      const searchResult = await client.search<{
        results?: Array<{
          geoTargetConstant?: {
            resourceName?: string;
          };
        }>;
      }>(`customers/${client.customerId}/googleAds:search`, {
        query,
      });
      const resourceName = searchResult.results?.[0]?.geoTargetConstant
        ?.resourceName;
      if (resourceName) {
        return resourceName;
      }
    } catch {
      // Ignore query misses and continue to next candidate term.
    }
  }
  return null;
}

async function applyYouTubeLocationTargeting(
  client: GoogleAdsApiClient,
  campaignResourceName: string,
  locations: string[] | undefined,
): Promise<{ applied: number; unresolved: string[] }> {
  const resolvedTargets: string[] = [];
  const unresolved: string[] = [];
  for (const location of normalizeDistinctValues(locations, 10, 100)) {
    const target = await resolveGeoTargetConstant(client, location);
    if (target) {
      resolvedTargets.push(target);
    } else {
      unresolved.push(location);
    }
  }

  if (!resolvedTargets.length) {
    return { applied: 0, unresolved };
  }

  await client.mutate(`customers/${client.customerId}/campaignCriteria:mutate`, {
    operations: resolvedTargets.map((geoTargetConstant) => ({
      create: {
        campaign: campaignResourceName,
        location: {
          geoTargetConstant,
        },
      },
    })),
  });

  return {
    applied: resolvedTargets.length,
    unresolved,
  };
}

async function applyYouTubeKeywordThemes(
  client: GoogleAdsApiClient,
  adGroupResourceName: string,
  keywords: string[] | undefined,
): Promise<{ applied: number }> {
  const normalizedKeywords = normalizeDistinctValues(keywords, 20, 80);
  if (!normalizedKeywords.length) {
    return { applied: 0 };
  }

  await client.mutate(`customers/${client.customerId}/adGroupCriteria:mutate`, {
    operations: normalizedKeywords.map((text) => ({
      create: {
        adGroup: adGroupResourceName,
        status: "ENABLED",
        keyword: {
          text,
          matchType: "BROAD",
        },
      },
    })),
  });

  return { applied: normalizedKeywords.length };
}

function isDuplicateCampaignNameError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.message.includes("DUPLICATE_CAMPAIGN_NAME");
}

function buildUniqueCampaignName(baseName: string): string {
  const normalizedBase = baseName.trim() || "Campaign";
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  const random = Math.random().toString(36).slice(2, 6).toUpperCase();
  const suffix = `-${stamp}-${random}`;
  return truncate(normalizedBase, Math.max(1, 255 - suffix.length)) + suffix;
}

function normalizeUrl(url: string | undefined): string {
  if (!url) return "https://example.com";
  try {
    const parsed = new URL(url);
    if (!parsed.protocol.startsWith("http")) {
      throw new Error("Invalid protocol");
    }
    return parsed.toString();
  } catch {
    return `https://${url.replace(/^https?:\/\//, "")}`;
  }
}

function extractYouTubeVideoId(value: string | undefined): string | null {
  if (!value || value.trim().length === 0) return null;
  const trimmed = value.trim();

  if (/^[A-Za-z0-9_-]{11}$/u.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname === "youtu.be" || parsed.hostname.endsWith(".youtu.be")
    ) {
      const id = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
      return /^[A-Za-z0-9_-]{11}$/u.test(id) ? id : null;
    }

    if (
      parsed.hostname === "youtube.com" || parsed.hostname.endsWith(".youtube.com")
    ) {
      const vParam = parsed.searchParams.get("v");
      if (vParam && /^[A-Za-z0-9_-]{11}$/u.test(vParam)) {
        return vParam;
      }

      const pathSegments = parsed.pathname.split("/").filter(Boolean);
      const embedIndex = pathSegments.findIndex((segment) =>
        segment === "embed" || segment === "shorts" || segment === "live"
      );
      if (embedIndex >= 0 && pathSegments[embedIndex + 1]) {
        const candidate = pathSegments[embedIndex + 1];
        return /^[A-Za-z0-9_-]{11}$/u.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function firstNonEmpty(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  try {
    logStep("YouTube Ads integration started");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { isServiceRoleToken, isMarkedInternal } = analyzeInternalInvocation({
      headers: req.headers,
      token,
    });

    if (isServiceRoleToken) {
      logStep("Service role invocation authenticated", {
        markedInternal: isMarkedInternal,
      });
    }

    let requesterUserId: string | null = null;
    if (!isServiceRoleToken) {
      const { data: userData, error: userError } = await supabaseClient.auth
        .getUser(token);
      if (userError) {
        throw new Error(`Authentication error: ${userError.message}`);
      }

      const user = userData.user;
      if (!user) throw new Error("User not authenticated");
      requesterUserId = user.id;
      logStep("User authenticated", { userId: user.id });
    }

    const {
      action,
      adId,
      campaignData,
      campaignId,
      platformConnectionId,
      credentialMode: requestCredentialMode,
    }:
      YouTubeAdsRequest =
      await req.json();
    const requestedConnectionId = platformConnectionId?.trim() || null;
    const credentialMode = resolveCredentialMode(requestCredentialMode);
    logStep("Request parsed", { action, adId, credentialMode });

    if (isServiceRoleToken && adId) {
      const { data: adOwner } = await supabaseClient
        .from("ads")
        .select("user_id")
        .eq("id", adId)
        .maybeSingle();
      requesterUserId = adOwner?.user_id ?? null;
    }

    const { data: youtubeConfig, error: youtubeConfigError } = await supabaseClient
      .from("platform_configurations")
      .select(
        "enabled, developer_token, client_id, client_secret, access_token, refresh_token, api_key, api_secret",
      )
      .eq("platform", "youtube_ads")
      .maybeSingle();
    if (youtubeConfigError) {
      throw new Error(
        `Failed to load YouTube Ads configuration: ${youtubeConfigError.message}`,
      );
    }

    const { data: googleConfig, error: googleConfigError } = await supabaseClient
      .from("platform_configurations")
      .select(
        "enabled, developer_token, client_id, client_secret, access_token, refresh_token, api_key, api_secret",
      )
      .eq("platform", "google_ads")
      .maybeSingle();
    if (googleConfigError) {
      throw new Error(
        `Failed to load Google Ads fallback configuration: ${googleConfigError.message}`,
      );
    }

    const youtubeEnabled = youtubeConfig?.enabled === true;
    const googleEnabled = googleConfig?.enabled === true;
    if (!youtubeEnabled && !googleEnabled) {
      throw new Error(
        "YouTube/Google Ads platform configuration is disabled or not configured",
      );
    }

    const resolvedDeveloperToken = firstNonEmpty(
      youtubeEnabled
        ? (youtubeConfig?.developer_token as string | null | undefined)
        : null,
      googleEnabled
        ? (googleConfig?.developer_token as string | null | undefined)
        : null,
      Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN"),
    );
    const envClientId = firstNonEmpty(
      Deno.env.get("SOCIAL_YOUTUBE_CLIENT_ID"),
      Deno.env.get("SOCIAL_GOOGLE_CLIENT_ID"),
    );
    const envClientSecret = firstNonEmpty(
      Deno.env.get("SOCIAL_YOUTUBE_CLIENT_SECRET"),
      Deno.env.get("SOCIAL_GOOGLE_CLIENT_SECRET"),
    );
    const platformClientId = firstNonEmpty(
      youtubeEnabled
        ? (youtubeConfig?.client_id as string | null | undefined)
        : null,
      googleEnabled
        ? (googleConfig?.client_id as string | null | undefined)
        : null,
    );
    const platformClientSecret = firstNonEmpty(
      youtubeEnabled
        ? (youtubeConfig?.client_secret as string | null | undefined)
        : null,
      googleEnabled
        ? (googleConfig?.client_secret as string | null | undefined)
        : null,
    );
    const resolvedClientId = credentialMode === "connected_account"
      ? (envClientId || platformClientId)
      : (platformClientId || envClientId);
    const resolvedClientSecret = credentialMode === "connected_account"
      ? (envClientSecret || platformClientSecret)
      : (platformClientSecret || envClientSecret);

    let refreshToken = credentialMode === "platform_wallet"
      ? firstNonEmpty(
        youtubeEnabled
          ? (youtubeConfig?.refresh_token as string | null | undefined)
          : null,
        googleEnabled
          ? (googleConfig?.refresh_token as string | null | undefined)
          : null,
        youtubeEnabled
          ? (youtubeConfig?.access_token as string | null | undefined)
          : null,
        googleEnabled
          ? (googleConfig?.access_token as string | null | undefined)
          : null,
      )
      : "";
    let accessToken = credentialMode === "platform_wallet"
      ? firstNonEmpty(
        youtubeEnabled
          ? (youtubeConfig?.access_token as string | null | undefined)
          : null,
        googleEnabled
          ? (googleConfig?.access_token as string | null | undefined)
          : null,
      )
      : "";
    let accessTokenExpiresAt: string | null = null;
    let customerId = credentialMode === "platform_wallet"
      ? normalizeGoogleCustomerId(
        firstNonEmpty(
          youtubeEnabled
            ? (youtubeConfig?.api_key as string | null | undefined)
            : null,
          googleEnabled
            ? (googleConfig?.api_key as string | null | undefined)
            : null,
          Deno.env.get("GOOGLE_ADS_CUSTOMER_ID"),
        ),
      )
      : "";
    const resolvedLoginCustomerId = normalizeGoogleCustomerId(
      firstNonEmpty(
        youtubeEnabled
          ? (youtubeConfig?.api_secret as string | null | undefined)
          : null,
        googleEnabled
          ? (googleConfig?.api_secret as string | null | undefined)
          : null,
        Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID"),
      ),
    ) || undefined;

    if (credentialMode === "connected_account" && !requesterUserId) {
      throw new Error(
        "Unable to resolve ad owner for connected-account credential mode.",
      );
    }

    if (credentialMode === "connected_account" && requesterUserId) {
      let userConnectionPlatform: "youtube_ads" | "google_ads" = "youtube_ads";
      let { data: userConnection, error: userConnectionError } = await supabaseClient
        .from("user_platform_connections")
        .select("access_token, refresh_token, token_expires_at, status, account_id")
        .eq("user_id", requesterUserId)
        .eq("platform", "youtube_ads")
        .eq("status", "connected")
        .eq("is_default", true)
        .maybeSingle();

      if (platformConnectionId) {
        const selected = await supabaseClient
          .from("user_platform_connections")
          .select("access_token, refresh_token, token_expires_at, status, account_id")
          .eq("id", platformConnectionId)
          .eq("user_id", requesterUserId)
          .eq("platform", "youtube_ads")
          .eq("status", "connected")
          .maybeSingle();
        if (selected.error) {
          throw new Error(
            `Failed to resolve selected YouTube Ads connection: ${selected.error.message}`,
          );
        }
        if (!selected.data) {
          throw new Error("Selected YouTube Ads connection not found");
        }
        userConnection = selected.data ?? null;
        userConnectionError = null;
      }

      if (!platformConnectionId && !userConnectionError && !userConnection) {
        const youtubeFallback = await supabaseClient
          .from("user_platform_connections")
          .select("access_token, refresh_token, token_expires_at, status, account_id")
          .eq("user_id", requesterUserId)
          .eq("platform", "youtube_ads")
          .eq("status", "connected")
          .order("last_validated_at", { ascending: false, nullsFirst: false })
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        userConnection = youtubeFallback.data ?? null;
        userConnectionError = youtubeFallback.error ?? null;
      }

      if (!platformConnectionId && !userConnectionError && !userConnection) {
        const googleFallback = await supabaseClient
          .from("user_platform_connections")
          .select("access_token, refresh_token, token_expires_at, status, account_id")
          .eq("user_id", requesterUserId)
          .eq("platform", "google_ads")
          .eq("status", "connected")
          .eq("is_default", true)
          .maybeSingle();
        if (!googleFallback.error && googleFallback.data) {
          userConnectionPlatform = "google_ads";
          userConnection = googleFallback.data;
          userConnectionError = null;
        }
      }

      if (!platformConnectionId && !userConnectionError && !userConnection) {
        const googleFallback = await supabaseClient
          .from("user_platform_connections")
          .select("access_token, refresh_token, token_expires_at, status, account_id")
          .eq("user_id", requesterUserId)
          .eq("platform", "google_ads")
          .eq("status", "connected")
          .order("last_validated_at", { ascending: false, nullsFirst: false })
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!googleFallback.error && googleFallback.data) {
          userConnectionPlatform = "google_ads";
          userConnection = googleFallback.data;
          userConnectionError = null;
        }
      }

      if (userConnectionError) {
        throw new Error(
          `Failed to resolve YouTube Ads connection: ${userConnectionError.message}`,
        );
      }
      if (!userConnection) {
        throw new Error(
          "A connected default account is required for youtube_ads before publishing.",
        );
      }

      if (requestedConnectionId) {
        const missingFields: string[] = [];
        if (!userConnection?.access_token && !userConnection?.refresh_token) {
          missingFields.push("access_token/refresh_token");
        }
        const normalizedAccountId = userConnection?.account_id
          ? normalizeGoogleCustomerId(String(userConnection.account_id))
          : "";
        if (!normalizedAccountId) {
          missingFields.push("account_id (10-digit Google Ads customer ID)");
        }
        if (missingFields.length > 0) {
          throw new Error(
            `Selected YouTube Ads connection is missing required fields: ${missingFields.join(", ")}`,
          );
        }
      }

      if (userConnection?.status === "connected") {
        refreshToken = (typeof userConnection.refresh_token === "string"
          ? userConnection.refresh_token
          : "") || refreshToken;
        accessToken = (typeof userConnection.access_token === "string"
          ? userConnection.access_token
          : "") || accessToken;
        accessTokenExpiresAt = typeof userConnection.token_expires_at === "string"
          ? userConnection.token_expires_at
          : accessTokenExpiresAt;

        if (
          userConnection.account_id &&
          normalizeGoogleCustomerId(String(userConnection.account_id)).length > 0
        ) {
          customerId = normalizeGoogleCustomerId(String(userConnection.account_id));
        }
      }

      logStep("Resolved YouTube connection", {
        sourcePlatform: userConnectionPlatform,
      });
    }

    const credentials: GoogleAdsCredentials = {
      developerToken: resolvedDeveloperToken,
      clientId: resolvedClientId || undefined,
      clientSecret: resolvedClientSecret || undefined,
      fallbackClientId: credentialMode === "connected_account"
        ? (platformClientId || undefined)
        : (envClientId || undefined),
      fallbackClientSecret: credentialMode === "connected_account"
        ? (platformClientSecret || undefined)
        : (envClientSecret || undefined),
      refreshToken: refreshToken.trim() || undefined,
      accessToken: accessToken.trim() || undefined,
      accessTokenExpiresAt,
      customerId,
      loginCustomerId: resolvedLoginCustomerId,
    };

    const missingFields = Object.entries({
      "Developer token": credentials.developerToken,
      "Customer ID": credentials.customerId,
    })
      .filter(([, value]) => !value)
      .map(([label]) => label);
    if (!credentials.refreshToken && !credentials.accessToken) {
      missingFields.push("OAuth access token or refresh token");
    }
    if (
      !credentials.accessToken &&
      credentials.refreshToken &&
      (!credentials.clientId || !credentials.clientSecret)
    ) {
      missingFields.push("OAuth client ID/client secret for token refresh");
    }
    if (missingFields.length > 0) {
      throw new Error(
        `YouTube Ads credentials incomplete: missing ${missingFields.join(", ")}`,
      );
    }

    logStep("YouTube Ads credentials loaded", {
      hasRefreshToken: Boolean(credentials.refreshToken),
      hasAccessToken: Boolean(credentials.accessToken),
      hasLoginCustomerId: Boolean(credentials.loginCustomerId),
    });

    let result;
    let publicationStatus;

    switch (action) {
      case "create_campaign":
        if (!campaignData) {
          throw new Error("Campaign data required for creation");
        }

        logStep("Creating YouTube (Demand Gen) campaign", {
          campaignName: campaignData.name,
        });
        result = await createYouTubeCampaign(credentials, campaignData);
        publicationStatus = result.success ? "published" : "failed";

        await supabaseClient.from("ad_platform_publications").upsert(
          {
            ad_id: adId,
            platform: "youtube_ads",
            status: publicationStatus,
            platform_campaign_id: result.campaignId,
            platform_ad_id: result.adId,
            published_at: result.success ? new Date().toISOString() : null,
            error_message: result.error || null,
            metadata: {
              budget: campaignData.budget,
              targetAudience: campaignData.targetAudience,
              keywords: campaignData.keywords,
              locations: campaignData.locations,
              placements: campaignData.placements,
              startDate: campaignData.startDate,
              endDate: campaignData.endDate,
              objective: campaignData.objective,
              selected_connection_id: requestedConnectionId,
              video_url: campaignData.videoUrl,
              ad_format: (result.data as { adFormat?: string } | undefined)
                ?.adFormat ?? "demand_gen_video_responsive",
            },
          },
          { onConflict: "ad_id,platform" },
        );

        break;

      case "update_campaign":
        if (!campaignId || !campaignData) {
          throw new Error("Campaign ID and data required for update");
        }

        logStep("Updating YouTube campaign", { campaignId });
        result = await updateYouTubeCampaign(credentials, campaignId, campaignData);

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: result.success ? "published" : "failed",
            error_message: result.error || null,
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", "youtube_ads");

        break;

      case "pause_campaign":
        if (!campaignId) throw new Error("Campaign ID required for pausing");

        logStep("Pausing YouTube campaign", { campaignId });
        result = await pauseYouTubeCampaign(credentials, campaignId);

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: "paused",
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", "youtube_ads");

        break;

      case "resume_campaign":
        if (!campaignId) throw new Error("Campaign ID required for resuming");

        logStep("Resuming YouTube campaign", { campaignId });
        result = await resumeYouTubeCampaign(credentials, campaignId);

        await supabaseClient
          .from("ad_platform_publications")
          .update({
            status: "published",
            updated_at: new Date().toISOString(),
          })
          .eq("ad_id", adId)
          .eq("platform", "youtube_ads");

        break;

      case "get_performance":
        if (!campaignId) {
          throw new Error("Campaign ID required for performance data");
        }

        logStep("Getting YouTube performance", { campaignId });
        result = await getYouTubePerformance(credentials, campaignId);

        if (result.success) {
          await supabaseClient
            .from("ad_platform_publications")
            .update({
              metadata: {
                performance: result.data,
                lastUpdated: new Date().toISOString(),
              },
            })
            .eq("ad_id", adId)
            .eq("platform", "youtube_ads");
        }

        break;

      case "get_demographics":
        if (!campaignId) {
          throw new Error("Campaign ID required for audience data");
        }
        logStep("Getting YouTube audience data", { campaignId });
        result = await getYouTubeDemographics(credentials, campaignId);
        break;

      default:
        throw new Error(`Unsupported action: ${action}`);
    }

    logStep("YouTube operation completed", { action, success: result.success });

    return new Response(
      JSON.stringify({
        success: result.success,
        data: result.data,
        error: result.error,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: result.success ? 200 : 400,
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR in YouTube integration", { message: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      },
    );
  }
});

async function createYouTubeCampaign(
  credentials: GoogleAdsCredentials,
  campaignData: YouTubeCampaignData,
) {
  try {
    const resolvedCredentials = await resolveWritableCampaignCustomer(
      credentials,
    );
    if (
      sanitizeCustomerId(resolvedCredentials.customerId) !==
        sanitizeCustomerId(credentials.customerId)
    ) {
      logStep("Resolved manager account to writable child customer", {
        selectedCustomerId: sanitizeCustomerId(credentials.customerId),
        effectiveCustomerId: sanitizeCustomerId(resolvedCredentials.customerId),
        loginCustomerId: resolvedCredentials.loginCustomerId ?? null,
      });
    }

    const client = new GoogleAdsApiClient(resolvedCredentials);

    const videoId = extractYouTubeVideoId(campaignData.videoUrl) ??
      extractYouTubeVideoId(campaignData.ctaUrl);
    const hasVideoCreative = Boolean(videoId);
    const campaignDateWindow = buildCampaignDateWindow(
      campaignData.startDate,
      campaignData.endDate,
    );
    const campaignStartDateTime = campaignDateWindow.startDateTime;
    const campaignEndDateTime = campaignDateWindow.endDateTime;
    const channelControls = resolveYouTubeChannelControls(
      campaignData.placements,
      hasVideoCreative,
    );
    const targetingWarnings: string[] = [...campaignDateWindow.warnings];
    if (channelControls.normalizedPlacements.length > 0 && !hasVideoCreative) {
      targetingWarnings.push(
        "YouTube video placements were selected without a valid video creative; campaign was limited to in-feed delivery.",
      );
    }
    if (!campaignData.imageUrl) {
      throw new Error(
        "YouTube Ads requires an image URL for logo asset generation.",
      );
    }

    const budgetName = truncate(
      `${campaignData.name} Budget ${
        new Date().toISOString().replace(/[-:.TZ]/g, "")
      }`,
      255,
    );
    const budgetResult = await client.mutate<
      { results: { resourceName: string }[] }
    >(
      `customers/${client.customerId}/campaignBudgets:mutate`,
      {
        operations: [
          {
            create: {
              name: budgetName,
              amountMicros: Math.round(campaignData.budget * 1_000_000),
              deliveryMethod: "STANDARD",
              explicitlyShared: false,
            },
          },
        ],
      },
    );
    const budgetResourceName = budgetResult.results?.[0]?.resourceName;
    if (!budgetResourceName) {
      throw new Error("Failed to create campaign budget");
    }

    const campaignBaseName = truncate(campaignData.name, 255);
    let campaignName = campaignBaseName;
    let campaignResult: { results: { resourceName: string }[] };
    try {
      campaignResult = await client.mutate<
        { results: { resourceName: string }[] }
      >(
        `customers/${client.customerId}/campaigns:mutate`,
        {
          operations: [
            {
              create: {
                name: campaignName,
                advertisingChannelType: "DEMAND_GEN",
                status: "ENABLED",
                containsEuPoliticalAdvertising:
                  "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
                campaignBudget: budgetResourceName,
                biddingStrategyType: "TARGET_CPA",
                targetCpa: {
                  targetCpaMicros: 1_000_000,
                },
                ...(campaignStartDateTime
                  ? { startDateTime: campaignStartDateTime }
                  : {}),
                ...(campaignEndDateTime ? { endDateTime: campaignEndDateTime } : {}),
              },
            },
          ],
        },
      );
    } catch (campaignError) {
      if (!isDuplicateCampaignNameError(campaignError)) {
        throw campaignError;
      }

      const uniqueCampaignName = buildUniqueCampaignName(campaignBaseName);
      logStep("Duplicate campaign name detected; retrying create", {
        originalName: campaignBaseName,
        retryName: uniqueCampaignName,
      });
      campaignName = uniqueCampaignName;

      campaignResult = await client.mutate<
        { results: { resourceName: string }[] }
      >(
        `customers/${client.customerId}/campaigns:mutate`,
        {
          operations: [
            {
              create: {
                name: campaignName,
                advertisingChannelType: "DEMAND_GEN",
                status: "ENABLED",
                containsEuPoliticalAdvertising:
                  "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
                campaignBudget: budgetResourceName,
                biddingStrategyType: "TARGET_CPA",
                targetCpa: {
                  targetCpaMicros: 1_000_000,
                },
                ...(campaignStartDateTime
                  ? { startDateTime: campaignStartDateTime }
                  : {}),
                ...(campaignEndDateTime ? { endDateTime: campaignEndDateTime } : {}),
              },
            },
          ],
        },
      );
    }
    const campaignResourceName = campaignResult.results?.[0]?.resourceName;
    if (!campaignResourceName) {
      throw new Error("Failed to create Demand Gen campaign");
    }

    if (campaignData.locations?.length) {
      try {
        const locationTargeting = await applyYouTubeLocationTargeting(
          client,
          campaignResourceName,
          campaignData.locations,
        );
        if (locationTargeting.unresolved.length > 0) {
          targetingWarnings.push(
            `Unresolved YouTube locations: ${
              locationTargeting.unresolved.join(", ")
            }`,
          );
        }
      } catch (locationError) {
        const message = locationError instanceof Error
          ? locationError.message
          : String(locationError);
        targetingWarnings.push(
          `Failed to apply location targeting: ${message}`,
        );
        logStep("YouTube location targeting warning", { message });
      }
    }

    const adGroupResult = await client.mutate<
      { results: { resourceName: string }[] }
    >(
      `customers/${client.customerId}/adGroups:mutate`,
      {
        operations: [
          {
            create: {
              name: truncate(`${campaignName} Ad Group`, 255),
              campaign: campaignResourceName,
              status: "ENABLED",
              demandGenAdGroupSettings: {
                channelControls: {
                  selectedChannels: channelControls.selectedChannels,
                },
              },
            },
          },
        ],
      },
    );
    const adGroupResourceName = adGroupResult.results?.[0]?.resourceName;
    if (!adGroupResourceName) {
      throw new Error("Failed to create Demand Gen ad group");
    }

    if (campaignData.keywords?.length) {
      try {
        await applyYouTubeKeywordThemes(
          client,
          adGroupResourceName,
          campaignData.keywords,
        );
      } catch (keywordError) {
        const message = keywordError instanceof Error
          ? keywordError.message
          : String(keywordError);
        targetingWarnings.push(
          `Failed to apply keyword themes: ${message}`,
        );
        logStep("YouTube keyword targeting warning", { message });
      }
    }

    let videoAssetResourceName: string | null = null;
    if (hasVideoCreative) {
      const videoAssetResult = await client.mutate<
        { results: { resourceName: string }[] }
      >(
        `customers/${client.customerId}/assets:mutate`,
        {
          operations: [
            {
              create: {
                name: truncate(`${campaignName} Video ${videoId}`, 255),
                youtubeVideoAsset: {
                  youtubeVideoId: videoId!,
                },
              },
            },
          ],
        },
      );
      videoAssetResourceName = videoAssetResult.results?.[0]?.resourceName ??
        null;
      if (!videoAssetResourceName) {
        throw new Error("Failed to create YouTube video asset");
      }
    }

    const imageVariants = await prepareDemandGenImageVariants(campaignData.imageUrl);
    const logoAssetResourceName = await uploadImageAsset(
      client,
      `${campaignName} Logo`,
      imageVariants.logo,
    );

    let marketingImageAssetResourceName: string | null = null;
    let squareMarketingImageAssetResourceName: string | null = null;
    if (!hasVideoCreative) {
      marketingImageAssetResourceName = await uploadImageAsset(
        client,
        `${campaignName} Marketing Image`,
        imageVariants.marketingLandscape,
      );
      squareMarketingImageAssetResourceName = await uploadImageAsset(
        client,
        `${campaignName} Square Marketing Image`,
        imageVariants.squareMarketing,
      );
      if (!marketingImageAssetResourceName) {
        throw new Error("Failed to create Demand Gen marketing image asset");
      }
      if (!squareMarketingImageAssetResourceName) {
        throw new Error("Failed to create Demand Gen square marketing image asset");
      }
    }

    const adResult = await client.mutate<
      { results: { resourceName: string }[] }
    >(
      `customers/${client.customerId}/adGroupAds:mutate`,
      {
        operations: [
          {
            create: {
              adGroup: adGroupResourceName,
              status: "ENABLED",
              ad: {
                finalUrls: [normalizeUrl(campaignData.ctaUrl)],
                ...(hasVideoCreative
                  ? {
                    demandGenVideoResponsiveAd: {
                      businessName: truncate(campaignName, 25) || "Adverteese",
                      headlines: [
                        {
                          text: truncate(campaignName, 40),
                        },
                      ],
                      longHeadlines: [
                        {
                          text: truncate(campaignName, 90),
                        },
                      ],
                      descriptions: [
                        {
                          text: truncate(
                            campaignData.description || campaignName,
                            90,
                          ),
                        },
                      ],
                      videos: [
                        {
                          asset: videoAssetResourceName!,
                        },
                      ],
                      logoImages: [
                        {
                          asset: logoAssetResourceName,
                        },
                      ],
                    },
                  }
                  : {
                    demandGenMultiAssetAd: {
                      businessName: truncate(campaignName, 25) || "Adverteese",
                      headlines: [
                        {
                          text: truncate(campaignName, 40),
                        },
                      ],
                      descriptions: [
                        {
                          text: truncate(
                            campaignData.description || campaignName,
                            90,
                          ),
                        },
                      ],
                      marketingImages: [
                        {
                          asset: marketingImageAssetResourceName!,
                        },
                      ],
                      squareMarketingImages: [
                        {
                          asset: squareMarketingImageAssetResourceName!,
                        },
                      ],
                      logoImages: [
                        {
                          asset: logoAssetResourceName,
                        },
                      ],
                    },
                  }),
              },
            },
          },
        ],
      },
    );
    const adResourceName = adResult.results?.[0]?.resourceName;
    if (!adResourceName) {
      throw new Error("Failed to create Demand Gen video responsive ad");
    }

    return {
      success: true,
      campaignId: campaignResourceName,
      adId: adResourceName,
      data: {
        campaignId: campaignResourceName,
        adGroupId: adGroupResourceName,
        adId: adResourceName,
        budgetId: budgetResourceName,
        videoAssetId: videoAssetResourceName,
        marketingImageAssetId: marketingImageAssetResourceName,
        squareMarketingImageAssetId: squareMarketingImageAssetResourceName,
        logoAssetId: logoAssetResourceName,
        adFormat: hasVideoCreative
          ? "demand_gen_video_responsive"
          : "demand_gen_multi_asset",
        requestedPlacements: channelControls.normalizedPlacements,
        appliedChannels: channelControls.selectedChannels,
        targetingWarnings: targetingWarnings.length > 0
          ? targetingWarnings
          : undefined,
      },
    };
  } catch (error) {
    logStep("YouTube campaign creation error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to create YouTube campaign",
    };
  }
}

async function updateYouTubeCampaign(
  credentials: GoogleAdsCredentials,
  campaignId: string,
  campaignData: YouTubeCampaignData,
) {
  const client = new GoogleAdsApiClient(credentials);
  try {
    const campaignResourceName = toCampaignResourceName(
      client.customerId,
      campaignId,
    );
    await client.mutate(`customers/${client.customerId}/campaigns:mutate`, {
      operations: [
        {
          update: {
            resourceName: campaignResourceName,
            name: truncate(campaignData.name, 255),
            status: "ENABLED",
          },
          updateMask: "name,status",
        },
      ],
    });

    return {
      success: true,
      data: { campaignId: campaignResourceName, updated: true },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to update campaign",
    };
  }
}

async function pauseYouTubeCampaign(
  credentials: GoogleAdsCredentials,
  campaignId: string,
) {
  const client = new GoogleAdsApiClient(credentials);
  try {
    const campaignResourceName = toCampaignResourceName(
      client.customerId,
      campaignId,
    );
    await client.mutate(`customers/${client.customerId}/campaigns:mutate`, {
      operations: [
        {
          update: {
            resourceName: campaignResourceName,
            status: "PAUSED",
          },
          updateMask: "status",
        },
      ],
    });

    return {
      success: true,
      data: { campaignId: campaignResourceName, status: "paused" },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to pause campaign",
    };
  }
}

async function resumeYouTubeCampaign(
  credentials: GoogleAdsCredentials,
  campaignId: string,
) {
  const client = new GoogleAdsApiClient(credentials);
  try {
    const campaignResourceName = toCampaignResourceName(
      client.customerId,
      campaignId,
    );
    await client.mutate(`customers/${client.customerId}/campaigns:mutate`, {
      operations: [
        {
          update: {
            resourceName: campaignResourceName,
            status: "ENABLED",
          },
          updateMask: "status",
        },
      ],
    });

    return {
      success: true,
      data: { campaignId: campaignResourceName, status: "enabled" },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to resume campaign",
    };
  }
}

// Measured audience (age band and gender) for a campaign over the last 30
// days. Read-only; a failure here never affects the main performance sync.
async function getYouTubeDemographics(
  credentials: GoogleAdsCredentials,
  campaignId: string,
) {
  const client = new GoogleAdsApiClient(credentials);
  try {
    const campaignResourceName = toCampaignResourceName(
      client.customerId,
      campaignId,
    );
    const end = new Date();
    const start = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const iso = (date: Date) => date.toISOString().split("T")[0];
    const rows: DemographicRow[] = [];
    for (const dimension of ["age", "gender"] as const) {
      const searchResult = await client.search<{ results?: unknown }>(
        `customers/${client.customerId}/googleAds:search`,
        {
          query: buildGoogleAudienceQuery(
            dimension,
            campaignResourceName,
            iso(start),
            iso(end),
          ),
        },
      );
      rows.push(...parseGoogleAudienceResults(dimension, searchResult.results));
    }
    return { success: true, data: { rows } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to get audience data",
    };
  }
}

async function getYouTubePerformance(
  credentials: GoogleAdsCredentials,
  campaignId: string,
) {
  const client = new GoogleAdsApiClient(credentials);
  try {
    const campaignResourceName = toCampaignResourceName(
      client.customerId,
      campaignId,
    );
    const today = new Date();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const query = `
      SELECT
        metrics.impressions,
        metrics.clicks,
        metrics.cost_micros,
        metrics.video_views,
        metrics.video_view_rate,
        metrics.average_cpm,
        metrics.conversions,
        metrics.ctr
      FROM campaign
      WHERE campaign.resource_name = '${campaignResourceName}'
        AND segments.date DURING LAST_7_DAYS
    `;

    const searchResult = await client.search<{
      results?: Array<{
        metrics?: {
          impressions?: string | number;
          clicks?: string | number;
          costMicros?: string | number;
          cost_micros?: string | number;
          videoViews?: string | number;
          video_views?: string | number;
          videoViewRate?: string | number;
          video_view_rate?: string | number;
          averageCpm?: string | number;
          average_cpm?: string | number;
          conversions?: string | number;
          ctr?: string | number;
        };
      }>;
    }>(`customers/${client.customerId}/googleAds:search`, {
      query,
    });

    const metrics = searchResult.results?.[0]?.metrics;
    if (!metrics) {
      return {
        success: true,
        data: {
          impressions: 0,
          clicks: 0,
          spend: 0,
          cpc: "0.00",
          video_views: 0,
          view_rate: "0.000",
          average_cpm: "0.00",
          conversions: 0,
          ctr: "0.00",
          date_start: weekAgo.toISOString().split("T")[0],
          date_stop: today.toISOString().split("T")[0],
        },
      };
    }

    const impressions = Number(metrics.impressions ?? 0);
    const clicks = Number(metrics.clicks ?? 0);
    const costMicros = Number(metrics.costMicros ?? metrics.cost_micros ?? 0);
    const spend = Number((costMicros / 1_000_000).toFixed(2));
    const videoViews = Number(metrics.videoViews ?? metrics.video_views ?? 0);
    const videoViewRate = Number(
      metrics.videoViewRate ?? metrics.video_view_rate ?? 0,
    );
    const averageCpm = Number(metrics.averageCpm ?? metrics.average_cpm ?? 0);
    const conversions = Number(metrics.conversions ?? 0);
    const ctr = Number(metrics.ctr ?? 0);
    const cpc = clicks > 0 ? spend / clicks : 0;

    return {
      success: true,
      data: {
        impressions,
        clicks,
        spend,
        cpc: cpc.toFixed(2),
        video_views: videoViews,
        view_rate: videoViewRate.toFixed(3),
        average_cpm: (averageCpm / 1_000_000).toFixed(2),
        conversions,
        ctr: (ctr * 100).toFixed(2),
        date_start: weekAgo.toISOString().split("T")[0],
        date_stop: today.toISOString().split("T")[0],
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Failed to get performance data",
    };
  }
}
