// Email copies of in-app alerts. Plain wording, no personal data beyond the
// person's own plan/ad details. The rules live here so they can be tested.

export const EMAILED_ALERT_TYPES = [
  "ai_credits_low",
  "subscription_expiring",
  "subscription_expired",
  "payment_failed",
  "ads_expiring",
  "platform_disconnected",
] as const;
export type EmailedAlertType = typeof EMAILED_ALERT_TYPES[number];

export const isEmailedAlertType = (value: unknown): value is EmailedAlertType =>
  typeof value === "string" &&
  (EMAILED_ALERT_TYPES as readonly string[]).includes(value);

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

interface ActionLink {
  path: string;
  label: string;
}

const ACTIONS: Record<EmailedAlertType, ActionLink> = {
  ai_credits_low: { path: "/pricing", label: "See plans" },
  subscription_expiring: { path: "/billing", label: "Renew your plan" },
  subscription_expired: { path: "/billing", label: "Renew your plan" },
  payment_failed: { path: "/billing", label: "Update payment method" },
  ads_expiring: { path: "/dashboard", label: "View your ads" },
  platform_disconnected: { path: "/settings", label: "Reconnect your account" },
};

const SUBJECTS: Record<EmailedAlertType, string> = {
  ai_credits_low: "Your AI credits are running low",
  subscription_expiring: "Your Adverteese plan is about to end",
  subscription_expired: "Your Adverteese plan has ended",
  payment_failed: "Your Adverteese payment did not go through",
  ads_expiring: "One of your ads is about to expire",
  platform_disconnected: "An ad account needs reconnecting",
};

/** Builds the subject and the body text (HTML-safe) for one alert. */
export function buildAlertEmail(
  type: EmailedAlertType,
  title: string,
  content: string,
  appUrl: string,
): { subject: string; heading: string; bodyHtml: string } {
  const base = appUrl.replace(/\/+$/, "");
  const action = ACTIONS[type];
  const link = `${base}${action.path}`;
  const bodyHtml = `<p>${escapeHtml(content)}</p>` +
    `<p><a href="${escapeHtml(link)}">${escapeHtml(action.label)}</a></p>` +
    `<p style="font-size:12px;color:#666">You are receiving this because it relates to your Adverteese account. ` +
    `You can also see it in your account notifications.</p>`;
  return {
    subject: SUBJECTS[type],
    heading: title || SUBJECTS[type],
    bodyHtml,
  };
}

/** Only one email per person per kind of alert in a run. */
export function dedupeKey(userId: string, type: string): string {
  return `${userId}:${type}`;
}
