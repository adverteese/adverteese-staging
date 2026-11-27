import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createSignedCsrfToken } from "../_shared/csrf.ts";

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const token = await createSignedCsrfToken();
  const headers = {
    ...corsHeaders,
    "Content-Type": "application/json",
    // Cross-site cookies require SameSite=None; Secure for modern browsers
    // Max-Age to reduce churn of preflights/fetches
    "Set-Cookie":
      `csrf-token=${token}; Path=/; HttpOnly; SameSite=None; Secure; Max-Age=1800`,
  };
  // Also return the token in the body so SPAs can store it in-memory
  // and use it for the x-csrf-token header on subsequent requests.
  return new Response(JSON.stringify({ success: true, token }), { headers });
};

serve(handler);
