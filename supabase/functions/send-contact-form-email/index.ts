import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { verifyCaptcha } from "../_shared/hcaptcha.ts";

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import contactFormTemplate from "../email-templates/contact-form.ts";

interface ContactFormRequest {
  name: string;
  email: string;
  subject: string;
  message: string;
  captchaToken: string;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
  // Note: CSRF validation is intentionally not enforced for this public
  // contact form endpoint due to third-party cookie restrictions in modern
  // browsers. Protection is provided via strict CORS allowlist and hCaptcha.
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
    const { name, email, subject, message, captchaToken }: ContactFormRequest =
      await req.json();

    if (!captchaToken || !(await verifyCaptcha(captchaToken))) {
      return new Response(JSON.stringify({ error: "Invalid captcha" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    logger.info("Processing contact form submission:", {
      name,
      email,
      subject,
    });

    const body = contactFormTemplate
      .replaceAll("{{name}}", name)
      .replace("{{email}}", email)
      .replace("{{subject}}", subject)
      .replace("{{message}}", message);

    const html = renderEmail(
      "New Contact Form Submission",
      body,
      "This email was sent from the Adverteese.com contact form",
    );

    const emailResponse = await resend.emails.send({
      from: "Adverteese Contact <noreply@adverteese.com>",
      to: ["admin@adverteese.com"],
      reply_to: email,
      subject: `Contact Form: ${subject}`,
      html,
    });

    logger.info("Contact form email sent successfully:", emailResponse);

    return new Response(
      JSON.stringify({
        success: true,
        message: "Message sent successfully! We'll get back to you soon.",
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
    logger.error("Error in send-contact-form-email function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({
        error:
          "Failed to send message. Please try again or contact us directly.",
        details: message,
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
      },
    );
  }
};

serve(handler);
