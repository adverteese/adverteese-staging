export function getCorsHeaders(
  req: Request,
): Record<string, string> | Response {
  const method = req.method?.toUpperCase?.() ?? "";

  // This CORS helper is primarily used by Edge Functions. When functions call
  // each other internally (service-to-service), the browser's Origin header is
  // often absent. Those calls can be allowed by authenticating with the service
  // role key or by explicitly marking the request as internal via the
  // `x-internal-call` header.

  // Parse configured allowed origins (support a few common env keys)
  const allowedEnv = Deno.env.get("ALLOWED_ORIGINS") ||
    Deno.env.get("ALLOWED_ORIGIN") ||
    Deno.env.get("SUPABASE_ALLOWED_ORIGINS") ||
    "";
  const allowed = allowedEnv
    .split(",")
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  // Normalize allowed origins to host/port pairs so host-only entries like
  // "localhost" will match full origins such as "http://localhost:3000".
  const allowedHosts = allowed
    .map((o) => {
      try {
        // If no scheme is present, prefix with http:// for URL parsing
        const url = new URL(o.includes("://") ? o : `http://${o}`);
        return { hostname: url.hostname.toLowerCase(), port: url.port };
      } catch {
        return null;
      }
    })
    .filter((v): v is { hostname: string; port: string } => Boolean(v));

  // Resolve request origin (fallback to referer origin when origin absent)
  let origin = (req.headers.get("origin") ?? req.headers.get("Origin") ?? "")
    .trim();
  if (!origin) {
    const referer = req.headers.get("referer") ?? req.headers.get("referrer");
    if (referer) {
      try {
        origin = new URL(referer).origin;
      } catch {
        // ignore parse errors
      }
    }
  }

  // Build dynamic allow-headers, falling back to a safe default list
  const requestedHeaders = req.headers.get("Access-Control-Request-Headers") ??
    "";
  const allowHeaders = requestedHeaders
    ? requestedHeaders
    : "authorization, x-client-info, apikey, content-type, x-csrf-token, x-requested-with";

  const baseHeaders: Record<string, string> = {
    "Access-Control-Allow-Headers": allowHeaders,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS, HEAD",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
    Vary:
      "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
  };

  // Default allow-origin to explicit origin when credentials are allowed
  let requestOrigin = origin;
  if (!requestOrigin) {
    try {
      requestOrigin = new URL(req.url).origin;
    } catch {
      requestOrigin = "";
    }
  }

  baseHeaders["Access-Control-Allow-Origin"] = requestOrigin;
  if (!origin) {
    if (
      baseHeaders["Access-Control-Allow-Credentials"] !== "true" &&
      !requestOrigin
    ) {
      baseHeaders["Access-Control-Allow-Origin"] = "*";
    }
  }

  // Always answer preflight without hard-blocking to avoid browser-level failure
  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: baseHeaders });
  }

  // For non-OPTIONS, enforce allowed origin list when provided
  // Service-to-service requests may omit the Origin header entirely. Allow
  // these when the caller uses the service role key or explicitly marks the
  // request as internal.
  const authHeader = req.headers.get("authorization") ??
    req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const hasServiceRole = Boolean(serviceRoleKey) && token === serviceRoleKey;
  const isInternalCall =
    (req.headers.get("x-internal-call") ?? "").toLowerCase() === "true";
  let originHost = "";
  let originPort = "";
  if (origin) {
    try {
      const parsed = new URL(origin);
      originHost = parsed.hostname.toLowerCase();
      originPort = parsed.port;
    } catch {
      // ignore parse errors
    }
  }
  const matchesAllowed = originHost &&
    allowedHosts.some((a) =>
      a.hostname === originHost && (a.port ? a.port === originPort : true)
    );
  const isAllowed = allowedHosts.length === 0 || matchesAllowed ||
    (!origin && (hasServiceRole || isInternalCall));
  if (!isAllowed) {
    // Return a JSON 403 but still include CORS headers so the client can read it
    return new Response(
      JSON.stringify({
        error: "Origin not allowed",
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json", ...baseHeaders },
      },
    );
  }

  // Return headers for successful CORS handling
  return baseHeaders;
}
