import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const ipBlock = await enforceIpProtection(req, corsHeaders, {
      feature: "admin-announcements",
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

    const { data: userRes, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !userRes?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const { data: roleData, error: roleErr } = await supabaseUser.rpc(
      "get_current_user_role",
    );
    if (roleErr) {
      await supabaseAdmin.from("security_audit_log").insert({
        user_id: userRes.user.id,
        action: "admin_access_denied",
        resource_type: "admin-announcements",
        metadata: {
          error: roleErr.message,
          ip: req.headers.get("x-forwarded-for") || "unknown",
        },
      });
      return new Response(JSON.stringify({ error: "Failed role check" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const role = roleData as string | null;
    if (role !== "admin" && role !== "sub_admin") {
      await supabaseAdmin.from("security_audit_log").insert({
        user_id: userRes.user.id,
        action: "unauthorized_admin_access_attempt",
        resource_type: "admin-announcements",
        metadata: { role, ip: req.headers.get("x-forwarded-for") || "unknown" },
      });
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const body = await req.json();
    const action = body?.action as string;
    if (!action || typeof action !== "string") {
      return new Response(JSON.stringify({ error: "Invalid action" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    await supabaseAdmin.from("security_audit_log").insert({
      user_id: userRes.user.id,
      action: `admin_announcements_${action}`,
      resource_type: "announcements",
      metadata: { ip: req.headers.get("x-forwarded-for") || "unknown" },
    });

    if (action === "list") {
      const { data, error } = await supabaseAdmin
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return new Response(JSON.stringify({ announcements: data }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "create") {
      const { announcementData } = body;
      const { data: announcement, error } = await supabaseAdmin
        .from("announcements")
        .insert({
          title: announcementData.title,
          content: announcementData.content,
          type: announcementData.type,
          is_active: announcementData.is_active ?? true,
          starts_at: announcementData.starts_at ?? null,
          ends_at: announcementData.ends_at ?? null,
          target_audience: announcementData.target_audience ?? null,
        })
        .select()
        .single();
      if (error) throw error;

      const { data: users } = await supabaseAdmin.from("profiles").select(
        "user_id",
      );
      if (users && users.length > 0) {
        const notifications = users.map((u) => ({
          user_id: u.user_id,
          type: "announcement",
          title: announcement.title,
          content: announcement.content,
          metadata: {
            announcement_id: announcement.id,
            type: announcement.type,
          },
        }));
        await supabaseAdmin.from("notifications").insert(notifications);
      }

      return new Response(JSON.stringify({ announcement }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "update") {
      const { id, updates } = body;
      const { data, error } = await supabaseAdmin
        .from("announcements")
        .update({ ...updates })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return new Response(JSON.stringify({ announcement: data }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "delete") {
      const { id } = body;
      const { error } = await supabaseAdmin.from("announcements").delete().eq(
        "id",
        id,
      );
      if (error) throw error;
      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (e) {
    logger.error("admin-announcements error:", e);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
