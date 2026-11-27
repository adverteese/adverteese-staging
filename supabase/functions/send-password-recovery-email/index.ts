import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import recoveryTemplate from "../email-templates/password-recovery.ts";
import { checkRateLimit, resetRateLimit } from "../_shared/rate-limit.ts";

interface RecoveryEmailRequest {
  email: string;
  first_name?: string;
  last_name?: string;
  redirectTo?: string;
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (!resend) {
    return new Response(
      JSON.stringify({ error: "Email service not configured" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  try {
    const body: RecoveryEmailRequest = await req.json();
    const email = (body.email || "").trim();
    const first_name = (body.first_name || "").trim();
    const last_name = (body.last_name || "").trim();
    const redirectTo = (body.redirectTo || "").trim();

    if (!email) {
      return new Response(JSON.stringify({ error: "Email is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const rate = await checkRateLimit(
      req,
      "password-recovery",
      3,
      15 * 60 * 1000,
    );
    if (!rate.allowed) {
      return new Response(JSON.stringify({ error: rate.message }), {
        status: 429,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const { data, error: linkError } = await supabase.auth.admin.generateLink({
      type: "recovery",
      email,
      options: redirectTo ? { redirectTo } : undefined,
    });

    if (linkError || !data) {
      logger.error("Failed to generate recovery link", linkError);
      return new Response(
        JSON.stringify({
          error: linkError?.message || "Failed to generate recovery link",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    const recoveryUrl = data.properties?.action_link ||
      data.properties?.recovery_url ||
      data.properties?.confirmation_url ||
      "";
    const recoveryCode = data.properties?.email_otp || "";

    const html = renderEmail(
      "Reset your Adverteese password",
      recoveryTemplate
        .replace("{{first_name}}", first_name)
        .replace("{{last_name}}", last_name)
        .replace(/\{\{recovery_url\}\}/g, recoveryUrl)
        .replace("{{recovery_code}}", recoveryCode),
    );

    await resend.emails.send({
      from: "Adverteese <noreply@adverteese.com>",
      to: [email],
      subject: "Reset your Adverteese password",
      html,
    });

    await resetRateLimit(req, "password-recovery");
    return new Response(
      JSON.stringify({
        success: true,
        message: "Password recovery email queued for delivery",
      }),
      { headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  } catch (error: unknown) {
    logger.error("Error in send-password-recovery-email function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
