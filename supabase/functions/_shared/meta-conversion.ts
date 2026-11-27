// Meta enquiry reporting - the rules, kept separate so they can be tested.
//
// What is sent to Meta, and what is not:
//   SENT:     "an enquiry happened", the time, the page address, the ad-click ID
//             from the link the visitor came through (fbclid), and the visitor's
//             own IP address and browser details (user agent) that Meta needs.
//   NEVER:    name, email, phone, or any part of the message. Nothing is pulled
//             from Meta or any ad platform; the only inputs are what the visitor
//             themselves submit on the Adverteese ad page, after ticking consent.
//
// Source: Meta Conversions API documentation (fbc format, required fields,
// partner_agent). Re-check before changing.

/** Name Meta sees for events sent through Adverteese. */
export const META_PARTNER_AGENT = "adverteese";

const FBCLID_PATTERN = /^[A-Za-z0-9_-]{10,500}$/;

/**
 * Meta's click-ID format: version.subdomainIndex.creationTime.fbclid
 * "fb" . 1 (generated without a cookie) . time in milliseconds . fbclid exactly
 * as received (never change its letter case).
 */
export function buildFbc(fbclid: unknown, nowMs: number): string | null {
  if (typeof fbclid !== "string") return null;
  const value = fbclid.trim();
  if (!FBCLID_PATTERN.test(value)) return null;
  return `fb.1.${Math.trunc(nowMs)}.${value}`;
}

/** Only ever accept an ad-page address on Adverteese's own sites. */
export function isAllowedSourceUrl(url: unknown, allowedHosts: string[]): url is string {
  if (typeof url !== "string" || url.length > 2000) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") return false;
    return allowedHosts.some((host) =>
      parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

/** First address from an X-Forwarded-For style header. */
export function firstIp(header: string | null | undefined): string | null {
  if (!header) return null;
  const first = header.split(",")[0]?.trim();
  return first && first.length <= 64 ? first : null;
}

/** A visitor can only report an enquiry soon after sending it. */
export const REPORT_WINDOW_MS = 15 * 60 * 1000;

export function withinReportWindow(createdAtIso: unknown, nowMs: number): boolean {
  if (typeof createdAtIso !== "string") return false;
  const created = Date.parse(createdAtIso);
  if (!Number.isFinite(created)) return false;
  const age = nowMs - created;
  return age >= -60_000 && age <= REPORT_WINDOW_MS;
}

export interface MetaEventInput {
  eventId: string;
  nowMs: number;
  sourceUrl: string;
  userAgent: string;
  ip: string | null;
  fbc: string | null;
}

/** The one event body sent to Meta. No personal details by design. */
export function buildLeadEvent(input: MetaEventInput): Record<string, unknown> {
  const userData: Record<string, unknown> = {
    client_user_agent: input.userAgent,
  };
  if (input.ip) userData.client_ip_address = input.ip;
  if (input.fbc) userData.fbc = input.fbc;
  return {
    event_name: "Lead",
    event_time: Math.floor(input.nowMs / 1000),
    event_id: input.eventId,
    action_source: "website",
    event_source_url: input.sourceUrl,
    user_data: userData,
    partner_agent: META_PARTNER_AGENT,
  };
}

/** Pixel IDs are plain numbers. */
export function isValidPixelId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{8,20}$/.test(value.trim());
}
