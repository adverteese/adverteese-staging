import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

// Postgres-backed rate limiting using public.rate_limits table
// Schema (from migrations):
//   id uuid PK, key_identifier text UNIQUE, request_count int, window_start timestamptz, created_at timestamptz

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  "";
const hasServiceRole = Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_SERVICE_ROLE_KEY);

// Create client only when we actually have credentials; otherwise fall back gracefully
const supabaseAdmin: ReturnType<typeof createClient> | null = hasServiceRole
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
  : null;

// Lazy KV instance for environments without service role credentials
const kvPromise = !hasServiceRole && typeof Deno.openKv === "function"
  ? Deno.openKv()
  : null;

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  timeLeft?: number;
  message?: string;
}

/**
 * Checks and updates rate limits for a given key and request IP.
 * Logs rate limit violations to security_audit_log.
 */
export async function checkRateLimit(
  req: Request,
  key: string,
  limit = 60,
  windowMs = 60 * 1000,
): Promise<RateLimitResult> {
  // Try multiple common headers; pick the first IP if a list
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") || "unknown";
  const identifier = `${key}:${ip}`;
  const now = Date.now();

  // Fallback to Deno KV when no service role is available
  if (!hasServiceRole) {
    const kv = kvPromise ? await kvPromise : null;
    if (!kv) {
      return { allowed: true, remaining: limit - 1, resetTime: now + windowMs };
    }

    const kvKey = ["rate_limit", identifier];
    const record = await kv.get(kvKey);
    const data = record.value as { count: number; start: number } | undefined;

    if (!data || now - data.start >= windowMs) {
      await kv.set(kvKey, { count: 1, start: now });
      return { allowed: true, remaining: limit - 1, resetTime: now + windowMs };
    }

    if (data.count >= limit) {
      const resetTime = data.start + windowMs;
      const timeLeft = Math.ceil((resetTime - now) / 1000);
      return {
        allowed: false,
        remaining: 0,
        resetTime,
        timeLeft,
        message: `Rate limit exceeded. Try again in ${timeLeft} seconds.`,
      };
    }

    const newCount = data.count + 1;
    await kv.set(kvKey, { count: newCount, start: data.start });
    return {
      allowed: true,
      remaining: limit - newCount,
      resetTime: data.start + windowMs,
    };
  }

  // Fetch current window for this identifier using Postgres
  const { data: rows, error: fetchError } = await supabaseAdmin
    .from("rate_limits")
    .select("key_identifier, request_count, window_start")
    .eq("key_identifier", identifier)
    .limit(1);

  if (fetchError) {
    // If the table doesn't exist or fetch failed, do not block user requests
    return {
      allowed: true,
      remaining: limit - 1,
      resetTime: Date.now() + windowMs,
      message: undefined,
    };
  }

  const row = rows && rows.length > 0
    ? (rows[0] as {
      key_identifier: string;
      request_count: number;
      window_start: string;
    })
    : null;

  // Determine window boundaries
  const windowStart = row ? new Date(row.window_start).getTime() : now;
  const windowEnd = row ? windowStart + windowMs : now + windowMs;

  // If no row or window expired, start a new window at now
  if (!row || now >= windowEnd) {
    const { error: upsertErr } = await supabaseAdmin.from("rate_limits").upsert(
      {
        key_identifier: identifier,
        request_count: 1,
        window_start: new Date(now).toISOString(),
      },
      { onConflict: "key_identifier" },
    );
    if (upsertErr) throw upsertErr;

    return {
      allowed: true,
      remaining: limit - 1,
      resetTime: now + windowMs,
    };
  }

  // Existing window, check limit
  if (row.request_count >= limit) {
    const timeLeft = Math.ceil((windowEnd - now) / 1000);

    // Log violation (best-effort; ignore failures)
    try {
      await supabaseAdmin.from("security_audit_log").insert({
        action: "rate_limit_exceeded",
        resource_type: "rate_limits",
        resource_id: `${key}`,
        ip_address: ip,
        new_values: { identifier, limit, windowMs },
      });
    } catch {
      // ignore audit logging errors
    }

    return {
      allowed: false,
      remaining: 0,
      resetTime: windowEnd,
      timeLeft,
      message: `Rate limit exceeded. Try again in ${timeLeft} seconds.`,
    };
  }

  // Increment within the same window
  const { data: updated, error: updateErr } = await supabaseAdmin
    .from("rate_limits")
    .update({ request_count: row.request_count + 1 })
    .eq("key_identifier", identifier)
    .select("request_count, window_start")
    .limit(1);
  if (updateErr) {
    // Non-fatal: allow the request even if we couldn't update the counter
    return {
      allowed: true,
      remaining: Math.max(0, limit - (row.request_count + 1)),
      resetTime: windowEnd,
    };
  }

  const newCount = updated && updated.length > 0
    ? (updated[0] as { request_count: number; window_start: string })
      .request_count
    : row.request_count + 1;

  return {
    allowed: true,
    remaining: limit - newCount,
    resetTime: windowEnd,
  };
}

export async function resetRateLimit(req: Request, key: string) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") || "unknown";
  const identifier = `${key}:${ip}`;

  if (!hasServiceRole) {
    const kv = kvPromise ? await kvPromise : null;
    if (kv) {
      await kv.delete(["rate_limit", identifier]);
    }
    return;
  }

  await supabaseAdmin.from("rate_limits").delete().eq(
    "key_identifier",
    identifier,
  );
}
