import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const ipBlock = await enforceIpProtection(req, corsHeaders, {
      feature: "admin-job-applications",
    });
    if (ipBlock) return ipBlock;

    let jobId: string | null = null;
    if (req.method === "GET") {
      const url = new URL(req.url);
      jobId = url.searchParams.get("job_id") || url.searchParams.get("jobId");
    } else if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      jobId = body?.job_id ?? body?.jobId ?? null;
    } else {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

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

    const { data: isAdmin, error: roleErr } = await supabaseUser.rpc(
      "verify_admin_role",
      {
        user_uuid: userRes.user.id,
      },
    );
    if (roleErr) {
      logger.error("verify_admin_role error:", roleErr);

      await supabaseAdmin.from("security_audit_log").insert({
        user_id: userRes.user.id,
        action: "admin_access_denied",
        resource_type: "admin-job-applications",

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

    if (!isAdmin) {
      await supabaseAdmin.from("security_audit_log").insert({
        user_id: userRes.user.id,
        action: "unauthorized_admin_access_attempt",
        resource_type: "admin-job-applications",
        metadata: { ip: req.headers.get("x-forwarded-for") || "unknown" },
      });
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    let query = supabaseAdmin
      .from("job_applications")
      .select(
        "id, job_id, name, email, cover_letter, cv_path, created_at, job_openings(title)",
      )
      .order("created_at", { ascending: false });
    if (jobId) query = query.eq("job_id", jobId);

    const { data, error } = await query;
    if (error) throw error;

    const applications = data.map((app) => ({
      id: app.id,
      job_id: app.job_id,
      job_title: app.job_openings?.title,
      applicant_name: app.name,
      applicant_email: app.email,
      cover_letter: app.cover_letter,
      cv_path: app.cv_path,
      created_at: app.created_at,
    }));

    await supabaseAdmin.from("security_audit_log").insert({
      user_id: userRes.user.id,
      action: "admin_job_applications_list",
      resource_type: "job_applications",
      metadata: {
        job_id: jobId,
        count: applications.length,
        ip: req.headers.get("x-forwarded-for") || "unknown",
      },
    });

    return new Response(JSON.stringify({ applications }), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (e) {
    logger.error("admin-job-applications error:", e);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
