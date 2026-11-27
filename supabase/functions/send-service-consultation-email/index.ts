import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { verifyCaptcha } from "../_shared/hcaptcha.ts";

interface ConsultationRequest {
  name: string;
  email: string;
  service: string;
  subcategory: string;
  budget: number;
  message?: string;
  captchaToken: string;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const hcaptchaSecret = Deno.env.get("HCAPTCHA_SECRET_KEY");
  if (!hcaptchaSecret) {
    logger.error("HCAPTCHA_SECRET_KEY is not set");
    return new Response(JSON.stringify({ error: "Captcha not configured" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseKey) {
    logger.error("Supabase environment variables are not set");
    return new Response(JSON.stringify({ error: "Database not configured" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  try {
    const {
      name,
      email,
      service,
      subcategory,
      budget,
      message = "",
      captchaToken,
    }: ConsultationRequest = await req.json();

    if (!captchaToken || !(await verifyCaptcha(captchaToken))) {
      return new Response(JSON.stringify({ error: "Invalid captcha" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    logger.info("Queueing service consultation request", {
      name,
      email,
      service,
      subcategory,
    });

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });

    const { error } = await supabase.from("service_consultation_emails").insert(
      {
        name,
        email,
        service,
        subcategory,
        budget,
        message,
        status: "pending",
      },
    );

    if (error) {
      logger.error("Failed to queue consultation email", error);
      return new Response(
        JSON.stringify({
          error: "Failed to queue consultation request.",
          details: error.message,
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    return new Response(
      JSON.stringify({ success: true, message: "Consultation request queued" }),
      {
        status: 202,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  } catch (error: unknown) {
    logger.error("Error in send-service-consultation-email function", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({
        error: "Failed to queue consultation request.",
        details: message,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }
};

serve(handler);
