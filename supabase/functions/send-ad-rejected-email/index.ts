import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import adRejectedTemplate from "../email-templates/ad-rejected.ts";

interface RejectionEmailRequest {
  user_id: string;
  ad_title: string;
  rejection_reason?: string | null;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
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

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const { user_id, ad_title, rejection_reason }: RejectionEmailRequest =
      await req.json();

    const { data: profile, error: profileError } = await supabaseClient
      .from("profiles")
      .select("email, first_name")
      .eq("user_id", user_id)
      .single();

    if (profileError) {
      logger.error("Error fetching profile:", profileError);
      throw new Error("Profile not found");
    }

    const trimmedReason = typeof rejection_reason === "string"
      ? rejection_reason.trim()
      : "";
    const reasonBlock = trimmedReason
      ? `<p style="color: #555;">Reason given: <strong style="color: #333;">${trimmedReason}</strong></p>`
      : "";

    const body = adRejectedTemplate
      .replace("{{first_name}}", profile.first_name)
      .replace("{{ad_title}}", ad_title)
      .replace("{{reason_block}}", reasonBlock);

    const html = renderEmail("Your Ad Needs Attention", body);

    await resend.emails.send({
      from: "Adverteese <noreply@adverteese.com>",
      to: [profile.email],
      subject: `Your ad "${ad_title}" was not approved`,
      html,
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: "Rejection email queued for delivery",
      }),
      { headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  } catch (error: unknown) {
    logger.error("Error in send-ad-rejected-email function:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
