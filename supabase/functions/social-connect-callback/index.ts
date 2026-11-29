import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  buildOAuthRedirectUri,
  decodeStateToken,
  getPlatformOAuthConfig,
  platformFriendlyName,
} from "../_shared/social-connections.ts";
import type { SocialConnectionTarget } from "../_shared/social-connections.ts";
import logger from "../_shared/logger.ts";
import {
  evaluateBillingReadiness,
  persistBillingReadiness,
  type PlatformConnectionRecord,
} from "../_shared/platform-billing.ts";

const redirectWithStatus = (
  req: Request,
  status: "success" | "error",
  platform?: string,
  reason?: string,
  target: SocialConnectionTarget = "user_connection",
) => {
  const appUrl = (Deno.env.get("APP_URL") ?? "").trim();
  let redirectBase = `${new URL(req.url).origin}`;

  if (appUrl) {
    try {
      redirectBase = new URL(appUrl).toString();
    } catch {
      // Keep callback resilient even when APP_URL secret is malformed.
      redirectBase = `${new URL(req.url).origin}`;
    }
  }

  const redirectPath = target === "platform_config"
    ? "/admin/platform-settings"
    : "/settings/social-connections";
  const statusParam = target === "platform_config"
    ? "managedConnect"
    : "socialConnect";
  const redirectUrl = new URL(redirectPath, redirectBase);
  redirectUrl.searchParams.set(statusParam, status);
  if (platform) redirectUrl.searchParams.set("platform", platform);
  if (reason) redirectUrl.searchParams.set("reason", reason);
  return Response.redirect(redirectUrl.toString(), 302);
};

const resolveAccountFullName = (tokenData: {
  full_name?: string;
  given_name?: string;
  family_name?: string;
  first_name?: string;
  last_name?: string;
  account_name?: string;
  name?: string;
}): string | null => {
  const explicitFullName = tokenData.full_name?.trim();
  if (explicitFullName) return explicitFullName;

  const first = tokenData.given_name?.trim() || tokenData.first_name?.trim();
  const last = tokenData.family_name?.trim() || tokenData.last_name?.trim();
  const combined = [first, last].filter(Boolean).join(" ").trim();
  if (combined) return combined;

  const fallback = tokenData.name?.trim() || tokenData.account_name?.trim();
  return fallback || null;
};

const resolveAccountAvatarUrl = (tokenData: {
  picture?: string;
  avatar_url?: string;
  profile_picture?: string;
  profile_image_url?: string;
}): string | null => {
  const candidate = tokenData.picture?.trim() || tokenData.avatar_url?.trim() ||
    tokenData.profile_picture?.trim() || tokenData.profile_image_url?.trim();
  return candidate || null;
};

const resolveTikTokAdvertiserId = (tokenData: {
  advertiser_ids?: unknown;
  advertiser_id?: string | number;
  account_id?: string | number;
  user_id?: string | number;
  business_id?: string | number;
}): string | null => {
  if (tokenData.advertiser_id != null) {
    const direct = String(tokenData.advertiser_id).trim();
    if (direct) return direct;
  }

  const raw = tokenData.advertiser_ids;
  if (Array.isArray(raw)) {
    for (const value of raw) {
      if (typeof value === "string" || typeof value === "number") {
        const id = String(value).trim();
        if (id) return id;
        continue;
      }
      if (value && typeof value === "object") {
        const record = value as { advertiser_id?: string | number; id?: string | number };
        const candidate = record.advertiser_id ?? record.id;
        if (candidate != null) {
          const id = String(candidate).trim();
          if (id) return id;
        }
      }
    }
    return null;
  }
  if (typeof raw === "string" || typeof raw === "number") {
    const id = String(raw).trim();
    return id || null;
  }
  if (tokenData.account_id != null) {
    const id = String(tokenData.account_id).trim();
    if (id) return id;
  }
  if (tokenData.user_id != null) {
    const id = String(tokenData.user_id).trim();
    if (id) return id;
  }
  if (tokenData.business_id != null) {
    const id = String(tokenData.business_id).trim();
    if (id) return id;
  }
  return null;
};

const extractTikTokAdvertiserIds = (tokenData: {
  advertiser_ids?: unknown;
  advertiser_id?: string | number;
  account_id?: string | number;
  user_id?: string | number;
  business_id?: string | number;
}): string[] => {
  const ids = new Set<string>();
  const add = (value: unknown) => {
    if (value == null) return;
    if (typeof value === "string" || typeof value === "number") {
      const id = String(value).trim();
      if (id) ids.add(id);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(add);
      return;
    }
    if (typeof value === "object") {
      const record = value as { advertiser_id?: string | number; id?: string | number };
      add(record.advertiser_id);
      add(record.id);
    }
  };

  add(tokenData.advertiser_id);
  add(tokenData.advertiser_ids);
  add(tokenData.account_id);
  add(tokenData.user_id);
  add(tokenData.business_id);

  return Array.from(ids);
};

const normalizeGoogleCustomerId = (
  value: string | number | null | undefined,
): string | null => {
  if (value == null) return null;
  const digitsOnly = String(value).replace(/[^\d]/g, "");
  return digitsOnly.length === 10 ? digitsOnly : null;
};

const mapGoogleAccessibleCustomerIds = (payload: unknown): string[] => {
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
};

const fetchGoogleAccessibleCustomerIds = async (
  accessToken: string,
): Promise<{
  ids: string[];
  requestId: string | null;
  errorMessage: string | null;
}> => {
  const developerToken = (Deno.env.get("GOOGLE_ADS_DEVELOPER_TOKEN") ?? "").trim();
  if (!developerToken) {
    return {
      ids: [],
      requestId: null,
      errorMessage: "GOOGLE_ADS_DEVELOPER_TOKEN is not configured.",
    };
  }

  const loginCustomerId = normalizeGoogleCustomerId(
    Deno.env.get("GOOGLE_ADS_LOGIN_CUSTOMER_ID"),
  );
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "developer-token": developerToken,
  };
  if (loginCustomerId) {
    headers["login-customer-id"] = loginCustomerId;
  }

  const response = await fetch(
    "https://googleads.googleapis.com/v23/customers:listAccessibleCustomers",
    {
      method: "GET",
      headers,
    },
  );
  const requestId = response.headers.get("request-id");

  if (!response.ok) {
    const responseText = await response.text();
    return {
      ids: [],
      requestId,
      errorMessage:
        `Google accessible customers check failed (${response.status}): ${responseText}`,
    };
  }

  const payload = await response.json().catch(() => ({}));
  return {
    ids: mapGoogleAccessibleCustomerIds(payload),
    requestId,
    errorMessage: null,
  };
};

const extractVerifiedScopeSet = (
  tokenData: Record<string, unknown>,
): string[] => {
  const scopeCandidates: string[] = [];
  const appendScopeValue = (value: unknown) => {
    if (typeof value === "string") {
      const split = value.split(/[,\s]+/).map((entry) => entry.trim()).filter(
        (entry) => entry.length > 0,
      );
      scopeCandidates.push(...split);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(appendScopeValue);
    }
  };

  appendScopeValue(tokenData.scope);
  appendScopeValue(tokenData.scopes);
  appendScopeValue(tokenData.granted_scopes);

  const normalized = Array.from(
    new Set(
      scopeCandidates.map((scope) => scope.trim()).filter((scope) =>
        scope.length > 0
      ),
    ),
  );
  return normalized;
};

const deriveAuthCapabilities = (
  platform: string,
  scopeSet: string[],
): Record<string, unknown> => {
  const lowerScopeSet = scopeSet.map((scope) => scope.toLowerCase());
  const hasAny = (...patterns: string[]): boolean =>
    lowerScopeSet.some((scope) => patterns.some((pattern) => scope.includes(pattern)));

  switch (platform) {
    case "google_ads":
    case "youtube_ads":
      return {
        hasAdsScope: hasAny("/auth/adwords", "googleads"),
        canReadAccounts: hasAny("/auth/adwords"),
      };
    case "facebook_ads":
    case "instagram_ads":
      return {
        hasAdsRead: hasAny("ads_read"),
        hasAdsManagement: hasAny("ads_management"),
        hasPagesRead: hasAny("pages_read"),
      };
    case "tiktok_ads":
      return {
        hasAdvertiserRead: hasAny("advertiser", "ads.read"),
        hasAdvertiserWrite: hasAny("ads.write", "campaign", "adgroup"),
      };
    default:
      return {};
  }
};

const resolveConfiguredGoogleCustomerId = async (
  supabaseAdmin: ReturnType<typeof createClient>,
): Promise<string | null> => {
  const envCustomerId = normalizeGoogleCustomerId(
    Deno.env.get("GOOGLE_ADS_CUSTOMER_ID"),
  );
  if (envCustomerId) return envCustomerId;

  const { data, error } = await supabaseAdmin
    .from("platform_configurations")
    .select("api_key")
    .eq("platform", "google_ads")
    .maybeSingle<{ api_key?: string | null }>();
  if (error) return null;
  return normalizeGoogleCustomerId(data?.api_key ?? null);
};

const fetchTikTokAdvertiserProfile = async (
  accessToken: string,
  advertiserId: string,
  appId?: string,
  appSecret?: string,
): Promise<{ accountName: string | null; accountAvatarUrl: string | null }> => {
  const advertiserInfoBase =
    "https://business-api.tiktok.com/open_api/v1.3/advertiser/info/";
  const advertiserGetBase =
    "https://business-api.tiktok.com/open_api/v1.3/oauth2/advertiser/get/";

  const requests: Array<{
    url: string;
    method: "GET" | "POST";
    headers: Record<string, string>;
    body?: string;
  }> = [
    {
      url: `${advertiserInfoBase}?advertiser_id=${encodeURIComponent(advertiserId)}&fields=${encodeURIComponent(JSON.stringify(["advertiser_id", "advertiser_name", "name", "display_name", "avatar_url", "profile_image_url", "logo_url"]))}`,
      method: "GET",
      headers: { "Access-Token": accessToken },
    },
    {
      url:
        `${advertiserInfoBase}?advertiser_ids=${encodeURIComponent(JSON.stringify([advertiserId]))}&fields=${encodeURIComponent(JSON.stringify(["advertiser_id", "advertiser_name", "name", "display_name", "avatar_url", "profile_image_url", "logo_url"]))}`,
      method: "GET",
      headers: { "Access-Token": accessToken },
    },
  ];

  if (appId && appSecret) {
    requests.push({
      url:
        `${advertiserGetBase}?app_id=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}&access_token=${encodeURIComponent(accessToken)}`,
      method: "GET",
      headers: {},
    });
    requests.push({
      url: advertiserGetBase,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: appId,
        secret: appSecret,
        access_token: accessToken,
      }),
    });
  }

  for (const request of requests) {
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
      });
      if (!response.ok) continue;

      const payload = await response.json() as {
        code?: number;
        message?: string;
        data?: {
          list?: Array<{
            advertiser_id?: string | number;
            advertiser_name?: string;
            name?: string;
            display_name?: string;
            avatar_url?: string;
            profile_image_url?: string;
            logo_url?: string;
            avatar?: string;
          }>;
          advertiser_ids?: Array<{
            advertiser_id?: string | number;
            advertiser_name?: string;
            name?: string;
            display_name?: string;
          }>;
          advertiser_id?: string | number;
          advertiser_name?: string;
          name?: string;
          display_name?: string;
          avatar_url?: string;
          profile_image_url?: string;
          logo_url?: string;
          avatar?: string;
        };
      };
      if (typeof payload.code === "number" && payload.code !== 0) continue;

      const list = [
        ...(Array.isArray(payload.data?.list) ? payload.data!.list : []),
        ...(Array.isArray(payload.data?.advertiser_ids)
          ? payload.data!.advertiser_ids
          : []),
      ];
      const source = list.find((item) => {
        const itemId = item?.advertiser_id;
        return itemId != null && String(itemId) === advertiserId;
      }) ?? list[0] ?? payload.data;
      const accountName = source?.advertiser_name?.trim() || source?.name?.trim() ||
        source?.display_name?.trim() || null;
      const accountAvatarUrl = source?.avatar_url?.trim() ||
        source?.profile_image_url?.trim() || source?.logo_url?.trim() ||
        source?.avatar?.trim() || null;
      if (accountName || accountAvatarUrl) {
        return { accountName, accountAvatarUrl };
      }
    } catch {
      continue;
    }
  }

  return { accountName: null, accountAvatarUrl: null };
};

const fetchTikTokAdvertiserConnections = async (
  accessToken: string,
  appId?: string,
  appSecret?: string,
  seedAdvertiserIds: string[] = [],
): Promise<Array<{
  providerAccountId: string;
  accountId: string;
  accountName: string;
  accountAvatarUrl: string | null;
}>> => {
  const advertiserGetBase =
    "https://business-api.tiktok.com/open_api/v1.3/oauth2/advertiser/get/";
  const advertiserInfoBase =
    "https://business-api.tiktok.com/open_api/v1.3/advertiser/info/";
  const fields = JSON.stringify([
    "advertiser_id",
    "advertiser_name",
    "name",
    "display_name",
    "avatar_url",
    "profile_image_url",
    "logo_url",
  ]);

  const advertiserMap = new Map<
    string,
    { accountName: string | null; accountAvatarUrl: string | null; order: number }
  >();

  seedAdvertiserIds.forEach((id, index) => {
    const normalized = id.trim();
    if (!normalized) return;
    advertiserMap.set(normalized, {
      accountName: null,
      accountAvatarUrl: null,
      order: index,
    });
  });

  const upsertAdvertiser = (
    id: string,
    accountName: string | null,
    accountAvatarUrl: string | null,
    orderHint: number,
  ) => {
    const normalizedId = id.trim();
    if (!normalizedId) return;
    const existing = advertiserMap.get(normalizedId);
    advertiserMap.set(normalizedId, {
      accountName: accountName ?? existing?.accountName ?? null,
      accountAvatarUrl: accountAvatarUrl ?? existing?.accountAvatarUrl ?? null,
      order: existing?.order ?? orderHint,
    });
  };

  const parseAdvertiserItem = (
    item: unknown,
  ): { id: string; accountName: string | null; accountAvatarUrl: string | null } | null => {
    if (typeof item === "string" || typeof item === "number") {
      const id = String(item).trim();
      return id ? { id, accountName: null, accountAvatarUrl: null } : null;
    }
    if (!item || typeof item !== "object") return null;
    const record = item as {
      advertiser_id?: string | number;
      advertiser_name?: string;
      name?: string;
      display_name?: string;
      avatar_url?: string;
      profile_image_url?: string;
      logo_url?: string;
      avatar?: string;
      id?: string | number;
    };
    const id = record.advertiser_id != null
      ? String(record.advertiser_id).trim()
      : record.id != null
      ? String(record.id).trim()
      : "";
    if (!id) return null;
    const accountName = record.advertiser_name?.trim() || record.name?.trim() ||
      record.display_name?.trim() || null;
    const accountAvatarUrl = record.avatar_url?.trim() ||
      record.profile_image_url?.trim() || record.logo_url?.trim() ||
      record.avatar?.trim() || null;
    return { id, accountName, accountAvatarUrl };
  };

  const requests: Array<{
    url: string;
    method: "GET" | "POST";
    headers: Record<string, string>;
    body?: string;
  }> = [];

  if (appId && appSecret) {
    requests.push({
      url:
        `${advertiserGetBase}?app_id=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}&access_token=${encodeURIComponent(accessToken)}`,
      method: "GET",
      headers: {},
    });
    requests.push({
      url: advertiserGetBase,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: appId,
        secret: appSecret,
        access_token: accessToken,
      }),
    });
  }

  for (const request of requests) {
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
      });
      if (!response.ok) continue;
      const payload = await response.json() as {
        code?: number;
        data?: {
          list?: unknown[];
          advertiser_ids?: unknown[];
          advertiser_id?: string | number;
          advertiser_name?: string;
          name?: string;
          display_name?: string;
          avatar_url?: string;
          profile_image_url?: string;
          logo_url?: string;
          avatar?: string;
        };
      };
      if (typeof payload.code === "number" && payload.code !== 0) continue;
      const candidateItems: unknown[] = [
        ...(Array.isArray(payload.data?.list) ? payload.data!.list : []),
        ...(Array.isArray(payload.data?.advertiser_ids)
          ? payload.data!.advertiser_ids
          : []),
      ];
      if (
        payload.data?.advertiser_id != null ||
        payload.data?.advertiser_name || payload.data?.name
      ) {
        candidateItems.push(payload.data);
      }
      for (const [index, item] of candidateItems.entries()) {
        const parsed = parseAdvertiserItem(item);
        if (!parsed) continue;
        upsertAdvertiser(
          parsed.id,
          parsed.accountName,
          parsed.accountAvatarUrl,
          advertiserMap.size + index,
        );
      }
    } catch {
      continue;
    }
  }

  if (advertiserMap.size === 0) {
    return [];
  }

  const advertiserIds = Array.from(advertiserMap.keys());
  try {
    const response = await fetch(
      `${advertiserInfoBase}?advertiser_ids=${encodeURIComponent(JSON.stringify(advertiserIds))}&fields=${encodeURIComponent(fields)}`,
      {
        method: "GET",
        headers: { "Access-Token": accessToken },
      },
    );
    if (response.ok) {
      const payload = await response.json() as {
        code?: number;
        data?: {
          list?: unknown[];
          advertiser_ids?: unknown[];
        };
      };
      if (typeof payload.code !== "number" || payload.code === 0) {
        const details = [
          ...(Array.isArray(payload.data?.list) ? payload.data!.list : []),
          ...(Array.isArray(payload.data?.advertiser_ids)
            ? payload.data!.advertiser_ids
            : []),
        ];
        for (const [index, item] of details.entries()) {
          const parsed = parseAdvertiserItem(item);
          if (!parsed) continue;
          upsertAdvertiser(
            parsed.id,
            parsed.accountName,
            parsed.accountAvatarUrl,
            index,
          );
        }
      }
    }
  } catch {
    // Ignore enrichment failure and keep minimally parsed advertiser entries.
  }

  return Array.from(advertiserMap.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([id, value]) => ({
      providerAccountId: id,
      accountId: id,
      accountName: value.accountName ?? `TikTok Ads ${id}`,
      accountAvatarUrl: value.accountAvatarUrl,
    }));
};

const fetchTikTokUserProfile = async (
  accessToken: string,
): Promise<{ fullName: string | null; avatarUrl: string | null }> => {
  const endpoints = [
    "https://business-api.tiktok.com/open_api/v1.3/user/info/",
    "https://business-api.tiktok.com/open_api/v1.3/oauth2/user/info/",
  ];

  for (const url of endpoints) {
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: { "Access-Token": accessToken },
      });
      if (!response.ok) continue;

      const payload = await response.json() as {
        code?: number;
        data?: {
          display_name?: string;
          username?: string;
          user_name?: string;
          name?: string;
          full_name?: string;
          avatar_url?: string;
          profile_image_url?: string;
          picture?: string;
        };
      };
      if (typeof payload.code === "number" && payload.code !== 0) continue;

      const data = payload.data;
      const fullName = data?.full_name?.trim() || data?.display_name?.trim() ||
        data?.name?.trim() || data?.username?.trim() ||
        data?.user_name?.trim() || null;
      const avatarUrl = data?.avatar_url?.trim() ||
        data?.profile_image_url?.trim() || data?.picture?.trim() || null;

      if (fullName || avatarUrl) {
        return { fullName, avatarUrl };
      }
    } catch {
      continue;
    }
  }

  return { fullName: null, avatarUrl: null };
};

const normalizeMetaAdAccountId = (value: string | null): string | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("act_")) {
    return trimmed.slice(4);
  }
  return trimmed;
};

const fetchMetaConnectionProfile = async (
  accessToken: string,
): Promise<{
  accountId: string | null;
  accountName: string | null;
  accountFullName: string | null;
  accountAvatarUrl: string | null;
}> => {
  let accountFullName: string | null = null;
  let accountAvatarUrl: string | null = null;
  let accountId: string | null = null;
  let accountName: string | null = null;

  try {
    const profileResponse = await fetch(
      `https://graph.facebook.com/v22.0/me?fields=id,name,picture.type(large)&access_token=${
        encodeURIComponent(accessToken)
      }`,
    );
    if (profileResponse.ok) {
      const payload = await profileResponse.json() as {
        name?: string;
        picture?: { data?: { url?: string } };
      };
      accountFullName = payload.name?.trim() || null;
      accountAvatarUrl = payload.picture?.data?.url?.trim() || null;
    }
  } catch {
    // Keep callback resilient when profile enrichment fails.
  }

  try {
    const adAccountsResponse = await fetch(
      `https://graph.facebook.com/v22.0/me/adaccounts?fields=id,name,account_status&limit=25&access_token=${
        encodeURIComponent(accessToken)
      }`,
    );
    if (adAccountsResponse.ok) {
      const payload = await adAccountsResponse.json() as {
        data?: Array<{
          id?: string;
          name?: string;
          account_status?: number;
        }>;
      };
      const adAccounts = Array.isArray(payload.data) ? payload.data : [];
      const preferred = adAccounts.find((entry) => entry?.account_status === 1) ??
        adAccounts[0];
      if (preferred) {
        accountId = normalizeMetaAdAccountId(preferred.id ?? null);
        accountName = preferred.name?.trim() || null;
      }
    }
  } catch {
    // Keep callback resilient when ad account enrichment fails.
  }

  return { accountId, accountName, accountFullName, accountAvatarUrl };
};

interface MetaPageAccount {
  pageId: string;
  pageName: string;
  pageAvatarUrl: string | null;
  instagramBusinessAccountId: string | null;
  instagramBusinessAccountName: string | null;
  instagramBusinessAccountAvatarUrl: string | null;
}

const fetchMetaPages = async (
  accessToken: string,
): Promise<MetaPageAccount[]> => {
  try {
    const response = await fetch(
      `https://graph.facebook.com/v22.0/me/accounts?fields=id,name,picture.type(large),instagram_business_account{id,username,name,profile_picture_url}&limit=200&access_token=${
        encodeURIComponent(accessToken)
      }`,
    );
    if (!response.ok) return [];

    const payload = await response.json() as {
      data?: Array<{
        id?: string;
        name?: string;
        picture?: { data?: { url?: string } };
        instagram_business_account?: {
          id?: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        };
      }>;
    };
    const pages = Array.isArray(payload.data) ? payload.data : [];
    return pages
      .map((entry) => {
        const pageId = entry?.id?.trim() ?? "";
        const pageName = entry?.name?.trim() ?? "";
        if (!pageId || !pageName) return null;
        const instagramBusinessAccountId =
          entry?.instagram_business_account?.id?.trim() ?? null;
        const instagramBusinessAccountUsername =
          entry?.instagram_business_account?.username?.trim() ?? "";
        const instagramBusinessAccountName =
          entry?.instagram_business_account?.name?.trim() ?? "";
        const instagramBusinessAccountDisplayName =
          instagramBusinessAccountUsername ||
          instagramBusinessAccountName ||
          null;
        return {
          pageId,
          pageName,
          pageAvatarUrl:
            `https://graph.facebook.com/v22.0/${encodeURIComponent(pageId)}/picture?type=large`,
          instagramBusinessAccountId,
          instagramBusinessAccountName: instagramBusinessAccountDisplayName,
          instagramBusinessAccountAvatarUrl:
            entry?.instagram_business_account?.profile_picture_url?.trim() ||
            null,
        };
      })
      .filter((entry): entry is MetaPageAccount => Boolean(entry));
  } catch {
    return [];
  }
};

const buildFacebookAvatarUrl = (rawUserId: unknown): string | null => {
  if (typeof rawUserId !== "string" && typeof rawUserId !== "number") {
    return null;
  }
  const userId = String(rawUserId).trim();
  if (!userId) return null;
  return `https://graph.facebook.com/v22.0/${encodeURIComponent(userId)}/picture?type=large`;
};

const toErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === "object" && error !== null) {
    const maybeError = error as {
      message?: unknown;
      details?: unknown;
      hint?: unknown;
      code?: unknown;
    };
    const parts = [
      typeof maybeError.message === "string" ? maybeError.message.trim() : "",
      typeof maybeError.details === "string" ? maybeError.details.trim() : "",
      typeof maybeError.hint === "string" ? maybeError.hint.trim() : "",
      typeof maybeError.code === "string" ? `code=${maybeError.code.trim()}` : "",
    ].filter(Boolean);
    if (parts.length > 0) {
      return parts.join(" | ");
    }

    try {
      return JSON.stringify(error);
    } catch {
      // Fall through to generic conversion.
    }
  }

  return String(error);
};

serve(async (req) => {
  // The OAuth provider (Google, Meta, TikTok) sends the user's browser here as a
  // plain page redirect, so its Origin/Referer is the provider, not our site.
  // The signed, expiring `state` token below is what protects this endpoint,
  // so the browser-origin allow-list is only enforced for CORS preflights.
  const originCheck = getCorsHeaders(req);
  if (originCheck instanceof Response && req.method === "OPTIONS") {
    return originCheck;
  }
  const corsHeaders: Record<string, string> = originCheck instanceof Response
    ? {}
    : originCheck;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "Service misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const url = new URL(req.url);
  const queryState = url.searchParams.get("state") ?? "";
  const queryCode = url.searchParams.get("code") ?? "";
  const queryError = url.searchParams.get("error") ?? "";

  if (queryError) {
    return redirectWithStatus(req, "error", undefined, queryError);
  }

  if (!queryState) {
    return redirectWithStatus(req, "error", undefined, "missing_state");
  }

  const stateSecret = (Deno.env.get("SOCIAL_CONNECT_STATE_SECRET") ??
    serviceRoleKey).trim();
  if (!stateSecret) {
    return redirectWithStatus(req, "error", undefined, "state_secret_missing");
  }
  const decoded = await decodeStateToken(queryState, stateSecret);

  if (!decoded) {
    return redirectWithStatus(req, "error", undefined, "invalid_state");
  }

  if (Date.now() - decoded.issuedAt > 15 * 60 * 1000) {
    return redirectWithStatus(
      req,
      "error",
      decoded.platform,
      "state_expired",
      decoded.target,
    );
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const platform = decoded.platform;
  const target = decoded.target;
  const oauthConfig = getPlatformOAuthConfig(platform);
  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  let tokenExpiresAt: string | null = null;
  let providerAccountId: string | null = null;
  let metaAdAccountId: string | null = null;
  let accountName: string | null = null;
  let accountFullName: string | null = null;
  let accountAvatarUrl: string | null = null;
  let tiktokAdvertiserIdsFromToken: string[] = [];
  let verifiedScopeSet: string[] = [];
  let authCapabilities: Record<string, unknown> = {};
  let accessibleAccountsCount: number | null = null;
  let accessibleGoogleCustomerIds: string[] = [];

  try {
    if (
      queryCode && oauthConfig.tokenUrl && oauthConfig.clientId &&
      oauthConfig.clientSecret
    ) {
      const redirectUri = buildOAuthRedirectUri(req);
      const isTikTok = platform === "tiktok_ads";
      const tokenResponse = await fetch(oauthConfig.tokenUrl, {
        method: "POST",
        headers: {
          "Content-Type": isTikTok
            ? "application/json"
            : "application/x-www-form-urlencoded",
        },
        body: isTikTok
          ? JSON.stringify({
            app_id: oauthConfig.clientId,
            secret: oauthConfig.clientSecret,
            auth_code: queryCode,
            grant_type: "auth_code",
            redirect_uri: redirectUri,
          })
          : new URLSearchParams({
            grant_type: "authorization_code",
            code: queryCode,
            client_id: oauthConfig.clientId,
            client_secret: oauthConfig.clientSecret,
            redirect_uri: redirectUri,
          }),
      });

      const tokenResponseText = await tokenResponse.text();
      if (!tokenResponse.ok) {
        throw new Error(
          `OAuth token exchange failed (${tokenResponse.status}): ${tokenResponseText}`,
        );
      }

      let tokenJson: {
        code?: number | string;
        message?: string;
        data?: {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          account_id?: string | number;
          user_id?: string | number;
          advertiser_id?: string | number;
          advertiser_ids?: unknown;
          business_id?: string | number;
          account_name?: string;
          name?: string;
          full_name?: string;
          given_name?: string;
          family_name?: string;
          first_name?: string;
          last_name?: string;
          picture?: string;
          avatar_url?: string;
          profile_picture?: string;
          profile_image_url?: string;
        };
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        account_id?: string | number;
        user_id?: string | number;
        advertiser_id?: string | number;
        advertiser_ids?: unknown;
        business_id?: string | number;
        account_name?: string;
        name?: string;
        full_name?: string;
        given_name?: string;
        family_name?: string;
        first_name?: string;
        last_name?: string;
        picture?: string;
        avatar_url?: string;
        profile_picture?: string;
        profile_image_url?: string;
      };
      try {
        tokenJson = JSON.parse(tokenResponseText) as typeof tokenJson;
      } catch {
        const preview = tokenResponseText.slice(0, 160).replace(/\s+/g, " ");
        throw new Error(
          `OAuth token exchange returned non-JSON response for ${platform}. Verify token URL configuration. Response starts with: ${preview}`,
        );
      }
      const tokenData = tokenJson.data ?? tokenJson;
      const tokenDataRecord = tokenData as Record<string, unknown>;

      if (!tokenData.access_token) {
        const providerMessage = typeof tokenJson.message === "string"
          ? tokenJson.message
          : "OAuth token exchange response missing access_token";
        throw new Error(providerMessage);
      }

      accessToken = tokenData.access_token;
      const incomingRefreshToken = typeof tokenData.refresh_token === "string"
        ? tokenData.refresh_token.trim()
        : "";
      refreshToken = incomingRefreshToken || null;
      verifiedScopeSet = extractVerifiedScopeSet(tokenDataRecord);
      authCapabilities = deriveAuthCapabilities(platform, verifiedScopeSet);
      tiktokAdvertiserIdsFromToken = platform === "tiktok_ads"
        ? extractTikTokAdvertiserIds(tokenData)
        : [];
      const tiktokAdvertiserId = platform === "tiktok_ads"
        ? (tiktokAdvertiserIdsFromToken[0] ?? null)
        : null;
      const rawProviderAccountId = tokenData.account_id ?? tokenData.user_id ??
        tokenData.advertiser_id ?? tiktokAdvertiserId ?? tokenData.business_id;
      providerAccountId = rawProviderAccountId == null
        ? null
        : String(rawProviderAccountId);
      if (platform === "tiktok_ads") {
        providerAccountId = resolveTikTokAdvertiserId({
          advertiser_ids: tokenData.advertiser_ids,
          advertiser_id: tokenData.advertiser_id,
          account_id: tokenData.account_id,
          user_id: tokenData.user_id,
          business_id: tokenData.business_id,
        });
      }
      if (platform === "google_ads" || platform === "youtube_ads") {
        providerAccountId = normalizeGoogleCustomerId(providerAccountId);
        if (!providerAccountId) {
          providerAccountId = await resolveConfiguredGoogleCustomerId(
            supabaseAdmin,
          );
        }
        const hasGoogleAdsScope = authCapabilities.hasAdsScope === true;
        if (!hasGoogleAdsScope) {
          throw new Error(
            "Google authorization is missing required Google Ads scope (https://www.googleapis.com/auth/adwords). Reconnect and grant Google Ads access.",
          );
        }
        if (accessToken) {
          const accessibleCustomers = await fetchGoogleAccessibleCustomerIds(
            accessToken,
          );
          if (accessibleCustomers.errorMessage) {
            throw new Error(
              accessibleCustomers.requestId
                ? `${accessibleCustomers.errorMessage} (request-id: ${accessibleCustomers.requestId})`
                : accessibleCustomers.errorMessage,
            );
          }
          if (accessibleCustomers.ids.length === 0) {
            throw new Error(
              "Google OAuth user has no accessible Google Ads customers. Reconnect using a Google account that has access to your Ads account.",
            );
          }
          accessibleGoogleCustomerIds = accessibleCustomers.ids;
          accessibleAccountsCount = accessibleCustomers.ids.length;
          if (!providerAccountId) {
            providerAccountId = accessibleCustomers.ids[0];
          } else if (!accessibleCustomers.ids.includes(providerAccountId)) {
            throw new Error(
              `Selected Google customer ${providerAccountId} is not accessible for this OAuth user. Reconnect using an account with access or update GOOGLE_ADS_CUSTOMER_ID.`,
            );
          }
        }
      }
      accountName = tokenData.account_name ?? tokenData.name ??
        `${platformFriendlyName(platform)} Account`;
      accountFullName = resolveAccountFullName(tokenData);
      accountAvatarUrl = resolveAccountAvatarUrl(tokenData);
      if (platform === "tiktok_ads" && accessToken && providerAccountId) {
        const profile = await fetchTikTokAdvertiserProfile(
          accessToken,
          providerAccountId,
          oauthConfig.clientId,
          oauthConfig.clientSecret,
        );
        if (profile.accountName) {
          accountName = profile.accountName;
        }
        if (!accountFullName && profile.accountName) {
          accountFullName = profile.accountName;
        }
        if (!accountAvatarUrl && profile.accountAvatarUrl) {
          accountAvatarUrl = profile.accountAvatarUrl;
        }
      }
      if (platform === "tiktok_ads" && accessToken) {
        const userProfile = await fetchTikTokUserProfile(accessToken);
        if (!accountFullName && userProfile.fullName) {
          accountFullName = userProfile.fullName;
        }
        if (!accountAvatarUrl && userProfile.avatarUrl) {
          accountAvatarUrl = userProfile.avatarUrl;
        }
      }
      if (
        platform === "tiktok_ads" &&
        (!accountName || accountName === `${platformFriendlyName(platform)} Account`) &&
        providerAccountId
      ) {
        accountName = `TikTok Ads ${providerAccountId}`;
      }
      if (
        (platform === "facebook_ads" || platform === "instagram_ads") &&
        !accountAvatarUrl
      ) {
        accountAvatarUrl = buildFacebookAvatarUrl(tokenData.user_id);
      }
      if (!accountFullName && accountName) {
        accountFullName = accountName;
      }
      if (
        (platform === "google_ads" || platform === "youtube_ads") &&
        providerAccountId &&
        (!accountName || accountName === `${platformFriendlyName(platform)} Account`)
      ) {
        accountName = `${platformFriendlyName(platform)} ${providerAccountId}`;
      }
      if (
        (platform === "facebook_ads" || platform === "instagram_ads") &&
        accessToken
      ) {
        const metaProfile = await fetchMetaConnectionProfile(accessToken);
        if (metaProfile.accountId) {
          metaAdAccountId = normalizeMetaAdAccountId(metaProfile.accountId);
        }
        if (metaProfile.accountName) {
          accountName = metaProfile.accountName;
        }
        if (metaProfile.accountFullName) {
          accountFullName = metaProfile.accountFullName;
        }
        if (metaProfile.accountAvatarUrl) {
          accountAvatarUrl = metaProfile.accountAvatarUrl;
        }
      }
      if (
        typeof tokenData.expires_in === "number" &&
        Number.isFinite(tokenData.expires_in)
      ) {
        tokenExpiresAt = new Date(Date.now() + tokenData.expires_in * 1000)
          .toISOString();
      }
    }

    const fallbackAccountId = providerAccountId ?? `acct-${crypto.randomUUID()}`;
    const fallbackAccountName = accountName ??
      `${platformFriendlyName(platform)} Account`;
    const nowIso = new Date().toISOString();
    const buildReadinessSnapshot = (
      overrides?: {
        accessibleAccountsCount?: number | null;
      },
    ) => ({
      auth_capabilities: authCapabilities,
      accessible_accounts_count: overrides?.accessibleAccountsCount ??
        accessibleAccountsCount,
      last_verified_scope_set: verifiedScopeSet,
    });

    if (target === "platform_config") {
      const { data: profile, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("role")
        .eq("user_id", decoded.userId)
        .maybeSingle<{ role?: string | null }>();
      if (profileError || profile?.role !== "admin") {
        throw new Error(
          "Only admins can connect managed platform credentials.",
        );
      }

      const configPlatformsToLoad = platform === "google_ads" ||
          platform === "youtube_ads"
        ? ["google_ads", "youtube_ads"]
        : [platform];
      const { data: existingConfigRows, error: existingConfigError } =
        await supabaseAdmin
          .from("platform_configurations")
          .select(
            "platform, api_key, api_secret, refresh_token, identity_id, identity_authorized_bc_id, client_id, client_secret",
          )
          .in("platform", configPlatformsToLoad);
      if (existingConfigError) {
        throw existingConfigError;
      }

      const existingConfigByPlatform = new Map<
        string,
        Record<string, unknown>
      >();
      for (const row of existingConfigRows ?? []) {
        if (typeof row?.platform === "string") {
          existingConfigByPlatform.set(row.platform, row as Record<string, unknown>);
        }
      }

      const getExistingString = (platformKey: string, field: string): string => {
        const row = existingConfigByPlatform.get(platformKey);
        const value = row?.[field];
        return typeof value === "string" ? value.trim() : "";
      };

      const baseManagedPayload = {
        enabled: true,
        access_token: accessToken,
        refresh_token: refreshToken,
        token_expires_at: tokenExpiresAt,
        token_last_refreshed_at: nowIso,
        updated_at: nowIso,
      };
      let successReason: string | undefined;

      if (platform === "google_ads" || platform === "youtube_ads") {
        const configuredCandidates = [
          normalizeGoogleCustomerId(getExistingString("google_ads", "api_key")),
          normalizeGoogleCustomerId(getExistingString("youtube_ads", "api_key")),
        ].filter((value): value is string => Boolean(value));
        const configuredAccessibleCustomer = configuredCandidates.find((candidate) =>
          accessibleGoogleCustomerIds.includes(candidate)
        ) ?? null;
        const selectedCustomerId = configuredAccessibleCustomer ??
          normalizeGoogleCustomerId(providerAccountId) ??
          accessibleGoogleCustomerIds[0] ??
          null;
        if (!selectedCustomerId) {
          throw new Error(
            "Unable to determine a Google Ads customer ID for managed credentials.",
          );
        }

        const existingRefreshToken = getExistingString("google_ads", "refresh_token") ||
          getExistingString("youtube_ads", "refresh_token");
        const resolvedRefreshToken = (refreshToken ?? "").trim() ||
          existingRefreshToken ||
          null;
        const resolvedClientId = (oauthConfig.clientId ?? "").trim() ||
          getExistingString(platform, "client_id") ||
          null;
        const resolvedClientSecret = (oauthConfig.clientSecret ?? "").trim() ||
          getExistingString(platform, "client_secret") ||
          null;

        const googleFamilyRows = [{
          platform: "google_ads",
          ...baseManagedPayload,
          refresh_token: resolvedRefreshToken,
          api_key: selectedCustomerId,
          client_id: resolvedClientId,
          client_secret: resolvedClientSecret,
        }, {
          platform: "youtube_ads",
          ...baseManagedPayload,
          refresh_token: resolvedRefreshToken,
          api_key: selectedCustomerId,
          client_id: resolvedClientId,
          client_secret: resolvedClientSecret,
        }];

        const { error } = await supabaseAdmin
          .from("platform_configurations")
          .upsert(googleFamilyRows, { onConflict: "platform" });
        if (error) {
          throw error;
        }

        return redirectWithStatus(
          req,
          "success",
          platform,
          undefined,
          target,
        );
      }

      if (platform === "facebook_ads" || platform === "instagram_ads") {
        if (!accessToken) {
          throw new Error("Meta OAuth callback did not return an access token.");
        }

        const existingPageId = getExistingString(platform, "api_secret");
        const existingAdAccountId = normalizeMetaAdAccountId(
          getExistingString(platform, "api_key"),
        );
        const pages = await fetchMetaPages(accessToken);
        const eligiblePages = platform === "instagram_ads"
          ? pages.filter((page) => page.instagramBusinessAccountId)
          : pages;

        const selectedPage = eligiblePages.find((page) =>
          existingPageId && page.pageId === existingPageId
        ) ?? eligiblePages[0];
        if (!selectedPage) {
          throw new Error(
            platform === "instagram_ads"
              ? "No Instagram professional account linked to a Facebook Page was found for this login."
              : "No Facebook Pages are available for this Meta connection.",
          );
        }

        const resolvedAdAccountId = existingAdAccountId ?? metaAdAccountId ?? null;
        if (!resolvedAdAccountId) {
          throw new Error(
            "Unable to resolve a Meta ad account ID for managed credentials.",
          );
        }

        const resolvedRefreshToken = (refreshToken ?? "").trim() ||
          getExistingString(platform, "refresh_token") ||
          null;

        const { error } = await supabaseAdmin
          .from("platform_configurations")
          .upsert([{
            platform,
            ...baseManagedPayload,
            refresh_token: resolvedRefreshToken,
            api_key: resolvedAdAccountId,
            api_secret: selectedPage.pageId,
          }], { onConflict: "platform" });
        if (error) {
          throw error;
        }

        return redirectWithStatus(
          req,
          "success",
          platform,
          undefined,
          target,
        );
      }

      if (platform === "tiktok_ads") {
        if (!accessToken) {
          throw new Error("TikTok OAuth callback did not return an access token.");
        }

        const tiktokConnections = await fetchTikTokAdvertiserConnections(
          accessToken,
          oauthConfig.clientId,
          oauthConfig.clientSecret,
          tiktokAdvertiserIdsFromToken,
        );
        const existingAdvertiserId = getExistingString("tiktok_ads", "api_key");
        const selectedAdvertiser = tiktokConnections.find((connection) =>
          existingAdvertiserId && connection.accountId === existingAdvertiserId
        ) ?? tiktokConnections[0] ??
          (providerAccountId && /^\d+$/.test(providerAccountId)
            ? {
              providerAccountId,
              accountId: providerAccountId,
              accountName: `TikTok Ads ${providerAccountId}`,
              accountAvatarUrl: null,
            }
            : null);

        if (!selectedAdvertiser) {
          throw new Error(
            "TikTok OAuth did not return any accessible advertiser accounts.",
          );
        }

        const resolvedRefreshToken = (refreshToken ?? "").trim() ||
          getExistingString("tiktok_ads", "refresh_token") ||
          null;
        const existingIdentityId = getExistingString("tiktok_ads", "identity_id");
        const existingIdentityAuthorizedBcId = getExistingString(
          "tiktok_ads",
          "identity_authorized_bc_id",
        );
        if (!existingIdentityId || !existingIdentityAuthorizedBcId) {
          successReason = "tiktok_identity_incomplete";
        }

        const { error } = await supabaseAdmin
          .from("platform_configurations")
          .upsert([{
            platform: "tiktok_ads",
            ...baseManagedPayload,
            refresh_token: resolvedRefreshToken,
            api_key: selectedAdvertiser.accountId,
          }], { onConflict: "platform" });
        if (error) {
          throw error;
        }

        return redirectWithStatus(
          req,
          "success",
          platform,
          successReason,
          target,
        );
      }

      const { error } = await supabaseAdmin
        .from("platform_configurations")
        .upsert([{
          platform,
          ...baseManagedPayload,
        }], { onConflict: "platform" });
      if (error) {
        throw error;
      }

      return redirectWithStatus(req, "success", platform, undefined, target);
    }

    const { data: existingDefault, error: existingDefaultError } =
      await supabaseAdmin
        .from("user_platform_connections")
        .select(
          "id, account_id, provider_account_id, page_id, instagram_actor_id, refresh_token",
        )
        .eq("user_id", decoded.userId)
        .eq("platform", platform)
        .eq("status", "connected")
        .eq("is_default", true)
        .maybeSingle();

    if (existingDefaultError) {
      throw existingDefaultError;
    }

    const isGoogleFamilyPlatform = platform === "google_ads" ||
      platform === "youtube_ads";
    const existingDefaultRefreshTokenValue = (
      existingDefault as { refresh_token?: string | null } | null
    )?.refresh_token;
    const existingDefaultRefreshToken =
      typeof existingDefaultRefreshTokenValue === "string"
        ? existingDefaultRefreshTokenValue.trim()
        : "";
    if (
      isGoogleFamilyPlatform && !refreshToken && existingDefaultRefreshToken
    ) {
      // Google may omit refresh_token on subsequent consent flows. Keep the
      // previously stored refresh token to avoid downgrading to short-lived auth.
      refreshToken = existingDefaultRefreshToken;
    }

    const shouldSetDefault = decoded.setAsDefault || !existingDefault;
    if (shouldSetDefault) {
      await supabaseAdmin
        .from("user_platform_connections")
        .update({ is_default: false })
        .eq("user_id", decoded.userId)
        .eq("platform", platform)
        .eq("status", "connected");
    }

    let upsertError: unknown = null;
    let upsertedConnectionId: string | null = null;

    if (
      (platform === "facebook_ads" || platform === "instagram_ads") &&
      accessToken
    ) {
      const pages = await fetchMetaPages(accessToken);
      const existingDefaultMetaAccountId = normalizeMetaAdAccountId(
        (existingDefault as { account_id?: string | null } | null)?.account_id ??
          null,
      );
      const preferredMetaAccountId = normalizeMetaAdAccountId(
        platform === "instagram_ads"
          ? Deno.env.get("SOCIAL_INSTAGRAM_PREFERRED_AD_ACCOUNT_ID") ??
            Deno.env.get("SOCIAL_FACEBOOK_PREFERRED_AD_ACCOUNT_ID") ??
            Deno.env.get("FACEBOOK_AD_ACCOUNT_ID") ??
            null
          : Deno.env.get("SOCIAL_FACEBOOK_PREFERRED_AD_ACCOUNT_ID") ??
            Deno.env.get("FACEBOOK_AD_ACCOUNT_ID") ??
            null,
      );
      const metaPublishAccountId =
        existingDefaultMetaAccountId ??
        preferredMetaAccountId ??
        metaAdAccountId ??
        normalizeMetaAdAccountId(providerAccountId) ??
        normalizeMetaAdAccountId(fallbackAccountId) ??
        fallbackAccountId;
      const fallbackMetaPageId = providerAccountId ??
        `fb-page-${crypto.randomUUID()}`;
      const pageConnections = platform === "instagram_ads"
        ? pages
          .filter((page) => page.instagramBusinessAccountId)
          .map((page) => ({
            providerAccountId: page.instagramBusinessAccountId!,
            pageId: page.pageId,
            instagramActorId: page.instagramBusinessAccountId,
            accountName: page.instagramBusinessAccountName ?? page.pageName,
            accountAvatarUrl:
              page.instagramBusinessAccountAvatarUrl ?? page.pageAvatarUrl,
          }))
        : pages.length > 0
        ? pages.map((page) => ({
          providerAccountId: page.pageId,
          pageId: page.pageId,
          instagramActorId: page.instagramBusinessAccountId,
          accountName: page.pageName,
          accountAvatarUrl: page.pageAvatarUrl,
        }))
        : [{
          providerAccountId: fallbackMetaPageId,
          pageId: fallbackMetaPageId,
          instagramActorId: null,
          accountName: fallbackAccountName,
          accountAvatarUrl: accountAvatarUrl,
        }];
      if (platform === "instagram_ads" && pageConnections.length === 0) {
        throw new Error(
          "No Instagram professional account linked to a Facebook Page was found for this login.",
        );
      }
      accessibleAccountsCount = pageConnections.length;
      const upsertedIds: string[] = [];

      for (const [index, page] of pageConnections.entries()) {
        const { data: existingConnection, error: existingConnectionError } =
          await supabaseAdmin
            .from("user_platform_connections")
            .select("id, account_id")
            .eq("user_id", decoded.userId)
            .eq("platform", platform)
            .eq("provider_account_id", page.providerAccountId)
            .maybeSingle();

        if (existingConnectionError) {
          throw existingConnectionError;
        }

        if (existingConnection?.id) {
          const existingConnectionAccountId = normalizeMetaAdAccountId(
            (existingConnection as { account_id?: string | null }).account_id ??
              null,
          );
          const updatePayload: Record<string, unknown> = {
            status: "connected",
            account_id: existingConnectionAccountId ?? metaPublishAccountId,
            page_id: page.pageId,
            instagram_actor_id: page.instagramActorId,
            account_name: page.accountName,
            account_full_name: page.accountName,
            account_avatar_url: page.accountAvatarUrl,
            access_token: accessToken,
            refresh_token: refreshToken,
            token_expires_at: tokenExpiresAt,
            last_validated_at: nowIso,
            last_error: null,
            ...buildReadinessSnapshot(),
          };
          if (shouldSetDefault) {
            updatePayload.is_default = index === 0;
          }

          const { error } = await supabaseAdmin
            .from("user_platform_connections")
            .update(updatePayload)
            .eq("id", existingConnection.id);
          if (error) {
            throw error;
          }
          upsertedIds.push(existingConnection.id);
        } else {
          const { data: inserted, error } = await supabaseAdmin
            .from("user_platform_connections")
            .insert({
              user_id: decoded.userId,
              platform,
              status: "connected",
              is_default: shouldSetDefault ? index === 0 : false,
              provider_account_id: page.providerAccountId,
              account_id: metaPublishAccountId,
              page_id: page.pageId,
              instagram_actor_id: page.instagramActorId,
              account_name: page.accountName,
              account_full_name: page.accountName,
              account_avatar_url: page.accountAvatarUrl,
              access_token: accessToken,
              refresh_token: refreshToken,
              token_expires_at: tokenExpiresAt,
              last_validated_at: nowIso,
              last_error: null,
              ...buildReadinessSnapshot(),
            })
            .select("id")
            .single<{ id: string }>();
          if (error) {
            throw error;
          }
          if (inserted?.id) {
            upsertedIds.push(inserted.id);
          }
        }
      }

      const billingConnectionId = shouldSetDefault
        ? upsertedIds[0] ?? null
        : existingDefault?.id ?? upsertedIds[0] ?? null;

      if (billingConnectionId) {
        const { data: row } = await supabaseAdmin
          .from("user_platform_connections")
          .select("id,user_id,platform,account_id,access_token,status")
          .eq("id", billingConnectionId)
          .maybeSingle<PlatformConnectionRecord>();
        if (row) {
          const billingResult = await evaluateBillingReadiness(
            row,
            supabaseAdmin,
          );
          for (const connectionId of upsertedIds) {
            await persistBillingReadiness(
              supabaseAdmin,
              connectionId,
              billingResult,
            );
          }
        }
      }

      return redirectWithStatus(req, "success", platform);
    }

    if (platform === "tiktok_ads" && accessToken) {
      const advertiserConnections = await fetchTikTokAdvertiserConnections(
        accessToken,
        oauthConfig.clientId,
        oauthConfig.clientSecret,
        tiktokAdvertiserIdsFromToken,
      );

      const tiktokConnections = advertiserConnections.length > 0
        ? advertiserConnections
        : providerAccountId && /^\d+$/.test(providerAccountId)
        ? [{
          providerAccountId:
            providerAccountId,
          accountId: providerAccountId,
          accountName: fallbackAccountName,
          accountAvatarUrl: accountAvatarUrl,
        }]
        : [];

      if (tiktokConnections.length === 0) {
        throw new Error(
          "TikTok OAuth did not return any accessible advertiser accounts. Reconnect after selecting advertiser access in TikTok Ads Manager.",
        );
      }
      accessibleAccountsCount = tiktokConnections.length;

      const defaultAccountId = (
        providerAccountId && tiktokConnections.some((connection) =>
            connection.accountId === providerAccountId
          )
          ? providerAccountId
          : tiktokConnections[0]?.accountId
      ) ?? null;

      const upsertedIds: string[] = [];
      for (const connection of tiktokConnections) {
        let { data: existingConnection, error: existingConnectionError } =
          await supabaseAdmin
            .from("user_platform_connections")
            .select("id")
            .eq("user_id", decoded.userId)
            .eq("platform", platform)
            .eq("account_id", connection.accountId)
            .maybeSingle();

        if (existingConnectionError) {
          throw existingConnectionError;
        }

        if (!existingConnection?.id && connection.providerAccountId) {
          const {
            data: legacyConnection,
            error: legacyConnectionError,
          } = await supabaseAdmin
            .from("user_platform_connections")
            .select("id")
            .eq("user_id", decoded.userId)
            .eq("platform", platform)
            .eq("provider_account_id", connection.providerAccountId)
            .maybeSingle();
          if (legacyConnectionError) {
            throw legacyConnectionError;
          }
          if (legacyConnection?.id) {
            const { error: migrateLegacyError } = await supabaseAdmin
              .from("user_platform_connections")
              .update({
                account_id: connection.accountId,
                provider_account_id: null,
              })
              .eq("id", legacyConnection.id);
            if (migrateLegacyError) {
              throw migrateLegacyError;
            }
            existingConnection = { id: legacyConnection.id };
          }
        }

        const isDefaultConnection = shouldSetDefault &&
          defaultAccountId === connection.accountId;

        if (existingConnection?.id) {
          const updatePayload: Record<string, unknown> = {
            status: "connected",
            account_id: connection.accountId,
            provider_account_id: null,
            account_name: connection.accountName,
            account_full_name: connection.accountName,
            account_avatar_url: connection.accountAvatarUrl ?? accountAvatarUrl,
            access_token: accessToken,
            refresh_token: refreshToken,
            token_expires_at: tokenExpiresAt,
            last_validated_at: nowIso,
            last_error: null,
            ...buildReadinessSnapshot(),
          };
          if (shouldSetDefault) {
            updatePayload.is_default = isDefaultConnection;
          }

          const { error } = await supabaseAdmin
            .from("user_platform_connections")
            .update(updatePayload)
            .eq("id", existingConnection.id);
          if (error) throw error;
          upsertedIds.push(existingConnection.id);
        } else {
          const { data: inserted, error } = await supabaseAdmin
            .from("user_platform_connections")
            .insert({
              user_id: decoded.userId,
              platform,
              status: "connected",
              is_default: isDefaultConnection,
              provider_account_id: null,
              account_id: connection.accountId,
              account_name: connection.accountName,
              account_full_name: connection.accountName,
              account_avatar_url: connection.accountAvatarUrl ?? accountAvatarUrl,
              access_token: accessToken,
              refresh_token: refreshToken,
              token_expires_at: tokenExpiresAt,
              last_validated_at: nowIso,
              last_error: null,
              ...buildReadinessSnapshot(),
            })
            .select("id")
            .single<{ id: string }>();
          if (error) throw error;
          if (inserted?.id) {
            upsertedIds.push(inserted.id);
          }
        }
      }

      for (const connectionId of upsertedIds) {
        const { data: row } = await supabaseAdmin
          .from("user_platform_connections")
          .select("id,user_id,platform,account_id,access_token,status")
          .eq("id", connectionId)
          .maybeSingle<PlatformConnectionRecord>();
        if (!row) continue;
        const billingResult = await evaluateBillingReadiness(row, supabaseAdmin);
        await persistBillingReadiness(supabaseAdmin, connectionId, billingResult);
      }

      return redirectWithStatus(req, "success", platform);
    }

    if (providerAccountId) {
      if (accessibleAccountsCount == null) {
        accessibleAccountsCount = 1;
      }
      const { data: existingConnection, error: existingConnectionError } =
        await supabaseAdmin
          .from("user_platform_connections")
          .select("id, account_id, refresh_token")
          .eq("user_id", decoded.userId)
          .eq("platform", platform)
          .eq("provider_account_id", providerAccountId)
          .maybeSingle();

      if (existingConnectionError) {
        throw existingConnectionError;
      }

      if (existingConnection?.id) {
        const existingConnectionAccountId =
          (existingConnection as { account_id?: string | null }).account_id
            ?.toString()
            ?.trim() ?? "";
        const existingConnectionRefreshToken =
          typeof (existingConnection as { refresh_token?: string | null })
                .refresh_token === "string"
            ? (
              existingConnection as { refresh_token?: string | null }
            ).refresh_token?.trim() ?? ""
            : "";
        const resolvedRefreshToken = isGoogleFamilyPlatform
          ? refreshToken || existingConnectionRefreshToken ||
            existingDefaultRefreshToken || null
          : refreshToken;
        const preserveExistingAccountId =
          platform !== "google_ads" && platform !== "youtube_ads";
        const isMetaPlatform = platform === "facebook_ads" ||
          platform === "instagram_ads";
        const { error } = await supabaseAdmin
          .from("user_platform_connections")
          .update({
            status: "connected",
            is_default: shouldSetDefault,
            account_id: preserveExistingAccountId
              ? existingConnectionAccountId || fallbackAccountId
              : fallbackAccountId,
            account_name: fallbackAccountName,
            account_full_name: accountFullName,
            account_avatar_url: accountAvatarUrl,
            access_token: accessToken,
            refresh_token: resolvedRefreshToken,
            token_expires_at: tokenExpiresAt,
            last_validated_at: nowIso,
            last_error: null,
            ...(isMetaPlatform
              ? {
                page_id: platform === "facebook_ads" ? providerAccountId : null,
                instagram_actor_id: platform === "instagram_ads"
                  ? providerAccountId
                  : null,
              }
              : {}),
            ...buildReadinessSnapshot(),
          })
          .eq("id", existingConnection.id);
        upsertError = error;
        upsertedConnectionId = existingConnection.id;
      } else {
        const resolvedRefreshToken = isGoogleFamilyPlatform
          ? refreshToken || existingDefaultRefreshToken || null
          : refreshToken;
        const isMetaPlatform = platform === "facebook_ads" ||
          platform === "instagram_ads";
        const { data: inserted, error } = await supabaseAdmin
          .from("user_platform_connections")
          .insert({
            user_id: decoded.userId,
            platform,
            status: "connected",
            is_default: shouldSetDefault,
            provider_account_id: providerAccountId,
            account_id: fallbackAccountId,
            ...(isMetaPlatform
              ? {
                page_id: platform === "facebook_ads" ? providerAccountId : null,
                instagram_actor_id: platform === "instagram_ads"
                  ? providerAccountId
                  : null,
              }
              : {}),
            account_name: fallbackAccountName,
            account_full_name: accountFullName,
            account_avatar_url: accountAvatarUrl,
            access_token: accessToken,
            refresh_token: resolvedRefreshToken,
            token_expires_at: tokenExpiresAt,
            last_validated_at: nowIso,
            last_error: null,
            ...buildReadinessSnapshot(),
          })
          .select("id")
          .single<{ id: string }>();
        upsertError = error;
        upsertedConnectionId = inserted?.id ?? null;
      }
    } else {
      if (accessibleAccountsCount == null) {
        accessibleAccountsCount = 0;
      }
      const resolvedRefreshToken = isGoogleFamilyPlatform
        ? refreshToken || existingDefaultRefreshToken || null
        : refreshToken;
      const isMetaPlatform = platform === "facebook_ads" ||
        platform === "instagram_ads";
      const { data: inserted, error } = await supabaseAdmin
        .from("user_platform_connections")
        .insert({
          user_id: decoded.userId,
          platform,
          status: "connected",
          is_default: shouldSetDefault,
          provider_account_id: null,
          ...(isMetaPlatform
            ? { page_id: null, instagram_actor_id: null }
            : {}),
          account_id: fallbackAccountId,
          account_name: fallbackAccountName,
          account_full_name: accountFullName,
          account_avatar_url: accountAvatarUrl,
          access_token: accessToken,
          refresh_token: resolvedRefreshToken,
          token_expires_at: tokenExpiresAt,
          last_validated_at: nowIso,
          last_error: null,
          ...buildReadinessSnapshot(),
        })
        .select("id")
        .single<{ id: string }>();
      upsertError = error;
      upsertedConnectionId = inserted?.id ?? null;
    }

    if (upsertError) {
      throw upsertError;
    }

    if (upsertedConnectionId) {
      const { data: row } = await supabaseAdmin
        .from("user_platform_connections")
        .select("id,user_id,platform,account_id,access_token,status")
        .eq("id", upsertedConnectionId)
        .maybeSingle<PlatformConnectionRecord>();
      if (row) {
        const billingResult = await evaluateBillingReadiness(
          row,
          supabaseAdmin,
        );
        await persistBillingReadiness(
          supabaseAdmin,
          upsertedConnectionId,
          billingResult,
        );
      }
    }

    return redirectWithStatus(req, "success", platform, undefined, target);
  } catch (error) {
    const reason = toErrorMessage(error);
    logger.error("social-connect-callback failed", { platform, reason });

    if (target !== "platform_config") {
      await supabaseAdmin
        .from("user_platform_connections")
        .insert({
          user_id: decoded.userId,
          platform,
          status: "error",
          is_default: false,
          account_id: `error-${crypto.randomUUID()}`,
          account_name: `${platformFriendlyName(platform)} Account`,
          account_full_name: null,
          account_avatar_url: null,
          last_error: reason,
          auth_capabilities: authCapabilities,
          accessible_accounts_count: accessibleAccountsCount,
          last_verified_scope_set: verifiedScopeSet,
        });
    }

    return redirectWithStatus(req, "error", platform, "callback_failed", target);
  }
});
