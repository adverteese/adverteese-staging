import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const ipBlock = await enforceIpProtection(req, corsHeaders, {
      feature: "admin-blog",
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
      logger.error("Role check error:", roleErr);
      // Log security event
      await supabaseAdmin.from("security_audit_log").insert({
        user_id: userRes.user.id,
        action: "admin_access_denied",
        resource_type: "admin-blog",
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
      // Log unauthorized access attempt
      await supabaseAdmin.from("security_audit_log").insert({
        user_id: userRes.user.id,
        action: "unauthorized_admin_access_attempt",
        resource_type: "admin-blog",
        metadata: { role, ip: req.headers.get("x-forwarded-for") || "unknown" },
      });
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const body = await req.json();
    const action = body?.action as string;

    // Input validation
    if (!action || typeof action !== "string") {
      return new Response(JSON.stringify({ error: "Invalid action" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Log admin action
    await supabaseAdmin.from("security_audit_log").insert({
      user_id: userRes.user.id,
      action: `admin_blog_${action}`,
      resource_type: "blog",
      metadata: { ip: req.headers.get("x-forwarded-for") || "unknown" },
    });

    if (action === "list_initial") {
      const [
        { data: posts, error: postsErr },
        { data: categories, error: catsErr },
      ] = await Promise.all([
        supabaseAdmin
          .from("blog_posts")
          .select(
            `
            *,
            profiles:author_id (
              first_name,
              last_name,
              email
            )
          `,
          )
          .order("created_at", { ascending: false }),
        supabaseAdmin
          .from("ad_categories")
          .select("*")
          .eq("category_type", "blog")
          .order("name"),
      ]);
      if (postsErr) throw postsErr;
      if (catsErr) throw catsErr;
      return new Response(
        JSON.stringify({ posts, categories, announcements: [] }),
        {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    if (action === "create") {
      const { tags, ...postData } = body.postData;
      const { data: post, error: postError } = await supabaseAdmin
        .from("blog_posts")
        .insert({
          title: postData.title,
          slug: postData.slug,
          content: postData.content,
          excerpt: postData.excerpt,
          category: postData.category,
          is_published: postData.is_published || false,
          is_featured: postData.is_featured || false,
          featured_image_url: postData.featured_image_url,
          author_id: userRes.user.id,
          published_at: postData.is_published ? new Date().toISOString() : null,
          scheduled_for: postData.scheduled_for || null,
          tags: postData.tags || [],
        })
        .select()
        .single();
      if (postError) throw postError;

      if (tags && tags.length > 0) {
        const tagInserts = tags.map((tagId: string) => ({
          post_id: post.id,
          tag_id: tagId,
        }));
        await supabaseAdmin.from("blog_post_tags").insert(tagInserts);
      }

      return new Response(JSON.stringify({ post }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "update") {
      const { tags, ...postData } = body.postData;
      const { error: postError } = await supabaseAdmin
        .from("blog_posts")
        .update({
          title: postData.title,
          slug: postData.slug,
          content: postData.content,
          excerpt: postData.excerpt,
          category: postData.category,
          is_published: postData.is_published,
          is_featured: postData.is_featured,
          featured_image_url: postData.featured_image_url,
          published_at: postData.is_published && !postData.published_at
            ? new Date().toISOString()
            : postData.published_at,
          scheduled_for: postData.scheduled_for || null,
          updated_at: new Date().toISOString(),
          tags: postData.tags || [],
        })
        .eq("id", body.postId);
      if (postError) throw postError;

      if (tags) {
        await supabaseAdmin.from("blog_post_tags").delete().eq(
          "post_id",
          body.postId,
        );
        if (tags.length > 0) {
          const tagInserts = tags.map((tagId: string) => ({
            post_id: body.postId,
            tag_id: tagId,
          }));
          await supabaseAdmin.from("blog_post_tags").insert(tagInserts);
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "get_full_post") {
      const { data: post, error } = await supabaseAdmin
        .from("blog_posts")
        .select(
          `
          *,
          profiles:author_id (
            first_name,
            last_name,
            email
          )
        `,
        )
        .eq("id", body.postId)
        .single();
      if (error) throw error;
      return new Response(JSON.stringify({ post }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "delete") {
      const { error } = await supabaseAdmin.from("blog_posts").delete().eq(
        "id",
        body.postId,
      );
      if (error) throw error;
      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "update_post") {
      const { id, updates } = body;
      const { data, error } = await supabaseAdmin
        .from("blog_posts")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return new Response(JSON.stringify({ post: data }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "delete_post") {
      const { id } = body;
      const { error } = await supabaseAdmin.from("blog_posts").delete().eq(
        "id",
        id,
      );
      if (error) throw error;
      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "create_category") {
      const { categoryData } = body;
      const { data, error } = await supabaseAdmin
        .from("ad_categories")
        .insert({
          name: categoryData.name,
          slug: categoryData.slug,
          category_type: "blog",
          is_active: categoryData.is_active ?? true,
          description: categoryData.description ?? null,
          parent_id: categoryData.parent_id ? categoryData.parent_id : null,
        })
        .select()
        .single();
      if (error) throw error;
      return new Response(JSON.stringify({ category: data }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "update_category") {
      const { id, updates } = body;
      const { data, error } = await supabaseAdmin
        .from("ad_categories")
        .update({
          ...updates,
          category_type: "blog",
          parent_id: updates.parent_id ? updates.parent_id : null,
        })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return new Response(JSON.stringify({ category: data }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (e) {
    logger.error("admin-blog error:", e);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
