import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import verifyTemplate from "../email-templates/verify-account.ts";

interface VerificationEmailRequest {
  email: string;
  first_name?: string;
  last_name?: string;
}

const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  SUPABASE_SERVICE_ROLE_KEY ?? "",
);

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  if (!SUPABASE_SERVICE_ROLE_KEY) {
    logger.error("send-verification-email missing service role key");
    return new Response(
      JSON.stringify({ error: "Email service is temporarily unavailable." }),
      {
        status: 503,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  if (!RESEND_API_KEY) {
    logger.error("send-verification-email missing resend api key");
    return new Response(
      JSON.stringify({ error: "Email service is temporarily unavailable." }),
      {
        status: 503,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  if (!resend) {
    return new Response(
      JSON.stringify({ error: "Email service is temporarily unavailable." }),
      {
        status: 503,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  try {
    const { email, first_name = "", last_name = "" }: VerificationEmailRequest =
      await req.json();

    const { data, error: linkError } = await supabase.auth.admin.generateLink({
      type: "signup",
      email,
    });

    if (linkError || !data) {
      throw linkError || new Error("Failed to generate verification link");
    }

    const verificationUrl = data.properties?.confirmation_url ??
      data.properties?.action_link ?? "";
    const verificationCode = data.properties?.email_otp ?? "";

    const body = verifyTemplate
      .replace("{{first_name}}", first_name)
      .replace("{{last_name}}", last_name)
      .replace("{{verification_url}}", verificationUrl)
      .replace("{{confirmation_url}}", verificationUrl)
      .replace("{{ .ConfirmationURL }}", verificationUrl)
      .replace("{{verification_code}}", verificationCode);

    const html = renderEmail("Verify your Adverteese account", body);

    await resend.emails.send({
      from: "Adverteese <noreply@adverteese.com>",
      to: [email],
      subject: "Verify your Adverteese account",
      html,
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: "Verification email queued for delivery",
      }),
      { headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  } catch (error: unknown) {
    logger.error("Error in send-verification-email function:", error);
    return new Response(JSON.stringify({ error: "Failed to send verification email." }), {
      status: 503,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
