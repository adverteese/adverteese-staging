// Sends email copies of in-app alerts (credits low, plan ending/ended, failed
// payment, ad about to expire, ad account needs reconnecting).
// Run once a day after the alerts are created (Supabase Cron > Edge Function).
// Only the backend key can call it. Each alert is emailed once.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import logger from "../_shared/logger.ts";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import {
  buildAlertEmail,
  dedupeKey,
  EMAILED_ALERT_TYPES,
  isEmailedAlertType,
} from "../_shared/alert-emails.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!serviceKey || token !== serviceKey) {
    return json(401, { error: "Unauthorized" });
  }
  if (!resend) {
    return json(500, { error: "Email is not configured" });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  // Respect the site-wide email switch in Admin > Settings.
  const { data: settingsRow } = await admin
    .from("system_settings")
    .select("settings")
    .limit(1)
    .maybeSingle();
  if (settingsRow?.settings?.emailNotifications === false) {
    return json(200, { sent: 0, skipped: "email notifications are switched off" });
  }

  const appUrl = Deno.env.get("APP_URL") ??
    (Deno.env.get("PRODUCTION_HOST") ? `https://${Deno.env.get("PRODUCTION_HOST")}` : "https://adverteese.com");

  const since = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const { data: rows, error } = await admin
    .from("notifications")
    .select("id, user_id, type, title, content, metadata, created_at")
    .in("type", [...EMAILED_ALERT_TYPES])
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(300);
  if (error) {
    logger.error("send-alert-emails: could not read alerts", error.message);
    return json(500, { error: "Could not read alerts" });
  }

  const pending = (rows ?? []).filter((row) =>
    isEmailedAlertType(row.type) &&
    !(row.metadata && typeof row.metadata === "object" &&
      (row.metadata as Record<string, unknown>).emailed_at)
  );

  const sentKeys = new Set<string>();
  let sent = 0;
  let failed = 0;
  const nowIso = new Date().toISOString();

  const markDone = async (row: typeof pending[number], extra: Record<string, unknown>) => {
    const metadata = {
      ...((row.metadata as Record<string, unknown> | null) ?? {}),
      ...extra,
    };
    await admin.from("notifications").update({ metadata }).eq("id", row.id);
  };

  for (const row of pending) {
    const type = row.type as typeof EMAILED_ALERT_TYPES[number];
    const key = dedupeKey(row.user_id, type);

    // Failed-payment reminders: at most one email per person per day.
    if (sentKeys.has(key)) {
      await markDone(row, { emailed_at: nowIso, email_skipped: "duplicate in this run" });
      continue;
    }
    if (type === "payment_failed") {
      const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: recent } = await admin
        .from("notifications")
        .select("id")
        .eq("user_id", row.user_id)
        .eq("type", "payment_failed")
        .filter("metadata->>emailed_at", "gte", dayAgo)
        .limit(1);
      if (recent && recent.length > 0) {
        await markDone(row, { emailed_at: nowIso, email_skipped: "already emailed today" });
        continue;
      }
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("email")
      .eq("user_id", row.user_id)
      .maybeSingle();
    const to = typeof profile?.email === "string" ? profile.email.trim() : "";
    if (!to) {
      await markDone(row, { emailed_at: nowIso, email_skipped: "no email address" });
      continue;
    }

    const email = buildAlertEmail(type, row.title ?? "", row.content ?? "", appUrl);
    try {
      const result = await resend.emails.send({
        from: "Adverteese <noreply@adverteese.com>",
        to: [to],
        subject: email.subject,
        html: renderEmail(email.heading, email.bodyHtml),
      });
      if (result?.error) throw new Error(result.error.message);
      await markDone(row, { emailed_at: nowIso });
      sentKeys.add(key);
      sent += 1;
    } catch (sendError) {
      failed += 1;
      logger.error("send-alert-emails: send failed", sendError instanceof Error ? sendError.message : String(sendError));
      // Left unmarked so tomorrow's run tries again (alerts are kept for 3 days).
    }
  }

  return json(200, { considered: pending.length, sent, failed });
});
