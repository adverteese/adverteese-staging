// Tells a business's own Meta tracking that an enquiry happened.
//
// Called by the visitor's browser right after they send an enquiry on an
// Adverteese ad page AND ticked the consent box. It only acts when:
//   - the enquiry exists and is under 15 minutes old,
//   - the ad's owner switched reporting on (with their own pixel),
//   - the owner uses their own connected Meta account (not an Adverteese account),
//   - this enquiry has not been reported before.
// It stores no personal details and sends none (see _shared/meta-conversion.ts).
import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { resolvePublishingBillingMode } from "../_shared/publishing-billing-mode.ts";
import {
  buildFbc,
  buildLeadEvent,
  firstIp,
  isAllowedSourceUrl,
  isValidPixelId,
  withinReportWindow,
} from "../_shared/meta-conversion.ts";

const GRAPH_VERSION = "v22.0";

const json = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
  if (req.method !== "POST") return json(405, { error: "POST only" }, corsHeaders);

  try {
    const body = await req.json().catch(() => ({}));
    const messageId = typeof body?.messageId === "string" ? body.messageId : "";
    if (!/^[0-9a-f-]{36}$/i.test(messageId)) {
      return json(400, { error: "A valid enquiry is required." }, corsHeaders);
    }
    // The visitor must have ticked the consent box.
    if (body?.consent !== true) {
      return json(200, { ok: true, reported: false, reason: "no_consent" }, corsHeaders);
    }

    const productionHost = Deno.env.get("PRODUCTION_HOST");
    const allowedHosts = ["adverteese.com", "localhost"];
    if (productionHost) allowedHosts.push(productionHost);
    if (!isAllowedSourceUrl(body?.sourceUrl, allowedHosts)) {
      return json(400, { error: "Unrecognised page address." }, corsHeaders);
    }
    const sourceUrl: string = body.sourceUrl;

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const { data: message } = await admin
      .from("messages")
      .select("id, ad_id, recipient_id, created_at")
      .eq("id", messageId)
      .maybeSingle();
    const now = Date.now();
    if (!message || !withinReportWindow(message.created_at, now)) {
      return json(200, { ok: true, reported: false, reason: "not_eligible" }, corsHeaders);
    }
    const ownerId = String(message.recipient_id);

    const { data: settings } = await admin
      .from("meta_conversion_settings")
      .select("enabled, pixel_id, test_event_code, consent_confirmed_at")
      .eq("user_id", ownerId)
      .maybeSingle();
    if (
      !settings?.enabled || !isValidPixelId(settings.pixel_id) ||
      !settings.consent_confirmed_at
    ) {
      return json(200, { ok: true, reported: false, reason: "not_enabled" }, corsHeaders);
    }

    // One report per enquiry. The unique key makes a second attempt a no-op.
    const { error: claimError } = await admin.from("meta_conversion_events").insert({
      message_id: messageId,
      ad_id: message.ad_id,
      user_id: ownerId,
      status: "pending",
    });
    if (claimError) {
      return json(200, { ok: true, reported: false, reason: "already_handled" }, corsHeaders);
    }
    const finish = async (status: "sent" | "failed" | "skipped", detail: string) => {
      await admin.from("meta_conversion_events")
        .update({ status, detail: detail.slice(0, 300), updated_at: new Date().toISOString() })
        .eq("message_id", messageId);
    };

    // Adverteese's own accounts serve many businesses. Their results are not
    // pooled into one tracking set, so this route does not report.
    const billing = await resolvePublishingBillingMode(admin, ownerId);
    if (billing.mode === "platform_wallet") {
      await finish("skipped", "This business advertises through Adverteese's own accounts.");
      return json(200, { ok: true, reported: false, reason: "adverteese_account_route" }, corsHeaders);
    }

    const { data: connections } = await admin
      .from("user_platform_connections")
      .select("access_token, platform, status")
      .eq("user_id", ownerId)
      .in("platform", ["facebook_ads", "instagram_ads"])
      .eq("status", "connected");
    const token = (connections ?? []).find((c: { access_token?: string | null }) =>
      Boolean(c.access_token)
    )?.access_token;
    if (!token) {
      await finish("skipped", "No connected Meta account.");
      return json(200, { ok: true, reported: false, reason: "no_meta_connection" }, corsHeaders);
    }

    const event = buildLeadEvent({
      eventId: messageId,
      nowMs: now,
      sourceUrl,
      userAgent: req.headers.get("user-agent") ?? "",
      ip: firstIp(req.headers.get("x-forwarded-for")),
      fbc: buildFbc(body?.fbclid, now),
    });
    // The access token goes in the request body, never in the web address,
    // so it cannot end up in any server or proxy log of addresses.
    const payload: Record<string, unknown> = { data: [event], access_token: String(token) };
    if (settings.test_event_code) payload.test_event_code = settings.test_event_code;

    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${settings.pixel_id}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      logger.warn("report-meta-conversion: Meta refused", { status: response.status });
      // Keep only Meta's short error text; it holds no personal details.
      let message_ = `Meta answered ${response.status}.`;
      try {
        const parsed = JSON.parse(text);
        if (parsed?.error?.message) message_ = String(parsed.error.message);
      } catch { /* keep default */ }
      await finish("failed", message_);
      return json(200, { ok: true, reported: false, reason: "meta_refused" }, corsHeaders);
    }

    await finish("sent", settings.test_event_code ? "Sent as a test event." : "Sent.");
    return json(200, { ok: true, reported: true }, corsHeaders);
  } catch (error) {
    logger.error("report-meta-conversion failed", error instanceof Error ? error.message : String(error));
    return json(500, { error: "Could not report this enquiry." }, corsHeaders);
  }
});
