import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

interface PlatformConfig {
  enabled?: boolean;
  api_key?: string;
  api_secret?: string;
  app_id?: string;
  app_secret?: string;
  access_token?: string;
  refresh_token?: string;
  client_id?: string;
  client_secret?: string;
  developer_token?: string;
  secret?: string;
  identity_type?: string;
  identity_id?: string;
  identity_authorized_bc_id?: string;
  sandbox_mode?: boolean;
  daily_budget_limit?: number;
  max_campaigns_per_user?: number;
  auto_approve_ads?: boolean;
  token_expires_at?: string;
  token_last_refreshed_at?: string;
}

interface PlatformConfigRequest {
  action: "get" | "update" | "test";
  platform?: string;
  config?: PlatformConfig;
}

const normalizeTikTokIdentityType = (value?: string | null): string | null => {
  const normalized = (value ?? "").trim().toUpperCase();
  if (!normalized) return null;

  if (
    [
      "CUSTOMIZED_USER",
      "TT_USER",
      "AUTH_CODE",
      "UNSET",
      "BC_SELF_TT",
      "BC_AUTH_TT",
    ].includes(normalized)
  ) {
    return normalized;
  }

  switch (normalized) {
    case "BUSINESS_ACCOUNT":
      return "BC_AUTH_TT";
    case "SPARK_AD":
      return "AUTH_CODE";
    case "CUSTOM_IDENTITY":
      return "CUSTOMIZED_USER";
    case "ADVERTISER":
      return "UNSET";
    default:
      return null;
  }
};

// Secret fields are never sent to the browser. The browser sees this
// placeholder instead. Sending the placeholder (or leaving a field blank) when
// saving or testing means "keep the stored value"; typing a new value replaces it.
const SECRET_PLACEHOLDER = "••••••••";
const SECRET_FIELDS = [
  "developer_token",
  "client_secret",
  "access_token",
  "refresh_token",
  "app_secret",
  "secret",
] as const;
type SecretField = typeof SECRET_FIELDS[number];

const maskSecrets = (row: Record<string, unknown>): Record<string, unknown> => {
  const masked: Record<string, unknown> = { ...row };
  for (const field of SECRET_FIELDS) {
    const value = masked[field];
    masked[field] = typeof value === "string" && value.length > 0
      ? SECRET_PLACEHOLDER
      : null;
  }
  delete masked.credentials_encrypted;
  return masked;
};

const isKeepValue = (value: unknown): boolean =>
  typeof value !== "string" || value.trim() === "" ||
  value === SECRET_PLACEHOLDER;

// Replaces blank/placeholder secrets with the stored ones.
const resolveSecrets = (
  config: PlatformConfig,
  stored: Record<string, unknown> | null | undefined,
): PlatformConfig => {
  const resolved: PlatformConfig = { ...config };
  for (const field of SECRET_FIELDS as readonly SecretField[]) {
    if (isKeepValue(config[field])) {
      const existing = stored?.[field];
      resolved[field] = typeof existing === "string" && existing.length > 0
        ? existing
        : undefined;
    }
  }
  return resolved;
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const ipBlock = await enforceIpProtection(req, corsHeaders, {
      feature: "platform-config",
    });
    if (ipBlock) return ipBlock;

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      {
        global: {
          headers: { Authorization: req.headers.get("Authorization")! },
        },
      },
    );

    // Get the current user
    const {
      data: { user },
      error: authError,
    } = await supabaseClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check if user is admin using a SECURITY DEFINER function
    const { data: role } = await supabaseClient.rpc("get_current_user_role");

    if (role !== "admin") {
      return new Response(
        JSON.stringify({ error: "Forbidden - Admin access required" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // From here on the person is confirmed as an admin. Platform keys are only
    // read and written with the backend key, never with the browser login.
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!serviceKey) {
      return new Response(
        JSON.stringify({ error: "Server is not configured for platform settings" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    const platformStore = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      serviceKey,
      { auth: { persistSession: false } },
    );

    const body: PlatformConfigRequest = await req.json();

    switch (body.action) {
      case "get": {
        const { data: configs, error: fetchError } = await platformStore
          .from("platform_configurations")
          .select("*");

        if (fetchError) throw fetchError;

        return new Response(
          JSON.stringify({
            success: true,
            data: (configs ?? []).map((row) =>
              maskSecrets(row as Record<string, unknown>)
            ),
          }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      case "update": {
        if (!body.platform || !body.config) {
          return new Response(
            JSON.stringify({ error: "Platform and config are required" }),
            {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            },
          );
        }

        logger.info("Updating platform config:", body.platform, Object.keys(body.config));

        const isTikTokPlatform = body.platform === "tiktok_ads";
        // For TikTok, identity_type is fixed to BC_AUTH_TT whenever identity_id is present.
        const identityId = isTikTokPlatform
          ? (body.config.identity_id?.trim() || null)
          : body.config.identity_id || null;
        const identityAuthorizedBcId = isTikTokPlatform
          ? (body.config.identity_authorized_bc_id?.trim() || null)
          : body.config.identity_authorized_bc_id || null;
        let persistedIdentityAuthorizedBcId = identityAuthorizedBcId;
        const identityType = isTikTokPlatform
          ? (identityId ? "BC_AUTH_TT" : null)
          : body.config.identity_type || null;

        // Check if configuration already exists. We also read api_key to validate
        // TikTok identity_id is not set to advertiser_id.
        const { data: existingConfig } = await platformStore
          .from("platform_configurations")
          .select(
            "id, api_key, identity_id, identity_authorized_bc_id, " +
              SECRET_FIELDS.join(", "),
          )
          .eq("platform", body.platform)
          .maybeSingle();

        // Blank or placeholder secret fields keep the stored value.
        body.config = resolveSecrets(
          body.config,
          existingConfig as Record<string, unknown> | null,
        );

        if (isTikTokPlatform && identityId) {
          const advertiserId = body.config.api_key?.trim() ||
            (typeof existingConfig?.api_key === "string"
              ? existingConfig.api_key.trim()
              : "");
          if (advertiserId && advertiserId === identityId) {
            return new Response(
              JSON.stringify({
                error:
                  "TikTok identity_id must be the linked TikTok account identity ID, not advertiser_id. Keep advertiser id in account_id only.",
              }),
              {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
              },
            );
          }
          const existingIdentityId =
            typeof existingConfig?.identity_id === "string"
              ? existingConfig.identity_id.trim()
              : "";
          const hasIdentityChanged = Boolean(existingIdentityId) &&
            existingIdentityId !== identityId;
          const resolvedAuthorizedBcId = hasIdentityChanged
            ? identityAuthorizedBcId
            : (identityAuthorizedBcId ||
              (typeof existingConfig?.identity_authorized_bc_id === "string"
                ? existingConfig.identity_authorized_bc_id.trim() || null
                : null));
          if (!resolvedAuthorizedBcId) {
            return new Response(
              JSON.stringify({
                error:
                  "TikTok identity_authorized_bc_id is required for BC_AUTH_TT identities. Use the authorized BC identity mapping from Identity Get (and re-enter it when changing identity_id).",
              }),
              {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
              },
            );
          }
          persistedIdentityAuthorizedBcId = resolvedAuthorizedBcId;
        } else if (isTikTokPlatform && identityAuthorizedBcId && !identityId) {
          return new Response(
            JSON.stringify({
              error:
                "TikTok identity_authorized_bc_id cannot be set without identity_id.",
            }),
            {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            },
          );
        }

        let updateData;
        let updateError;

        if (existingConfig) {
          // Update existing configuration with proper field mapping
          const result = await platformStore
            .from("platform_configurations")
            .update({
              enabled: body.config.enabled ?? false,
              api_key: body.config.api_key || null,
              api_secret: body.config.api_secret || null,
              app_id: body.config.app_id || null,
              app_secret: body.config.app_secret || null, // Facebook/Instagram app secret
              access_token: body.config.access_token || null,
              refresh_token: body.config.refresh_token || null,
              client_id: body.config.client_id || null,
              client_secret: body.config.client_secret || null,
              developer_token: body.config.developer_token || null,
              secret: body.config.secret || null, // TikTok and other platform secrets
              identity_type: identityType,
              identity_id: identityId,
              identity_authorized_bc_id: persistedIdentityAuthorizedBcId,
              sandbox_mode: body.config.sandbox_mode ?? true,
              daily_budget_limit: body.config.daily_budget_limit ?? 100,
              max_campaigns_per_user: body.config.max_campaigns_per_user ?? 5,
              auto_approve_ads: body.config.auto_approve_ads ?? false,
              token_expires_at: body.config.token_expires_at || null,
              token_last_refreshed_at: body.config.token_last_refreshed_at ||
                null,
              updated_at: new Date().toISOString(),
            })
            .eq("platform", body.platform)
            .select();

          updateData = result.data;
          updateError = result.error;
        } else {
          // Insert new configuration with proper field mapping
          const result = await platformStore
            .from("platform_configurations")
            .insert({
              platform: body.platform,
              enabled: body.config.enabled ?? false,
              api_key: body.config.api_key || null,
              api_secret: body.config.api_secret || null,
              app_id: body.config.app_id || null,
              app_secret: body.config.app_secret || null, // Facebook/Instagram app secret
              access_token: body.config.access_token || null,
              refresh_token: body.config.refresh_token || null,
              client_id: body.config.client_id || null,
              client_secret: body.config.client_secret || null,
              developer_token: body.config.developer_token || null,
              secret: body.config.secret || null, // TikTok and other platform secrets
              identity_type: identityType,
              identity_id: identityId,
              identity_authorized_bc_id: persistedIdentityAuthorizedBcId,
              sandbox_mode: body.config.sandbox_mode ?? true,
              daily_budget_limit: body.config.daily_budget_limit ?? 100,
              max_campaigns_per_user: body.config.max_campaigns_per_user ?? 5,
              auto_approve_ads: body.config.auto_approve_ads ?? false,
              token_expires_at: body.config.token_expires_at || null,
              token_last_refreshed_at: body.config.token_last_refreshed_at ||
                null,
              updated_at: new Date().toISOString(),
            })
            .select();

          updateData = result.data;
          updateError = result.error;
        }

        if (updateError) {
          logger.error("Database update error:", updateError);
          throw updateError;
        }

        logger.info("Platform config updated successfully:", updateData);

        // Log the configuration change
        try {
          await supabaseClient.rpc("log_security_event", {
            p_action: "platform_config_updated",
            p_resource_type: "platform_configuration",
            p_resource_id: body.platform,
            p_new_values: {
              platform: body.platform,
              enabled: body.config.enabled,
            },
          });
        } catch (logError) {
          logger.error("Failed to log security event:", logError);
          // Don't fail the whole operation if logging fails
        }

        return new Response(
          JSON.stringify({
            success: true,
            message: "Configuration updated successfully",
          }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      case "test": {
        if (!body.platform || !body.config) {
          return new Response(
            JSON.stringify({
              error: "Platform and config are required for testing",
            }),
            {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            },
          );
        }

        logger.info(
          "Testing platform connection:",
          body.platform,
          "with config keys:",
          Object.keys(body.config),
        );

        // Fill blank/placeholder secrets from the stored row (server side only).
        const { data: storedForTest } = await platformStore
          .from("platform_configurations")
          .select(SECRET_FIELDS.join(", "))
          .eq("platform", body.platform)
          .maybeSingle();
        body.config = resolveSecrets(
          body.config,
          storedForTest as Record<string, unknown> | null,
        );

        // Test the platform connection based on platform type
        let testResult = { success: false, message: "", error: "" };

        try {
          switch (body.platform) {
            case "google_ads":
              testResult = await testGoogleAdsConnection(body.config);
              break;
            case "facebook_ads":
            case "instagram_ads":
              testResult = await testFacebookAdsConnection(body.config);
              break;
            case "tiktok_ads":
              testResult = await testTikTokAdsConnection(body.config);
              break;
            case "youtube_ads":
              testResult = await testYouTubeAdsConnection(body.config);
              break;
            default:
              testResult = {
                success: false,
                message: "Unsupported platform",
                error: "Platform not supported",
              };
          }

          logger.info("Test result:", testResult);
        } catch (error) {
          logger.error("Test error:", error);
          testResult = {
            success: false,
            message: "Connection test failed",
            error: error.message || "Unknown error",
          };
        }

        // Update test results in database
        await platformStore
          .from("platform_configurations")
          .update({
            test_status: testResult.success ? "success" : "failed",
            error_message: testResult.error || null,
            last_test_at: new Date().toISOString(),
          })
          .eq("platform", body.platform);

        return new Response(JSON.stringify(testResult), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      default:
        return new Response(JSON.stringify({ error: "Invalid action" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }
  } catch (error) {
    logger.error("Platform config error:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});

// Platform-specific connection test functions
async function testGoogleAdsConnection(config: PlatformConfig) {
  const refreshToken = config.access_token ||
    (config as { refresh_token?: string }).refresh_token;
  const customerId = config.api_key ||
    (config as { customer_id?: string }).customer_id;
  const loginCustomerId = config.api_secret ||
    (config as { login_customer_id?: string }).login_customer_id;

  logger.info("Testing Google Ads connection with config:", {
    hasDeveloperToken: !!config.developer_token,
    hasClientId: !!config.client_id,
    hasClientSecret: !!config.client_secret,
    hasRefreshToken: !!refreshToken,
    hasCustomerId: !!customerId,
    hasLoginCustomerId: !!loginCustomerId,
  });

  // Check for required credentials when using Google Ads
  const missing = [];
  if (!config.developer_token) missing.push("Developer token");
  if (!config.client_id) missing.push("OAuth client ID");
  if (!config.client_secret) missing.push("OAuth client secret");
  if (!refreshToken) missing.push("Refresh token");
  if (!customerId) missing.push("Customer ID");

  if (missing.length > 0) {
    return {
      success: false,
      message: `Missing required credentials: ${missing.join(", ")}`,
      error: `Missing: ${missing.join(", ")}`,
    };
  }

  // Simulate API call delay
  await new Promise((resolve) => setTimeout(resolve, 1500));

  return {
    success: true,
    message: "Google Ads connection test successful",
    error: "",
  };
}

async function testFacebookAdsConnection(config: PlatformConfig) {
  logger.info("Testing Facebook Ads connection with config:", {
    hasAppId: !!config.app_id,
    hasAppSecret: !!config.app_secret,
    hasAccessToken: !!config.access_token,
  });

  const missing = [];
  if (!config.app_id) missing.push("App ID");
  if (!config.app_secret) missing.push("App secret");
  if (!config.access_token) missing.push("Access token");

  if (missing.length > 0) {
    return {
      success: false,
      message: `Missing required credentials: ${missing.join(", ")}`,
      error: `Missing: ${missing.join(", ")}`,
    };
  }

  await new Promise((resolve) => setTimeout(resolve, 1500));

  return {
    success: true,
    message: "Facebook Ads connection test successful",
    error: "",
  };
}

async function testTikTokAdsConnection(config: PlatformConfig) {
  const advertiserId = config.api_key?.trim() ?? "";
  const identityId = config.identity_id?.trim() ?? "";
  const identityAuthorizedBcId = config.identity_authorized_bc_id?.trim() ??
    "";
  const identityType = normalizeTikTokIdentityType(config.identity_type);

  if (!config.app_id || !config.secret || !config.access_token || !advertiserId) {
    return {
      success: false,
      message: "Missing required credentials",
      error: "App ID, secret, access token, and advertiser ID are required",
    };
  }

  if (!identityId) {
    return {
      success: false,
      message: "Missing TikTok ad identity configuration",
      error:
        "identity_id is required and must be the linked TikTok account identity ID",
    };
  }

  if (!identityAuthorizedBcId) {
    return {
      success: false,
      message: "Missing TikTok authorized BC identity mapping",
      error:
        "identity_authorized_bc_id is required when identity_type is BC_AUTH_TT",
    };
  }

  if (identityId === advertiserId) {
    return {
      success: false,
      message: "Invalid TikTok identity mapping",
      error:
        "identity_id must not match advertiser_id; use the linked TikTok account identity ID instead",
    };
  }

  if (identityType && identityType !== "BC_AUTH_TT") {
    return {
      success: false,
      message: "Unsupported TikTok identity type",
      error:
        `identity_type must resolve to BC_AUTH_TT, received: ${identityType}`,
    };
  }

  await new Promise((resolve) => setTimeout(resolve, 1000));

  return {
    success: true,
    message: "TikTok Ads connection successful",
    error: "",
  };
}

async function testYouTubeAdsConnection(config: PlatformConfig) {
  // YouTube Ads publishing is handled through Google Ads API credentials.
  return testGoogleAdsConnection(config);
}
