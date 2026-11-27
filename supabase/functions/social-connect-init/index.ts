import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import {
  buildOAuthRedirectUri,
  encodeStateToken,
  getPlatformOAuthConfig,
  isSocialConnectionTarget,
  isPublishingPlatform,
  platformFriendlyName,
} from "../_shared/social-connections.ts";

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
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

  let body: {
    platform?: string;
    setAsDefault?: boolean;
    target?: string;
  } = {};
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!isPublishingPlatform(body.platform)) {
    return new Response(JSON.stringify({ error: "Unsupported platform" }), {
      status: 400,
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

  const mode = Deno.env.get("SOCIAL_CONNECT_MODE") ?? "mock";
  const platform = body.platform;
  const setAsDefault = body.setAsDefault === true;
  const target = isSocialConnectionTarget(body.target)
    ? body.target
    : "user_connection";
  const isPlatformConfigTarget = target === "platform_config";

  if (isPlatformConfigTarget) {
    const { data: role, error: roleError } = await supabase.rpc(
      "get_current_user_role",
    );
    if (roleError || role !== "admin") {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }

  if (mode === "mock") {
    if (isPlatformConfigTarget) {
      const nowIso = new Date().toISOString();
      const oauthConfig = getPlatformOAuthConfig(platform);
      const mockAccessToken = `mock-access-${platform}-${crypto.randomUUID()}`;
      const mockRefreshToken = `mock-refresh-${platform}-${crypto.randomUUID()}`;
      const baseUpdate = {
        enabled: true,
        access_token: mockAccessToken,
        refresh_token: mockRefreshToken,
        token_expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        token_last_refreshed_at: nowIso,
        updated_at: nowIso,
      };

      const mockCustomerId = "1234567890";
      const mockMetaAccountId = "123456789012345";
      const mockMetaPageId = "123456789012345";
      const mockTikTokAdvertiserId = "1234567890123456789";

      const rows = (() => {
        if (platform === "google_ads" || platform === "youtube_ads") {
          return [
            {
              platform: "google_ads",
              ...baseUpdate,
              api_key: mockCustomerId,
              client_id: oauthConfig.clientId ?? null,
              client_secret: oauthConfig.clientSecret ?? null,
            },
            {
              platform: "youtube_ads",
              ...baseUpdate,
              api_key: mockCustomerId,
              client_id: oauthConfig.clientId ?? null,
              client_secret: oauthConfig.clientSecret ?? null,
            },
          ];
        }
        if (platform === "facebook_ads" || platform === "instagram_ads") {
          return [{
            platform,
            ...baseUpdate,
            api_key: mockMetaAccountId,
            api_secret: mockMetaPageId,
          }];
        }
        if (platform === "tiktok_ads") {
          return [{
            platform: "tiktok_ads",
            ...baseUpdate,
            api_key: mockTikTokAdvertiserId,
          }];
        }
        return [{
          platform,
          ...baseUpdate,
        }];
      })();

      // The caller is already confirmed as an admin above. Platform keys are
      // only readable/writable by the backend key, never by a browser login.
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const platformConfigWriter = serviceKey
        ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
        : supabase;
      const { error } = await platformConfigWriter
        .from("platform_configurations")
        .upsert(rows, { onConflict: "platform" });
      if (error) {
        return new Response(
          JSON.stringify({ error: "Unable to save managed platform configuration" }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          connected: true,
          platform,
          mode: "mock",
          target,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const mockProviderAccountId = `mock-${platform}-${crypto.randomUUID()}`;
    const mockPageId = platform === "facebook_ads"
      ? mockProviderAccountId
      : null;
    const mockInstagramActorId = platform === "instagram_ads"
      ? mockProviderAccountId
      : null;
    const { data: profile } = await supabase
      .from("profiles")
      .select("first_name, last_name, avatar_url")
      .eq("user_id", user.id)
      .maybeSingle();

    const fullName = [profile?.first_name, profile?.last_name]
      .map((value) => (typeof value === "string" ? value.trim() : ""))
      .filter(Boolean)
      .join(" ")
      .trim() || null;

    const { data: existingDefault, error: existingDefaultError } = await supabase
      .from("user_platform_connections")
      .select("id")
      .eq("user_id", user.id)
      .eq("platform", platform)
      .eq("status", "connected")
      .eq("is_default", true)
      .maybeSingle();

    if (existingDefaultError) {
      return new Response(
        JSON.stringify({ error: "Unable to resolve default account state" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const shouldBeDefault = setAsDefault || !existingDefault;

    if (shouldBeDefault) {
      await supabase
        .from("user_platform_connections")
        .update({ is_default: false })
        .eq("user_id", user.id)
        .eq("platform", platform)
        .eq("status", "connected");
    }

    const { error } = await supabase.from("user_platform_connections").insert({
      user_id: user.id,
      platform,
      status: "connected",
      is_default: shouldBeDefault,
      provider_account_id: mockProviderAccountId,
      page_id: mockPageId,
      instagram_actor_id: mockInstagramActorId,
      account_id: `mock-${crypto.randomUUID()}`,
      account_name: `${platformFriendlyName(platform)} Account`,
      account_full_name: fullName,
      account_avatar_url:
        typeof profile?.avatar_url === "string" && profile.avatar_url.trim().length > 0
          ? profile.avatar_url.trim()
          : null,
      last_validated_at: new Date().toISOString(),
      last_error: null,
    });

    if (error) {
      return new Response(
        JSON.stringify({ error: "Unable to mark account as connected" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        connected: true,
        platform,
        mode: "mock",
        target,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const oauthConfig = getPlatformOAuthConfig(platform);
  if (!oauthConfig.authUrl || !oauthConfig.clientId) {
    return new Response(
      JSON.stringify({ error: "OAuth is not configured for this platform" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const stateSecret = (
    Deno.env.get("SOCIAL_CONNECT_STATE_SECRET") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    ""
  ).trim();
  if (!stateSecret) {
    return new Response(
      JSON.stringify({ error: "OAuth state secret is not configured" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
  const issuedAt = Date.now();
  const state = await encodeStateToken(
    user.id,
    platform,
    issuedAt,
    stateSecret,
    setAsDefault,
    target,
  );
  const redirectUri = buildOAuthRedirectUri(req);

  const authUrl = new URL(oauthConfig.authUrl);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", oauthConfig.clientId);
  const isGoogleFamilyPlatform = platform === "google_ads" ||
    platform === "youtube_ads";
  if (isGoogleFamilyPlatform) {
    // Ensure Google OAuth returns a refresh token for background API access.
    authUrl.searchParams.set("access_type", "offline");
    authUrl.searchParams.set("include_granted_scopes", "true");
    authUrl.searchParams.set("prompt", "consent");
  }
  if (platform === "tiktok_ads") {
    authUrl.searchParams.set("app_id", oauthConfig.clientId);
  }
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);
  // TikTok Marketing API permissions are configured in the app itself.
  // Passing a custom scope query value here can cause inconsistent OAuth behavior.
  if (oauthConfig.scope && platform !== "tiktok_ads") {
    authUrl.searchParams.set("scope", oauthConfig.scope);
  }

  return new Response(
    JSON.stringify({
      success: true,
      platform,
      authUrl: authUrl.toString(),
      mode: "oauth",
      target,
    }),
    {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
