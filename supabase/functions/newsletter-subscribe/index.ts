import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { verifyCaptcha } from "../_shared/hcaptcha.ts";

interface SubscribeRequest {
  email: string;
  source?: string;
  captchaToken: string;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const { email, source = "blog_sidebar", captchaToken }: SubscribeRequest =
      await req.json();

    if (!captchaToken || !(await verifyCaptcha(captchaToken))) {
      logger.warn("Invalid captcha token for subscription attempt", {
        email,
        source,
      });
      return new Response(
        JSON.stringify({ error: "Invalid captcha", code: "INVALID_CAPTCHA" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    if (!email || !email.includes("@")) {
      logger.warn("Invalid email provided for subscription attempt", { email });
      return new Response(
        JSON.stringify({
          error: "Valid email address is required",
          code: "INVALID_EMAIL",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    // Check if email already exists
    const { data: existing } = await supabase
      .from("newsletter_subscribers")
      .select("id, status")
      .eq("email", email.toLowerCase())
      .maybeSingle();

    if (existing) {
      if (existing.status === "active") {
        return new Response(
          JSON.stringify({
            success: true,
            message: "You are already subscribed to our newsletter!",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          },
        );
      } else {
        // Reactivate subscription
        const { error: updateError } = await supabase
          .from("newsletter_subscribers")
          .update({
            status: "active",
            subscribed_at: new Date().toISOString(),
            unsubscribed_at: null,
          })
          .eq("id", existing.id);

        if (updateError) {
          logger.error("Error reactivating subscription", {
            email,
            error: updateError,
          });
          return new Response(
            JSON.stringify({
              error: "Failed to reactivate subscription",
              code: "REACTIVATION_FAILED",
            }),
            {
              status: 500,
              headers: { "Content-Type": "application/json", ...corsHeaders },
            },
          );
        }

        return new Response(
          JSON.stringify({
            success: true,
            message: "Welcome back! Your subscription has been reactivated.",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          },
        );
      }
    }

    // Create new subscription
    const { error: insertError } = await supabase.from("newsletter_subscribers")
      .insert({
        email: email.toLowerCase(),
        source: source,
        metadata: {
          subscribed_ip: req.headers.get("x-forwarded-for") || "unknown",
          user_agent: req.headers.get("user-agent") || "unknown",
        },
      });

    if (insertError) {
      logger.error("Error creating subscription", {
        email,
        source,
        error: insertError,
      });
      return new Response(
        JSON.stringify({
          error: "Failed to create subscription",
          code: "INSERT_FAILED",
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    logger.info(`New newsletter subscription: ${email} from ${source}`);

    return new Response(
      JSON.stringify({
        success: true,
        message:
          "Thank you for subscribing! You will receive our latest articles in your inbox.",
      }),
      {
        status: 201,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  } catch (error: unknown) {
    logger.error("Newsletter subscription unexpected error", {
      error,
      request: { headers: req.headers.get("user-agent") },
    });

    return new Response(
      JSON.stringify({
        error: "Failed to subscribe. Please try again later.",
        code: "SUBSCRIPTION_FAILED",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }
};

serve(handler);
