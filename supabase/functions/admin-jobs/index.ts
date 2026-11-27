import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { normalizeJobUpdates } from "./utils.ts";

type DenoServeHandler = (req: Request) => Promise<Response> | Response;

interface DenoLike {
  env: {
    get: (key: string) => string | undefined;
  };
  serve: (handler: DenoServeHandler) => void;
}

// @ts-expect-error Deno global is available at runtime in serverless environment
declare const Deno: DenoLike;

if (typeof Deno !== "undefined") {
  Deno.serve(async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (corsHeaders instanceof Response) return corsHeaders;

    try {
      const ipBlock = await enforceIpProtection(req, corsHeaders, {
        feature: "admin-jobs",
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
      const supabaseAdmin = createClient(
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY,
      );

      const { data: userRes, error: userErr } = await supabaseUser.auth
        .getUser();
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
          resource_type: "admin-jobs",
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
          resource_type: "admin-jobs",
          metadata: {
            role,
            ip: req.headers.get("x-forwarded-for") || "unknown",
          },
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
        action: `admin_jobs_${action}`,
        resource_type: "job_openings",
        metadata: { ip: req.headers.get("x-forwarded-for") || "unknown" },
      });

      if (action === "list") {
        const { data, error } = await supabaseAdmin
          .from("job_openings")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw error;
        return new Response(JSON.stringify({ jobs: data }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      if (action === "create") {
        const { jobData } = body;
        const slug = (jobData.slug || jobData.title)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)+/g, "");

        const { data: job, error } = await supabaseAdmin
          .from("job_openings")
          .insert({
            title: jobData.title,
            slug,
            department: jobData.department ?? null,
            description: jobData.description,
            short_description: jobData.short_description ?? null,
            location: jobData.location ?? null,
            employment_type: jobData.employment_type ?? null,
            status: jobData.status ?? "open",
          })
          .select()
          .single();
        if (error) throw error;
        return new Response(JSON.stringify({ job }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      if (action === "update") {
        const { id, updates } = body;
        const updateData = normalizeJobUpdates(updates);

        if (updateData.title && !updateData.slug) {
          updateData.slug = updateData.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)+/g, "");
        }

        const { data, error } = await supabaseAdmin
          .from("job_openings")
          .update({ ...updateData, updated_at: new Date().toISOString() })
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        return new Response(JSON.stringify({ job: data }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      if (action === "close") {
        const { id } = body;
        const { data, error } = await supabaseAdmin
          .from("job_openings")
          .update({ status: "closed", updated_at: new Date().toISOString() })
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        return new Response(JSON.stringify({ job: data }), {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      return new Response(JSON.stringify({ error: "Unknown action" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    } catch (e) {
      logger.error("admin-jobs error:", e);
      return new Response(JSON.stringify({ error: "Internal Server Error" }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
  });
}
