// Decides which of a client's plan records a paid Stripe invoice belongs to.
//
// A client can have a paid plan that is still running, a paid plan that has
// lapsed (marked "expired" and waiting for payment), and a temporary Free
// plan that is active while they have no paid plan. A paid invoice must never
// land on the Free plan: it extends the running paid plan, or brings the
// lapsed one back.

export interface SubscriptionRow {
  id: string;
  status: string | null;
  started_at?: string | null;
  plan_id: string;
  billing_interval?: string | null;
  subscription_plans?: { tier?: string | null } | null;
}

export function pickPaidSubscription(rows: SubscriptionRow[] | null | undefined): SubscriptionRow | null {
  const paid = (rows ?? []).filter((row) => {
    const tier = String(row.subscription_plans?.tier ?? "").trim().toLowerCase();
    const status = String(row.status ?? "").trim().toLowerCase();
    return tier !== "" && tier !== "free" && (status === "active" || status === "expired");
  });
  if (paid.length === 0) return null;
  const time = (row: SubscriptionRow) => Date.parse(String(row.started_at ?? "")) || 0;
  paid.sort((a, b) => {
    const aActive = a.status === "active" ? 1 : 0;
    const bActive = b.status === "active" ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return time(b) - time(a);
  });
  return paid[0];
}
