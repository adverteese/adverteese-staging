import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { TOTP } from "https://esm.sh/otpauth@9.2.2";

interface Verify2FARequest {
  email: string;
  code: string;
  isBackupCode?: boolean;
}

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
);

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const { email, code, isBackupCode = false }: Verify2FARequest = await req
      .json();

    if (!email || !code) {
      throw new Error("Email and code are required");
    }

    // Get user by email
    const { data: userData, error: userError } = await supabase
      .from("profiles")
      .select("user_id, two_factor_enabled")
      .eq("email", email)
      .single();

    if (userError || !userData) {
      throw new Error("User not found");
    }

    if (!userData.two_factor_enabled) {
      throw new Error("2FA is not enabled for this user");
    }

    // Get 2FA data
    const { data: twoFactorData, error: fetchError } = await supabase
      .from("user_two_factor_auth")
      .select("secret, backup_codes, is_enabled")
      .eq("user_id", userData.user_id)
      .single();

    if (fetchError || !twoFactorData || !twoFactorData.is_enabled) {
      throw new Error("2FA not properly configured");
    }

    let isValid = false;

    if (isBackupCode) {
      // Check if it's a valid backup code
      if (
        twoFactorData.backup_codes && twoFactorData.backup_codes.includes(code)
      ) {
        isValid = true;

        // Remove used backup code
        const updatedBackupCodes = twoFactorData.backup_codes.filter((bc) =>
          bc !== code
        );

        const { error: updateError } = await supabase
          .from("user_two_factor_auth")
          .update({ backup_codes: updatedBackupCodes })
          .eq("user_id", userData.user_id);

        if (updateError) {
          logger.error("Error updating backup codes:", updateError);
        }
      }
    } else {
      // Verify TOTP code
      const totp = new TOTP({
        secret: twoFactorData.secret,
      });

      const validationResult = totp.validate({ token: code, window: 1 });
      isValid = validationResult !== null;
    }

    if (!isValid) {
      return new Response(
        JSON.stringify({
          valid: false,
          message: "Invalid verification code",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    return new Response(
      JSON.stringify({
        valid: true,
        userId: userData.user_id,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  } catch (error: unknown) {
    logger.error("Error in verify-2fa function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({
        valid: false,
        error: message,
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }
};

serve(handler);
