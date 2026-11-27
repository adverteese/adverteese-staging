import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const ipBlock = await enforceIpProtection(req, corsHeaders, {
      feature: "admin-create-user",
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

    const { data: isAdmin, error: roleErr } = await supabaseUser.rpc(
      "verify_admin_role",
      {
        user_uuid: userRes.user.id,
      },
    );
    if (roleErr) {
      logger.error("Role check error:", roleErr);
      return new Response(JSON.stringify({ error: "Failed role check" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const body = await req.json();
    const { email, first_name, last_name, role = "user", password, invite } =
      body;

    if (!email) {
      return new Response(JSON.stringify({ error: "Email is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    let userId: string | undefined;

    if (invite) {
      const { data: inviteRes, error: inviteErr } = await supabaseAdmin.auth
        .admin.inviteUserByEmail(email, {
          data: { first_name, last_name },
        });
      if (inviteErr || !inviteRes?.user) {
        throw inviteErr || new Error("Failed to invite user");
      }
      userId = inviteRes.user.id;
    } else {
      const createPayload: Record<string, unknown> = {
        email,
        email_confirm: true,
        user_metadata: { first_name, last_name },
      };
      if (password) createPayload.password = password;
      const { data: createRes, error: createErr } = await supabaseAdmin.auth
        .admin.createUser(createPayload);
      if (createErr || !createRes?.user) {
        throw createErr || new Error("Failed to create user");
      }
      userId = createRes.user.id;
    }

    const { error: profileErr } = await supabaseAdmin.from("profiles").insert({
      user_id: userId,
      email,
      first_name,
      last_name,
      role,
      avatar_url: null,
      two_factor_enabled: false,
    });
    if (profileErr) throw profileErr;

    await supabaseAdmin.from("security_audit_log").insert({
      user_id: userRes.user.id,
      action: "admin_create_user",
      resource_type: "auth",
      metadata: {
        target_email: email,
        ip: req.headers.get("x-forwarded-for") || "unknown",
      },
    });

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (e) {
    logger.error("admin-create-user error:", e);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
