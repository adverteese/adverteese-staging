import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import confirmedTemplate from "../email-templates/email-confirmed.ts";

interface ConfirmedEmailRequest {
  email: string;
  first_name?: string;
  last_name?: string;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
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
    const { email, first_name = "", last_name = "" }: ConfirmedEmailRequest =
      await req.json();

    const body = confirmedTemplate
      .replace("{{first_name}}", first_name)
      .replace("{{last_name}}", last_name);

    const html = renderEmail("Email confirmed", body);

    await resend.emails.send({
      from: "Adverteese <noreply@adverteese.com>",
      to: [email],
      subject: "Email confirmed",
      html,
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: "Confirmation email queued for delivery",
      }),
      { headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  } catch (error: unknown) {
    logger.error("Error in send-confirmed-email function:", error);
    return new Response(JSON.stringify({ error: "Failed to send confirmation email." }), {
      status: 503,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
