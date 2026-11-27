import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import welcomeTemplate from "../email-templates/welcome.ts";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";

const WelcomeEmailSchema = z.object({
  email: z.string().email(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
});

const handler = async (req: Request): Promise<Response> => {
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
    const raw = await req.json();
    const parsed = WelcomeEmailSchema.safeParse(raw);
    if (!parsed.success) {
      const errors = parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));
      return new Response(JSON.stringify({ errors }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    const { email, first_name = "", last_name = "" } = parsed.data;

    const ctaUrl = "https://adverteese.com/dashboard";

    const body = welcomeTemplate
      .replace("{{first_name}}", first_name)
      .replace("{{last_name}}", last_name)
      .replace("{{cta_url}}", ctaUrl);

    const html = renderEmail("Welcome to Adverteese!", body);

    await resend.emails.send({
      from: "Adverteese <noreply@adverteese.com>",
      to: [email],
      subject: "Welcome to Adverteese!",
      html,
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: "Welcome email queued for delivery",
      }),
      { headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  } catch (error: unknown) {
    logger.error("Error in send-welcome-email function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
