import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

// Utility to extract the best-effort client IP from headers
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") || "unknown";
  return ip;
}

function parseIPv4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    num = (num << 8) + n;
  }
  return num >>> 0;
}

function ipInCidr(ip: string, cidr: string): boolean {
  const [base, prefixStr] = cidr.split("/");
  const prefix = Number(prefixStr);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  const ipNum = parseIPv4(ip);
  const baseNum = parseIPv4(base);
  if (ipNum == null || baseNum == null) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipNum & mask) === (baseNum & mask);
}

function matchIp(ip: string, entry: string): boolean {
  const trimmed = entry.trim();
  if (!trimmed) return false;
  if (trimmed.includes("/")) return ipInCidr(ip, trimmed);
  // Exact match for IPv4 literal
  return ip === trimmed;
}

function parseList(envName: string): string[] {
  const raw = Deno.env.get(envName) || "";
  return raw
    .split(/,|\\r|\\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function isPrivateIPv4(ip: string): boolean {
  const ipNum = parseIPv4(ip);
  if (ipNum == null) return false;
  // 10.0.0.0/8
  if (ipInCidr(ip, "10.0.0.0/8")) return true;
  // 172.16.0.0/12
  if (ipInCidr(ip, "172.16.0.0/12")) return true;
  // 192.168.0.0/16
  if (ipInCidr(ip, "192.168.0.0/16")) return true;
  // 127.0.0.0/8 loopback
  if (ipInCidr(ip, "127.0.0.0/8")) return true;
  return false;
}

async function logAudit(event: {
  action: string;
  ip: string;
  reason: string;
  resource_type?: string;
}) {
  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!url || !key) return; // best-effort only
    const sb = createClient(url, key);
    await sb.from("security_audit_log").insert({
      action: event.action,
      resource_type: event.resource_type ?? "ip_protection",
      ip_address: event.ip,
      new_values: { reason: event.reason },
    });
  } catch {
    // ignore logging errors
  }
}

export interface EnforceIpOptions {
  feature?: string; // logical name of the feature/function for audit context
}

// Enforce IP allow/deny policy based on environment variables
// - IP_DENYLIST: comma/newline separated list of IPv4 or CIDR blocks
// - IP_ALLOWLIST: if set and non-empty, only listed IPs/CIDRs are allowed
// - BLOCK_PRIVATE_IPS: "true" to block RFC1918 and loopback ranges
// - REQUIRE_KNOWN_IP: "true" to block when IP cannot be determined
export async function enforceIpProtection(
  req: Request,
  corsHeaders: Record<string, string>,
  opts: EnforceIpOptions = {},
): Promise<Response | null> {
  const ip = getClientIp(req);
  const resource = opts.feature || "unknown";

  const requireKnown =
    (Deno.env.get("REQUIRE_KNOWN_IP") || "false").toLowerCase() === "true";
  if (ip === "unknown" && requireKnown) {
    await logAudit({
      action: "ip_blocked",
      ip,
      reason: "unknown_ip",
      resource_type: resource,
    });
    return new Response(
      JSON.stringify({ error: "Access denied from unknown IP" }),
      {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  // If IP is still unknown, we cannot enforce further; allow by default unless REQUIRE_KNOWN_IP
  if (ip === "unknown") return null;

  const deny = parseList("IP_DENYLIST");
  if (deny.some((d) => matchIp(ip, d))) {
    await logAudit({
      action: "ip_blocked",
      ip,
      reason: "denylist",
      resource_type: resource,
    });
    return new Response(JSON.stringify({ error: "Access denied from IP" }), {
      status: 403,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const blockPrivate =
    (Deno.env.get("BLOCK_PRIVATE_IPS") || "false").toLowerCase() === "true";
  if (blockPrivate && isPrivateIPv4(ip)) {
    await logAudit({
      action: "ip_blocked",
      ip,
      reason: "private_ip",
      resource_type: resource,
    });
    return new Response(
      JSON.stringify({ error: "Access denied from private IP" }),
      {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  const allow = parseList("IP_ALLOWLIST");
  if (allow.length > 0 && !allow.some((a) => matchIp(ip, a))) {
    await logAudit({
      action: "ip_blocked",
      ip,
      reason: "not_in_allowlist",
      resource_type: resource,
    });
    return new Response(
      JSON.stringify({ error: "Access restricted to allowed IPs" }),
      {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      },
    );
  }

  return null;
}
