import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { ensureInternalCallHeaders } from "../_shared/internal-call.ts";
import {
  isPublishingPlatform,
  type PublishingPlatform,
} from "../_shared/social-connections.ts";

type DiagnosticsRequest = {
  adId?: string;
  platforms?: string[];
  lookbackHours?: number;
  replayPreflight?: boolean;
};

type PublicationRow = {
  id: string;
  ad_id: string;
  platform: string;
  status: string;
  error_message: string | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
  created_at: string | null;
};

type PreflightReplay = {
  success: boolean;
  checks?: Array<{
    platform: PublishingPlatform;
    passed: boolean;
    selectedConnectionId: string | null;
    issues: Array<Record<string, unknown>>;
  }>;
  blockingIssues?: Array<Record<string, unknown>>;
  error?: string;
};

const jsonResponse = (
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const parseLookbackHours = (value: unknown): number => {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
    ? Number(value)
    : Number.NaN;
  if (!Number.isFinite(parsed)) return 24;
  return Math.min(168, Math.max(1, Math.floor(parsed)));
};

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const getNestedString = (
  record: Record<string, unknown> | null,
  keys: string[],
): string | null => {
  if (!record) return null;
  let current: unknown = record;
  for (const key of keys) {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return null;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" && current.trim().length > 0
    ? current.trim()
    : null;
};

const normalizePlatforms = (value: unknown): PublishingPlatform[] => {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value.filter((item): item is PublishingPlatform =>
        typeof item === "string" && isPublishingPlatform(item)
      ),
    ),
  );
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" }, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse(500, { error: "Service misconfigured" }, corsHeaders);
  }

  let body: DiagnosticsRequest = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { error: "Invalid JSON payload" }, corsHeaders);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader) {
    return jsonResponse(401, { error: "Missing Authorization header" }, corsHeaders);
  }
  const callerToken = authHeader.replace(/^Bearer\s+/i, "");
  const isServiceRoleCaller = callerToken === serviceRoleKey;

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  if (!isServiceRoleCaller) {
    const supabaseUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userRes, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !userRes?.user) {
      return jsonResponse(401, { error: "Unauthorized" }, corsHeaders);
    }
    const { data: roleData, error: roleErr } = await supabaseUser.rpc(
      "get_current_user_role",
    );
    if (roleErr) {
      logger.error("platform-publish-diagnostics role check failed", roleErr);
      return jsonResponse(403, { error: "Role check failed" }, corsHeaders);
    }
    const role = typeof roleData === "string" ? roleData : null;
    if (role !== "admin" && role !== "sub_admin") {
      return jsonResponse(403, { error: "Forbidden" }, corsHeaders);
    }
  }

  const lookbackHours = parseLookbackHours(body.lookbackHours);
  const lookbackStartIso = new Date(Date.now() - lookbackHours * 60 * 60 * 1000)
    .toISOString();
  const requestedAdId = body.adId?.trim() || null;
  const requestedPlatforms = normalizePlatforms(body.platforms);

  let publicationsQuery = supabaseAdmin
    .from("ad_platform_publications")
    .select(
      "id, ad_id, platform, status, error_message, metadata, updated_at, created_at",
    )
    .order("updated_at", { ascending: false })
    .limit(200);

  if (requestedAdId) {
    publicationsQuery = publicationsQuery.eq("ad_id", requestedAdId);
  } else {
    publicationsQuery = publicationsQuery
      .eq("status", "failed")
      .gte("updated_at", lookbackStartIso);
  }

  const {
    data: initialPublications,
    error: initialPublicationsError,
  } = await publicationsQuery;
  if (initialPublicationsError) {
    logger.error(
      "platform-publish-diagnostics failed to load publication rows",
      initialPublicationsError,
    );
    return jsonResponse(
      500,
      { error: "Failed to load publication records" },
      corsHeaders,
    );
  }

  const initialRows = (initialPublications ?? []) as PublicationRow[];
  if (initialRows.length === 0) {
    return jsonResponse(
      404,
      { error: "No publication records found for diagnostics target" },
      corsHeaders,
    );
  }

  const targetAdId = requestedAdId ?? initialRows[0].ad_id;
  const {
    data: adScopedRowsRaw,
    error: adScopedRowsError,
  } = await supabaseAdmin
    .from("ad_platform_publications")
    .select(
      "id, ad_id, platform, status, error_message, metadata, updated_at, created_at",
    )
    .eq("ad_id", targetAdId)
    .order("updated_at", { ascending: false })
    .limit(200);

  if (adScopedRowsError) {
    logger.error("platform-publish-diagnostics ad-scoped load failed", adScopedRowsError);
    return jsonResponse(
      500,
      { error: "Failed to load ad-scoped publication records" },
      corsHeaders,
    );
  }

  const adScopedRows = (adScopedRowsRaw ?? []) as PublicationRow[];
  if (adScopedRows.length === 0) {
    return jsonResponse(
      404,
      { error: "No publications exist for the resolved ad id" },
      corsHeaders,
    );
  }

  const targetPlatforms = requestedPlatforms.length > 0
    ? requestedPlatforms
    : Array.from(
      new Set(
        adScopedRows
          .map((row) => row.platform)
          .filter((platform): platform is PublishingPlatform =>
            isPublishingPlatform(platform)
          ),
      ),
    );

  const selectedConnectionIds: Partial<Record<PublishingPlatform, string>> = {};
  for (const row of adScopedRows) {
    if (!isPublishingPlatform(row.platform)) continue;
    if (selectedConnectionIds[row.platform]) continue;
    const metadata = asRecord(row.metadata);
    const selectedConnectionId = getNestedString(
      metadata,
      ["selected_connection_id"],
    ) ??
      getNestedString(
        metadata,
        ["preflight_snapshot", "selected_connection_id"],
      );
    if (selectedConnectionId) {
      selectedConnectionIds[row.platform] = selectedConnectionId;
    }
  }

  const { data: adRow, error: adRowError } = await supabaseAdmin
    .from("ads")
    .select("id, user_id")
    .eq("id", targetAdId)
    .maybeSingle<{ id: string; user_id: string }>();

  if (adRowError || !adRow) {
    logger.error("platform-publish-diagnostics failed to resolve ad owner", adRowError);
    return jsonResponse(404, { error: "Ad not found" }, corsHeaders);
  }

  let preflightReplay: PreflightReplay | null = null;
  if (body.replayPreflight !== false && targetPlatforms.length > 0) {
    const replayHeaders = ensureInternalCallHeaders({
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
    });
    const replayResponse = await fetch(
      `${supabaseUrl}/functions/v1/platform-publish-preflight`,
      {
        method: "POST",
        headers: replayHeaders,
        body: JSON.stringify({
          adId: targetAdId,
          userId: adRow.user_id,
          platforms: targetPlatforms,
          platformConnectionIds: selectedConnectionIds,
        }),
      },
    );

    if (!replayResponse.ok) {
      const responseText = await replayResponse.text();
      preflightReplay = {
        success: false,
        error:
          `Preflight replay failed (${replayResponse.status}): ${responseText}`,
      };
    } else {
      preflightReplay = await replayResponse.json() as PreflightReplay;
    }
  }

  const latestByPlatform = targetPlatforms.map((platform) => {
    const row = adScopedRows.find((entry) => entry.platform === platform);
    const metadata = asRecord(row?.metadata);
    return {
      platform,
      publicationId: row?.id ?? null,
      status: row?.status ?? null,
      updatedAt: row?.updated_at ?? row?.created_at ?? null,
      errorMessage: row?.error_message ?? null,
      errorClass: getNestedString(metadata, ["error_class"]),
      errorCode: getNestedString(metadata, ["error_code"]),
      providerRequestId: getNestedString(metadata, ["provider_request_id"]),
      selectedConnectionId: selectedConnectionIds[platform] ?? null,
    };
  });

  const failingChecks = preflightReplay?.blockingIssues ?? [];
  return jsonResponse(
    200,
    {
      success: true,
      target: {
        adId: targetAdId,
        userId: adRow.user_id,
        platforms: targetPlatforms,
        lookbackHours,
      },
      selectedConnectionIds,
      latestByPlatform,
      publications: adScopedRows,
      preflightReplay,
      failingChecks,
    },
    corsHeaders,
  );
});
