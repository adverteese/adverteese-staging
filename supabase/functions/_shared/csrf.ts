// --- CSRF Utilities ---
// This module supports two validation modes:
// 1) Double-submit cookie: header token must equal cookie token
// 2) Signed header token: when CSRF_SECRET is configured, a signed token in the
//    x-csrf-token header (no cookie required) is accepted. This supports
//    environments where third-party cookies are blocked by default.

export function getCsrfTokenFromCookies(req: Request): string | null {
  const cookieHeader = req.headers.get("cookie");
  if (!cookieHeader) return null;
  const cookies = cookieHeader.split(";").map((c) => c.trim());
  for (const cookie of cookies) {
    const [name, value] = cookie.split("=");
    if (name === "csrf-token") {
      return value;
    }
  }
  return null;
}

// Base64url helpers
function base64urlEncode(data: Uint8Array | ArrayBuffer | string): string {
  let bytes: Uint8Array;
  if (typeof data === "string") {
    bytes = new TextEncoder().encode(data);
  } else if (data instanceof Uint8Array) {
    bytes = data;
  } else {
    bytes = new Uint8Array(data);
  }
  const str = btoa(String.fromCharCode(...bytes));
  return str.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64urlDecode(input: string): Uint8Array {
  const pad = input.length % 4 === 0 ? 0 : 4 - (input.length % 4);
  const b64 = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(pad);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function hmacSha256(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(data),
  );
  return base64urlEncode(sig);
}

// Create a signed CSRF token that encodes iat/exp/jti in the payload
export async function createSignedCsrfToken(): Promise<string> {
  const secret = Deno.env.get("CSRF_SECRET");
  if (!secret) {
    // Fallback to UUID to support legacy double-submit cookie mode
    return crypto.randomUUID();
  }
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + 60 * 30; // 30 minutes default window
  const payload = { iat, exp, jti: crypto.randomUUID() };
  const payloadStr = JSON.stringify(payload);
  const sig = await hmacSha256(payloadStr, secret);
  return `v1.${base64urlEncode(payloadStr)}.${sig}`;
}

async function verifySignedCsrfToken(token: string): Promise<boolean> {
  const secret = Deno.env.get("CSRF_SECRET");
  if (!secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const payloadStr = new TextDecoder().decode(base64urlDecode(parts[1]));
  const expectedSig = await hmacSha256(payloadStr, secret);
  if (expectedSig !== parts[2]) return false;
  try {
    const payload = JSON.parse(payloadStr) as { exp?: number };
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || typeof payload.exp !== "number") return false;
    if (now > payload.exp) return false;
    return true;
  } catch {
    return false;
  }
}

export async function validateCsrf(
  req: Request,
  corsHeaders: Record<string, string>,
): Promise<Response | null> {
  // If a privileged or user-scoped bearer token is present, CSRF does not provide
  // additional protection because browsers do not send Authorization headers
  // automatically. This ensures API calls with real JWTs or the service role key
  // are not blocked when cookies are unavailable (e.g., third-party cookie bans).
  const authHeader = req.headers.get("authorization") ??
    req.headers.get("Authorization") ?? "";
  const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const looksLikeJwt = bearer.split(".").length === 3;
  if (
    bearer &&
    (bearer === serviceRoleKey || (looksLikeJwt && bearer !== anonKey))
  ) {
    return null;
  }

  const headerToken = req.headers.get("x-csrf-token") ?? "";
  const cookieToken = getCsrfTokenFromCookies(req);
  const hasSecret = Boolean(Deno.env.get("CSRF_SECRET"));

  // Mode 1: Double-submit cookie
  if (cookieToken && headerToken && cookieToken === headerToken) {
    return null;
  }

  // Mode 2: Signed header token (no cookie required)
  if (headerToken && (await verifySignedCsrfToken(headerToken))) {
    return null;
  }

  // Legacy fallback: when no CSRF secret is configured and cookies may be blocked,
  // accept a non-empty header token on its own. This preserves protection when a
  // secret is set (signed mode) and only relaxes in deployments that rely on
  // header-only tokens.
  if (headerToken && !cookieToken && !hasSecret) {
    return null;
  }

  return new Response(JSON.stringify({ error: "Invalid CSRF token" }), {
    status: 403,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}
