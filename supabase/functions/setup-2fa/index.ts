import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { Secret, TOTP } from "https://esm.sh/otpauth@9.2.2";
import { crypto } from "https://deno.land/std@0.190.0/crypto/mod.ts";

interface Setup2FARequest {
  action: "generate" | "verify" | "enable" | "disable";
  code?: string;
}

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
);

function generateBackupCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const code = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .substring(0, 8)
      .match(/.{1,4}/g)!
      .join("-");
    codes.push(code);
  }
  return codes;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      throw new Error("No authorization header");
    }

    // Get user from JWT
    const jwt = authHeader.replace("Bearer ", "");
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser(jwt);

    if (userError || !user) {
      throw new Error("Invalid authorization");
    }

    const { action, code }: Setup2FARequest = await req.json();

    switch (action) {
      case "generate": {
        // Generate new secret
        const secret = new Secret();
        const totp = new TOTP({
          issuer: "Adverteese",
          label: user.email,
          algorithm: "SHA1",
          digits: 6,
          period: 30,
          secret: secret,
        });

        // Store secret temporarily (not enabled yet)
        const { error: upsertError } = await supabase.from(
          "user_two_factor_auth",
        ).upsert(
          {
            user_id: user.id,
            secret: secret.base32,
            is_enabled: false,
            backup_codes: [],
          },
          { onConflict: "user_id" },
        );

        if (upsertError) {
          logger.error("Error storing 2FA secret:", upsertError);
          throw new Error("Failed to generate 2FA setup");
        }

        return new Response(
          JSON.stringify({
            secret: secret.base32,
            qrcode: totp.toString(),
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          },
        );
      }

      case "verify": {
        if (!code) {
          throw new Error("Verification code required");
        }

        // Get current secret
        const { data: twoFactorData, error: fetchError } = await supabase
          .from("user_two_factor_auth")
          .select("secret")
          .eq("user_id", user.id)
          .single();

        if (fetchError || !twoFactorData) {
          throw new Error("No 2FA setup found");
        }

        // Verify code
        const totp = new TOTP({
          secret: twoFactorData.secret,
        });

        const isValid = totp.validate({ token: code, window: 1 });

        if (isValid === null) {
          return new Response(JSON.stringify({ valid: false }), {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }

        return new Response(JSON.stringify({ valid: true }), {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      case "enable": {
        if (!code) {
          throw new Error("Verification code required");
        }

        // Get current secret
        const { data: twoFactorData, error: fetchError } = await supabase
          .from("user_two_factor_auth")
          .select("secret")
          .eq("user_id", user.id)
          .single();

        if (fetchError || !twoFactorData) {
          throw new Error("No 2FA setup found");
        }

        // Verify code before enabling
        const totp = new TOTP({
          secret: twoFactorData.secret,
        });

        const isValid = totp.validate({ token: code, window: 1 });

        if (isValid === null) {
          throw new Error("Invalid verification code");
        }

        // Generate backup codes
        const backupCodes = generateBackupCodes();

        // Enable 2FA
        const { error: enableError } = await supabase
          .from("user_two_factor_auth")
          .update({
            is_enabled: true,
            backup_codes: backupCodes,
          })
          .eq("user_id", user.id);

        if (enableError) {
          logger.error("Error enabling 2FA:", enableError);
          throw new Error("Failed to enable 2FA");
        }

        // Update profile
        const { error: profileError } = await supabase
          .from("profiles")
          .update({ two_factor_enabled: true })
          .eq("user_id", user.id);

        if (profileError) {
          logger.error("Error updating profile:", profileError);
        }

        return new Response(
          JSON.stringify({
            success: true,
            backupCodes: backupCodes,
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          },
        );
      }

      case "disable": {
        // Disable 2FA
        const { error: disableError } = await supabase
          .from("user_two_factor_auth")
          .update({
            is_enabled: false,
            backup_codes: [],
          })
          .eq("user_id", user.id);

        if (disableError) {
          logger.error("Error disabling 2FA:", disableError);
          throw new Error("Failed to disable 2FA");
        }

        // Update profile
        const { error: profileError } = await supabase
          .from("profiles")
          .update({ two_factor_enabled: false })
          .eq("user_id", user.id);

        if (profileError) {
          logger.error("Error updating profile:", profileError);
        }

        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      default:
        throw new Error("Invalid action");
    }
  } catch (error: unknown) {
    logger.error("Error in setup-2fa function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
