// Decides whether a client has enough of a track record to skip the
// mandatory human approval step — the "trust tier" agreed with the client:
// new/unproven clients always go to admin; clients with a clean history of
// approved ads and zero rejections can skip straight through once a given
// ad's automatic checks also come back clean.
//
// This is deliberately a simple, rule-based check against real approval
// history — not an AI opinion/score — because the decision to let
// something publish without a human looking at it first should rest on
// something concrete and auditable, not a guess.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

/**
 * Minimum number of previously-approved ads a client needs before they're
 * considered "trusted" for the fast lane. Tune this up/down as real usage
 * data comes in — there's nothing scientific about the number 3 other than
 * it being a reasonable, conservative starting point.
 */
export const TRUSTED_MIN_APPROVED_ADS = 3;

export interface ClientTrustResult {
  trusted: boolean;
  approvedCount: number;
  rejectedCount: number;
}

/**
 * A client is "trusted" if they have at least TRUSTED_MIN_APPROVED_ADS ads
 * that reached "approved" (or moved past it, e.g. paused/expired after
 * running) AND have never had an ad rejected. A single rejection resets
 * trust until the client clears TRUSTED_MIN_APPROVED_ADS clean approvals
 * again, since one rejected ad is exactly the kind of signal that should
 * slow things back down, not be ignored.
 */
export async function getClientTrust(
  supabase: SupabaseClient,
  userId: string,
): Promise<ClientTrustResult> {
  const { count: approvedCount, error: approvedError } = await supabase
    .from("ads")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("status", ["approved", "paused", "expired"]);

  const { count: rejectedCount, error: rejectedError } = await supabase
    .from("ads")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "rejected");

  if (approvedError || rejectedError) {
    // If we can't verify the history, fail safe: treat as not trusted.
    return { trusted: false, approvedCount: 0, rejectedCount: 0 };
  }

  const approved = approvedCount ?? 0;
  const rejected = rejectedCount ?? 0;

  return {
    trusted: approved >= TRUSTED_MIN_APPROVED_ADS && rejected === 0,
    approvedCount: approved,
    rejectedCount: rejected,
  };
}
