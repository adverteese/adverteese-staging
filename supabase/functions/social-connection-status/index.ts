import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import logger from "../_shared/logger.ts";
import {
  SUPPORTED_PUBLISHING_PLATFORMS,
} from "../_shared/social-connections.ts";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST" && req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

  if (!supabaseUrl || !anonKey) {
    return new Response(JSON.stringify({ error: "Service misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const billingSelect =
    "id, platform, status, is_default, account_id, provider_account_id, page_id, instagram_actor_id, account_name, account_full_name, account_avatar_url, last_validated_at, last_error, billing_status, billing_checked_at, billing_message, billing_evidence, auth_capabilities, accessible_accounts_count, last_verified_scope_set";
  const legacySelect =
    "id, platform, status, is_default, account_id, provider_account_id, page_id, instagram_actor_id, account_name, account_full_name, account_avatar_url, last_validated_at, last_error";

  const fetchConnections = async (selectColumns: string) =>
    await supabase
      .from("user_platform_connections")
      .select(selectColumns)
      .eq("user_id", user.id)
      .neq("status", "revoked");

  const isMissingBillingColumnError = (error: unknown): boolean => {
    if (!error || typeof error !== "object") return false;
    const maybeCode = "code" in error ? String(error.code ?? "") : "";
    const maybeMessage = "message" in error ? String(error.message ?? "") : "";
    if (maybeCode === "42703") return true;
    return /billing_status|billing_checked_at|billing_message|billing_evidence|auth_capabilities|accessible_accounts_count|last_verified_scope_set|page_id|instagram_actor_id/i
      .test(maybeMessage);
  };

  let { data, error } = await fetchConnections(billingSelect);
  if (error && isMissingBillingColumnError(error)) {
    logger.warn(
      "social-connection-status missing billing columns; falling back to legacy select",
      { userId: user.id, code: (error as { code?: string }).code },
    );
    const fallback = await fetchConnections(legacySelect);
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    logger.error("social-connection-status failed to load connections", error);
    return new Response(
      JSON.stringify({ error: "Unable to load connection status" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const grouped = new Map<string, {
    platform: string;
    accounts: Array<{
      id: string;
      status: string;
      isDefault: boolean;
      accountId: string | null;
      accountName: string | null;
      providerAccountId: string | null;
      pageId: string | null;
      instagramActorId: string | null;
      accountFullName: string | null;
      accountAvatarUrl: string | null;
      lastValidatedAt: string | null;
      lastError: string | null;
      billingStatus: string | null;
      billingCheckedAt: string | null;
      billingMessage: string | null;
      billingEvidence: Record<string, unknown> | null;
    }>;
    defaultConnectionId: string | null;
  }>();

  for (const platform of SUPPORTED_PUBLISHING_PLATFORMS) {
    grouped.set(platform, {
      platform,
      accounts: [],
      defaultConnectionId: null,
    });
  }

  const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
  const asOptionalString = (value: unknown): string | null =>
    typeof value === "string" && value.trim().length > 0 ? value : null;
  const resolvePageId = (row: Record<string, unknown>): string | null => {
    const explicit = asOptionalString(row.page_id);
    if (explicit) return explicit;
    const platform = typeof row.platform === "string" ? row.platform : "";
    const provider = asOptionalString(row.provider_account_id);
    return platform === "facebook_ads" ? provider : null;
  };
  const resolveInstagramActorId = (row: Record<string, unknown>): string | null => {
    const explicit = asOptionalString(row.instagram_actor_id);
    if (explicit) return explicit;
    const platform = typeof row.platform === "string" ? row.platform : "";
    const provider = asOptionalString(row.provider_account_id);
    return platform === "instagram_ads" ? provider : null;
  };

  for (const row of rows) {
    const platform = typeof row.platform === "string" ? row.platform : "";
    const bucket = grouped.get(platform);
    if (!bucket) continue;
    const account = {
      id: typeof row.id === "string" ? row.id : "",
      status: typeof row.status === "string" ? row.status : "error",
      isDefault: row.is_default === true,
      accountId: typeof row.account_id === "string" ? row.account_id : null,
      providerAccountId: typeof row.provider_account_id === "string"
        ? row.provider_account_id
        : null,
      pageId: resolvePageId(row),
      instagramActorId: resolveInstagramActorId(row),
      accountName: typeof row.account_name === "string" ? row.account_name : null,
      accountFullName: typeof row.account_full_name === "string"
        ? row.account_full_name
        : null,
      accountAvatarUrl: typeof row.account_avatar_url === "string"
        ? row.account_avatar_url
        : null,
      lastValidatedAt: typeof row.last_validated_at === "string"
        ? row.last_validated_at
        : null,
      lastError: typeof row.last_error === "string" ? row.last_error : null,
      billingStatus: typeof row.billing_status === "string"
        ? row.billing_status
        : "unknown",
      billingCheckedAt: typeof row.billing_checked_at === "string"
        ? row.billing_checked_at
        : null,
      billingMessage: typeof row.billing_message === "string"
        ? row.billing_message
        : null,
      billingEvidence:
        row.billing_evidence &&
          typeof row.billing_evidence === "object" &&
          !Array.isArray(row.billing_evidence)
          ? row.billing_evidence as Record<string, unknown>
          : null,
      authCapabilities:
        row.auth_capabilities &&
          typeof row.auth_capabilities === "object" &&
          !Array.isArray(row.auth_capabilities)
          ? row.auth_capabilities as Record<string, unknown>
          : null,
      accessibleAccountsCount:
        typeof row.accessible_accounts_count === "number"
          ? row.accessible_accounts_count
          : null,
      lastVerifiedScopeSet: Array.isArray(row.last_verified_scope_set)
        ? row.last_verified_scope_set
        : [],
    };
    bucket.accounts.push(account);
    if (account.isDefault && account.status === "connected") {
      bucket.defaultConnectionId = account.id;
    }
  }

  const platformGroups = SUPPORTED_PUBLISHING_PLATFORMS.map((platform) =>
    grouped.get(platform)
  ).filter(Boolean);

  const connections = rows.map((row) => ({
    id: typeof row.id === "string" ? row.id : "",
    platform: typeof row.platform === "string" ? row.platform : "",
    status: typeof row.status === "string" ? row.status : "error",
    isDefault: row.is_default === true,
    accountId: typeof row.account_id === "string" ? row.account_id : null,
    providerAccountId: typeof row.provider_account_id === "string"
      ? row.provider_account_id
      : null,
    pageId: resolvePageId(row),
    instagramActorId: resolveInstagramActorId(row),
    accountName: typeof row.account_name === "string" ? row.account_name : null,
    accountFullName: typeof row.account_full_name === "string"
      ? row.account_full_name
      : null,
    accountAvatarUrl: typeof row.account_avatar_url === "string"
      ? row.account_avatar_url
      : null,
    lastValidatedAt: typeof row.last_validated_at === "string"
      ? row.last_validated_at
      : null,
    lastError: typeof row.last_error === "string" ? row.last_error : null,
    billingStatus: typeof row.billing_status === "string"
      ? row.billing_status
      : "unknown",
    billingCheckedAt: typeof row.billing_checked_at === "string"
      ? row.billing_checked_at
      : null,
    billingMessage: typeof row.billing_message === "string"
      ? row.billing_message
      : null,
    billingEvidence:
      row.billing_evidence &&
        typeof row.billing_evidence === "object" &&
        !Array.isArray(row.billing_evidence)
        ? row.billing_evidence as Record<string, unknown>
        : null,
    authCapabilities:
      row.auth_capabilities &&
        typeof row.auth_capabilities === "object" &&
        !Array.isArray(row.auth_capabilities)
        ? row.auth_capabilities as Record<string, unknown>
        : null,
    accessibleAccountsCount:
      typeof row.accessible_accounts_count === "number"
        ? row.accessible_accounts_count
        : null,
    lastVerifiedScopeSet: Array.isArray(row.last_verified_scope_set)
      ? row.last_verified_scope_set
      : [],
  }));

  return new Response(
    JSON.stringify({ success: true, connections, platformGroups }),
    {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
