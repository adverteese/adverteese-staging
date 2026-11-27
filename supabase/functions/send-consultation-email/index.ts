import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { verifyCaptcha } from "../_shared/hcaptcha.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import consultationTemplate from "../email-templates/consultation.ts";

interface ConsultationRequest {
  name: string;
  email: string;
  budget: string;
  message: string;
  userId?: string | null;
  captchaToken: string;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
  if (!resend) {
    return new Response(
      JSON.stringify({ error: "Missing RESEND_API_KEY environment variable" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  try {
    const { name, email, budget, message, userId, captchaToken }:
      ConsultationRequest = await req.json();

    if (!captchaToken || !(await verifyCaptcha(captchaToken))) {
      return new Response(JSON.stringify({ error: "Invalid captcha" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    logger.info("Processing consultation request:", {
      name,
      email,
      budget,
      userId,
    });

    const body = consultationTemplate
      .replace("{{name}}", name)
      .replace("{{email}}", email)
      .replace(
        "{{userIdBlock}}",
        userId ? `<p><strong>User ID:</strong> ${userId}</p>` : "",
      )
      .replace("{{budget}}", budget)
      .replace("{{message}}", message);

    const html = renderEmail(
      "New Consultation Request",
      body,
      "This email was sent from the Adverteese consultation form",
    );

    const emailResponse = await resend.emails.send({
      from: "Adverteese Consultation <noreply@adverteese.com>",
      to: ["admin@adverteese.com"],
      reply_to: email,
      subject: "New Consultation Request",
      html,
    });

    logger.info("Consultation email sent successfully:", emailResponse);

    return new Response(
      JSON.stringify({
        success: true,
        message: "Consultation request sent",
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
    logger.error("Error in send-consultation-email function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({
        error: "Failed to send consultation request.",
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
