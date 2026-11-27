import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

export async function getAdLimitData(
  supabaseAdmin: SupabaseClient,
  userId: string,
) {
  const { data: subData, error: subError } = await supabaseAdmin
    .from("user_subscriptions")
    .select("started_at, subscription_plans(ad_limit, tier)")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const planTier = subData?.subscription_plans?.tier;
  const planAdLimit = subData?.subscription_plans?.ad_limit ?? 0;

  // Treat any paid/non-free tier (or missing tier metadata) as unlimited publishing unless an
  // explicit positive limit is set. This prevents paid plans from inheriting free-tier caps.
  const isFreeTier = planTier === "free";
  const adLimit = isFreeTier ? planAdLimit : planAdLimit > 0 ? planAdLimit : -1;

  let approvedCount = 0;
  let countError: PostgrestError | null = null;

  if (adLimit > 0) {
    let query = supabaseAdmin
      .from("ads")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "approved");

    if (subData?.started_at) {
      query = query.gte("created_at", subData.started_at);
    }

    const { count, error } = await query;
    approvedCount = count ?? 0;
    countError = error;
  }

  return { adLimit, approvedCount, subError, countError };
}
