import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import {
  AuthApiError,
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.94.0";

async function findUserReferences(
  client: SupabaseClient,
  userId: string,
): Promise<string[]> {
  try {
    const { data: userTable } = await client
      .from("pg_class")
      .select("oid")
      .eq("relname", "users")
      .maybeSingle();
    if (!userTable?.oid) return [];

    const { data: constraints } = await client
      .from("pg_constraint")
      .select("conrelid")
      .eq("contype", "f")
      .eq("confrelid", userTable.oid);
    if (!constraints) return [];

    const tableOids = constraints.map((c: { conrelid: number }) => c.conrelid);
    if (!tableOids.length) return [];

    const { data: tables } = await client
      .from("pg_class")
      .select("oid, relname")
      .in("oid", tableOids);
    if (!tables) return [];

    const referencingTables: string[] = [];
    for (const t of tables as { relname: string }[]) {
      try {
        const { count } = await client
          .from(t.relname)
          .select("*", { count: "exact", head: true })
          .eq("user_id", userId);
        if (count && count > 0) {
          referencingTables.push(t.relname);
        }
      } catch {
        // ignore table access errors
      }
    }
    return referencingTables;
  } catch {
    return [];
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
  try {
    const ipBlock = await enforceIpProtection(req, corsHeaders, {
      feature: "admin-delete-user",
    });
    if (ipBlock) return ipBlock;

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY",
    )!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    const supabaseUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { data: me, error: meErr } = await supabaseUser.auth.getUser();
    if (meErr || !me?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const { data: callerProfile, error: roleErr } = await supabaseAdmin
      .from("profiles")
      .select("user_id, role")
      .eq("user_id", me.user.id)
      .maybeSingle();
    if (roleErr) {
      logger.error("role check error:", roleErr);
      return new Response(JSON.stringify({ error: "Failed role check" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    if (
      !callerProfile || !["admin", "sub_admin"].includes(callerProfile.role)
    ) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const { user_id } = await req.json().catch(() => ({ user_id: undefined }));
    if (!user_id) {
      return new Response(JSON.stringify({ error: "user_id is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Prevent sub_admin from deleting admin users
    const { data: targetProfile } = await supabaseAdmin
      .from("profiles")
      .select("user_id, role")
      .eq("user_id", user_id)
      .maybeSingle();

    if (targetProfile?.role === "admin" && callerProfile.role !== "admin") {
      return new Response(
        JSON.stringify({
          error: "Insufficient privileges to delete admin user",
        }),
        {
          status: 403,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    // Delete profile first (if exists)
    const { error: profileErr } = await supabaseAdmin
      .from("profiles")
      .delete()
      .eq("user_id", user_id);
    if (profileErr) {
      logger.error("delete profile error:", profileErr);
      return new Response(
        JSON.stringify({ error: "Failed to delete profile" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    const { error: logErr } = await supabaseAdmin.from("security_audit_log")
      .insert({
        user_id: me.user.id,
        action: "admin_delete_user",
        resource_type: "auth",
        resource_id: user_id,
      });
    if (logErr) {
      logger.error("audit log error:", logErr);
      return new Response(JSON.stringify({ error: "Failed to log action" }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Delete auth user (hard delete)
    const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(
      user_id,
    );
    if (delErr) {
      logger.error("deleteUser error:", delErr);
      if (
        delErr instanceof AuthApiError && delErr.code === "unexpected_failure"
      ) {
        const tables = await findUserReferences(supabaseAdmin, user_id);
        return new Response(
          JSON.stringify({
            error:
              "Failed to delete auth user. Remove related rows referencing this user before retrying.",
            tables,
          }),
          {
            status: 500,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          },
        );
      }
      return new Response(
        JSON.stringify({ error: "Failed to delete auth user" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (e) {
    logger.error("admin-delete-user error:", e);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
