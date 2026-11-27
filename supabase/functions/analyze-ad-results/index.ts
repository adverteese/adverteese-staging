// Weekly Analyst: reads each business's own ad results and keeps a few plain
// lessons (see _shared/lessons.ts for the rules). Called by a schedule with the
// shared cron key, or by an admin tool with the service-role key.
//
// Turn it off without a deploy by setting LEARNING_ENABLED=false.

import logger from "../_shared/logger.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";
import {
  type ButtonEdit,
  deriveLessons,
  type ImpactRowForLessons,
} from "../_shared/lessons.ts";

const PAGE_SIZE = 1000;
const AD_BATCH = 200;

interface DatasetRow extends ImpactRowForLessons {
  user_id: string | null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function isAuthorised(req: Request, serviceRoleKey: string): boolean {
  const token = (req.headers.get("authorization") ?? "").replace(
    /^Bearer\s+/i,
    "",
  );
  if (serviceRoleKey && token === serviceRoleKey) return true;
  const cronSecret = Deno.env.get("SYNC_ANALYTICS_CRON_SECRET") ?? "";
  const provided = req.headers.get("x-cron-key") ?? "";
  return Boolean(cronSecret) && provided === cronSecret;
}

async function loadDataset(client: SupabaseClient): Promise<DatasetRow[]> {
  const rows: DatasetRow[] = [];
  for (let from = 0;; from += PAGE_SIZE) {
    const { data, error } = await client
      .from("ad_impact_dataset")
      .select(
        "user_id, ad_id, has_video, platform_impressions, platform_clicks, adverteese_views, adverteese_clicks, best_platform, principles_applied",
      )
      .order("ad_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Failed to read results: ${error.message}`);
    const page = (data ?? []) as DatasetRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

async function loadButtonEdits(
  client: SupabaseClient,
  adIds: string[],
): Promise<ButtonEdit[]> {
  // Latest button text per ad (oldest first, so later edits overwrite).
  const latest = new Map<string, string>();
  for (let i = 0; i < adIds.length; i += AD_BATCH) {
    const { data, error } = await client
      .from("ad_edit_history")
      .select("ad_id, after_values, created_at")
      .in("ad_id", adIds.slice(i, i + AD_BATCH))
      .contains("changed_fields", ["cta_text"])
      .order("created_at", { ascending: true });
    if (error) throw new Error(`Failed to read edits: ${error.message}`);
    for (const edit of data ?? []) {
      const text = (edit.after_values as { cta_text?: unknown } | null)
        ?.cta_text;
      if (typeof text === "string" && text.trim()) {
        latest.set(edit.ad_id as string, text);
      }
    }
  }
  return [...latest.entries()].map(([ad_id, cta_text]) => ({ ad_id, cta_text }));
}

async function saveLessons(
  client: SupabaseClient,
  userId: string,
  lessons: ReturnType<typeof deriveLessons>,
) {
  const now = new Date().toISOString();
  if (lessons.length > 0) {
    const { error } = await client.from("learning_lessons").upsert(
      lessons.map((lesson) => ({
        user_id: userId,
        key: lesson.key,
        kind: lesson.kind,
        lesson: lesson.lesson,
        ads_compared: lesson.ads_compared,
        evidence: lesson.evidence,
        is_active: true,
        updated_at: now,
      })),
      { onConflict: "user_id,key" },
    );
    if (error) throw new Error(`Failed to save lessons: ${error.message}`);
  }

  // Anything that no longer holds is switched off, not shown.
  const keep = new Set(lessons.map((lesson) => lesson.key));
  const { data: existing, error: existingError } = await client
    .from("learning_lessons")
    .select("key")
    .eq("user_id", userId)
    .eq("is_active", true);
  if (existingError) {
    throw new Error(`Failed to read lessons: ${existingError.message}`);
  }
  const stale = (existing ?? [])
    .map((row) => row.key as string)
    .filter((key) => !keep.has(key));
  if (stale.length > 0) {
    const { error } = await client
      .from("learning_lessons")
      .update({ is_active: false, updated_at: now })
      .eq("user_id", userId)
      .in("key", stale);
    if (error) throw new Error(`Failed to retire lessons: ${error.message}`);
  }
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Server is not configured" }, 500);
  }
  if (!isAuthorised(req, serviceRoleKey)) {
    logger.warn("[ANALYZE-RESULTS] Unauthorized invocation attempt.");
    return json({ error: "Unauthorized" }, 401);
  }
  if ((Deno.env.get("LEARNING_ENABLED") ?? "true").toLowerCase() === "false") {
    return json({ skipped: "learning is turned off" });
  }

  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  let rows: DatasetRow[];
  try {
    rows = await loadDataset(client);
  } catch (error) {
    logger.error("[ANALYZE-RESULTS] Could not read results", error);
    return json({ error: "Could not read results" }, 500);
  }

  const byUser = new Map<string, DatasetRow[]>();
  for (const row of rows) {
    if (!row.user_id) continue;
    const list = byUser.get(row.user_id) ?? [];
    list.push(row);
    byUser.set(row.user_id, list);
  }

  let businesses = 0;
  let withLessons = 0;
  let failed = 0;
  for (const [userId, userRows] of byUser) {
    businesses += 1;
    try {
      const edits = await loadButtonEdits(
        client,
        userRows.map((row) => row.ad_id),
      );
      const lessons = deriveLessons(userRows, edits);
      await saveLessons(client, userId, lessons);
      if (lessons.length > 0) withLessons += 1;
    } catch (error) {
      failed += 1;
      logger.warn("[ANALYZE-RESULTS] Business skipped", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return json({ businesses, withLessons, failed });
});
