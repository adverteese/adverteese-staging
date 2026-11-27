import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { verifyCaptcha } from "../_shared/hcaptcha.ts";
import { validateCsrf } from "../_shared/csrf.ts";

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import adInquiryTemplate from "../email-templates/ad-inquiry.ts";

interface ContactEmailRequest {
  to: string; // recipient user ID
  adTitle: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  content: string;
  captchaToken: string;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const csrfError = validateCsrf(req, corsHeaders);
  if (csrfError) return csrfError;

  if (!resend) {
    logger.error("RESEND_API_KEY is not set");
    return new Response(
      JSON.stringify({ error: "Email service not configured" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  const hcaptchaSecret = Deno.env.get("HCAPTCHA_SECRET_KEY");
  if (!hcaptchaSecret) {
    logger.error("HCAPTCHA_SECRET_KEY is not set");
    return new Response(
      JSON.stringify({ error: "Captcha verification not configured" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const {
      to,
      adTitle,
      senderName,
      senderEmail,
      subject,
      content,
      captchaToken,
    }: ContactEmailRequest = await req.json();

    if (!captchaToken || !(await verifyCaptcha(captchaToken))) {
      return new Response(JSON.stringify({ error: "Invalid captcha" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Get recipient profile with email
    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .select("email, first_name")
      .eq("user_id", to)
      .single();

    if (profileError) {
      logger.error("Error fetching recipient profile:", profileError);
      throw new Error("Recipient not found");
    }

    const body = adInquiryTemplate
      .replace("{{first_name}}", profile.first_name)
      .replace("{{adTitle}}", adTitle)
      .replace("{{senderName}}", senderName)
      .replace("{{senderEmail}}", senderEmail)
      .replace("{{subject}}", subject)
      .replace("{{content}}", content);

    const html = renderEmail("New Message About Your Advertisement", body);

    const emailResponse = await resend.emails.send({
      from: "Adverteese <noreply@adverteese.com>",
      to: [profile.email],
      reply_to: `${senderName} <${senderEmail}>`,
      subject: `New inquiry about your ad: ${adTitle}`,
      html,
    });

    logger.info("Email sent successfully:", emailResponse);

    return new Response(
      JSON.stringify({
        success: true,
        message: "Contact email queued for delivery",
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
      },
    );
  } catch (error: unknown) {
    logger.error("Error in send-contact-email function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders,
      },
    });
  }
};

serve(handler);
