import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { enforceIpProtection } from "../_shared/ip-protection.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { getAdLimitData } from "./limit-check.ts";
import { ensureInternalCallHeaders } from "../_shared/internal-call.ts";

const MAX_FEATURE_DAYS = 30;

const SENSITIVE_PATTERN =
  /(sk_(?:live|test)_[A-Za-z0-9]+)|([A-Za-z0-9_-]{32,})/gi;

const maskSensitive = (message: string | null | undefined) => {
  if (!message) return message ?? null;
  return message.replace(SENSITIVE_PATTERN, "***");
};

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  try {
    const ipBlock = await enforceIpProtection(req, corsHeaders, {
      feature: "admin-ads",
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

    // User-scoped client to validate the caller and get role via RPC
    const supabaseUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    // Admin client for privileged operations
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
        resource_type: "admin-ads",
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
        resource_type: "admin-ads",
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
      action: `admin_ads_${action}`,
      resource_type: "ads",
      metadata: { ip: req.headers.get("x-forwarded-for") || "unknown" },
    });

    if (action === "list") {
      // First, get ads with profiles and images
      const { data: adsData, error: adsError } = await supabaseAdmin
        .from("ads")
        .select(
          `
          *,
          profiles(first_name, last_name, email, role),
          ad_images (
            id,
            image_url,
            display_order,
            is_primary
          ),
          ad_platform_publications (*)
        `,
        )
        .order("created_at", { ascending: false });

      if (adsError) throw adsError;

      // Then, get subscription data for all users
      const userIds = adsData?.map((ad) => ad.user_id).filter(Boolean) || [];
      const { data: subscriptionsData, error: subsError } = await supabaseAdmin
        .from("user_subscriptions")
        .select(
          `
          user_id,
          status,
          subscription_plans (tier, name)
        `,
        )
        .in("user_id", userIds);

      if (subsError) {
        logger.error("Subscription fetch error:", subsError);
      }

      // Merge the data
      const adsWithSubscriptions = adsData?.map((ad) => {
        const userSubscription = subscriptionsData?.find((sub) =>
          sub.user_id === ad.user_id
        );
        return {
          ...ad,
          user_subscriptions: userSubscription || null,
        };
      });

      return new Response(JSON.stringify({ ads: adsWithSubscriptions }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "update_status") {
      const { ad_id, status, rejection_reason } = body;
      // Both default to false so every existing caller (the dashboard
      // widget, the three quick approve/reject buttons on the main ads
      // page) keeps behaving exactly as before. Only the admin "Edit Ad"
      // support-correction flow sets these explicitly.
      const skipClientEmail = body.skip_client_email === true;
      const notifyUpdateReady = body.notify_update_ready === true;

      const allowedStatuses = [
        "approved",
        "rejected",
        "pending_approval",
        "draft",
        "expired",
      ];
      if (!status || !allowedStatuses.includes(status)) {
        return new Response(
          JSON.stringify({
            error: "Invalid status",
            details: {
              status: `Status must be one of: ${allowedStatuses.join(", ")}`,
            },
          }),
          {
            status: 400,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          },
        );
      }

      let currentAd:
        | {
          id: string;
          user_id: string;
          title: string;
          publishing_platforms: string[] | null;
          duration_days: number | null;
          profiles?: { role?: string | null } | null;
        }
        | null = null;

      // Check user's ad limit before approving
      if (status === "approved") {
        // Get the ad owner and their role + publish config
        const { data: adInfo, error: adInfoError } = await supabaseAdmin
          .from("ads")
          .select(
            "id, user_id, title, publishing_platforms, duration_days, profiles(role)",
          )
          .eq("id", ad_id)
          .single();

        if (adInfoError || !adInfo) {
          return new Response(JSON.stringify({ error: "Ad not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }

        currentAd = adInfo as typeof currentAd;
        const ownerRole = adInfo.profiles?.role;

        // Only enforce limits for non-admin users
        if (ownerRole !== "admin" && ownerRole !== "sub_admin") {
          const { adLimit, approvedCount, subError, countError } =
            await getAdLimitData(
              supabaseAdmin,
              adInfo.user_id,
            );

          if (subError) {
            logger.error("Subscription fetch error:", subError);
          }
          if (countError) {
            logger.error("Ad count fetch error:", countError);
          }

          if (adLimit > 0 && approvedCount >= adLimit) {
            return new Response(
              JSON.stringify({ error: "user_ad_limit_reached" }),
              {
                status: 400,
                headers: { "Content-Type": "application/json", ...corsHeaders },
              },
            );
          }
        }
      }

      let publishError = null;
      let emailError = null;
      if (status === "approved") {
        // Ensure we have the latest ad details for publish decisions
        if (!currentAd) {
          const { data: adDetails, error: fetchError } = await supabaseAdmin
            .from("ads")
            .select("id, user_id, title, publishing_platforms, duration_days")
            .eq("id", ad_id)
            .single();

          if (fetchError || !adDetails) {
            logger.error("Error fetching ad before publishing:", fetchError);
            return new Response(JSON.stringify({ error: "Ad not found" }), {
              status: 404,
              headers: { "Content-Type": "application/json", ...corsHeaders },
            });
          }
          currentAd = adDetails as typeof currentAd;
        }

        const publishablePlatforms: string[] =
          Array.isArray(currentAd.publishing_platforms)
            ? [...currentAd.publishing_platforms]
            : [];
        let shouldPublishToPlatforms = publishablePlatforms.length > 0;

        if (shouldPublishToPlatforms) {
          try {
            const { data: existingPublications, error: publicationsError } =
              await supabaseAdmin
                .from("ad_platform_publications")
                .select("platform, status")
                .eq("ad_id", currentAd.id);
            if (publicationsError) {
              logger.error(
                "Failed to load publication history for ad",
                publicationsError,
              );
            } else if (
              existingPublications && existingPublications.length > 0
            ) {
              const previouslyPublished = new Set(
                existingPublications
                  .filter((pub) =>
                    ["published", "publishing", "paused", "expired"].includes(
                      (pub?.status as string) || "",
                    )
                  )
                  .map((pub) => pub.platform)
                  .filter((platform): platform is string => Boolean(platform)),
              );
              const remaining = publishablePlatforms.filter(
                (platform: string) => !previouslyPublished.has(platform),
              );
              publishablePlatforms.splice(
                0,
                publishablePlatforms.length,
                ...remaining,
              );
              shouldPublishToPlatforms = publishablePlatforms.length > 0;
              if (!shouldPublishToPlatforms) {
                logger.info(
                  "Skipping publish-to-platforms; ad already published to all platforms",
                  { adId: currentAd.id },
                );
              }
            }
          } catch (historyError) {
            logger.error("Error checking publication history", historyError);
          }
        }

        if (shouldPublishToPlatforms) {
          try {
            const publishRes = await fetch(
              `${SUPABASE_URL}/functions/v1/publish-to-platforms`,
              {
                method: "POST",
                headers: ensureInternalCallHeaders({
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
                }),
                body: JSON.stringify({
                  adId: currentAd.id,
                  userId: currentAd.user_id,
                  platforms: publishablePlatforms,
                  duration: currentAd.duration_days || 30,
                }),
              },
            );
            if (!publishRes.ok) {
              const errBody = await publishRes.json().catch(() => null);
              publishError = maskSensitive(
                (errBody && (errBody.error || errBody.message)) ||
                  `publish-to-platforms request failed (${publishRes.status})`,
              );
            }
          } catch (pubErr) {
            const rawMessage = pubErr instanceof Error
              ? pubErr.message
              : String(pubErr);
            publishError = maskSensitive(rawMessage);
            logger.error("publish-to-platforms error:", pubErr);
          }
        }
      }

      const { data, error } = await supabaseAdmin
        .from("ads")
        .update({
          status,
          rejection_reason: rejection_reason ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", ad_id)
        .select()
        .single();

      // The database logs every status change itself. Because this function
      // uses the service role, it can't tell who acted, so record the admin
      // on the entry that was just written. Best effort: never blocks.
      if (!error) {
        const { error: historyError } = await supabaseAdmin
          .from("ad_status_history")
          .update({ changed_by: userRes.user.id })
          .eq("ad_id", ad_id)
          .eq("to_status", status)
          .is("changed_by", null)
          .gte("created_at", new Date(Date.now() - 60_000).toISOString());
        if (historyError) {
          logger.warn("Could not record acting admin on status history", historyError);
        }
      }

      if (error) {
        logger.error("Failed to update ad status", error);
        return new Response(
          JSON.stringify({ error: "Failed to update ad status" }),
          {
            status: 500,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          },
        );
      }
      if (!data) {
        return new Response(JSON.stringify({ error: "Ad not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const adForNotifications = data ?? currentAd;

      if (status === "approved" && adForNotifications) {
        const { error: notifError } = await supabaseAdmin.from("notifications")
          .insert({
            user_id: adForNotifications.user_id,
            type: "ad_approved",
            title: "Ad Approved",
            content: `Your ad "${adForNotifications.title}" has been approved.`,
            metadata: { ad_id: adForNotifications.id },
          });
        if (notifError) {
          logger.error("Notification insert error:", notifError);
        }

        // Skipped only when admin explicitly says the client already knows
        // in real time (e.g. confirmed live on a support chat) — the
        // in-app notification above still records it either way.
        if (!skipClientEmail) {
          try {
            const emailRes = await fetch(
              `${SUPABASE_URL}/functions/v1/send-ad-approved-email`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
                },
                body: JSON.stringify({
                  user_id: adForNotifications.user_id,
                  ad_title: adForNotifications.title,
                }),
              },
            );
            if (!emailRes.ok) {
              const errBody = await emailRes.json().catch(() => null);
              emailError = maskSensitive(
                (errBody && (errBody.error || errBody.message)) ||
                  `send-ad-approved-email request failed (${emailRes.status})`,
              );
            }
          } catch (emailErr) {
            const rawMessage = emailErr instanceof Error
              ? emailErr.message
              : String(emailErr);
            emailError = maskSensitive(rawMessage);
            logger.error("send-ad-approved-email error:", emailErr);
          }
        }
      }

      // Admin sent a correction back to the client for their own review
      // instead of publishing it directly (the "ticket" path) — let them
      // know it's ready, since pending_approval otherwise has no
      // notification of its own (new ad submissions land there silently).
      if (status === "pending_approval" && notifyUpdateReady && adForNotifications) {
        const { error: notifError } = await supabaseAdmin.from("notifications")
          .insert({
            user_id: adForNotifications.user_id,
            type: "ad_update_ready",
            title: "Your Update Is Ready",
            content:
              `Your requested update to "${adForNotifications.title}" is ready for your review.`,
            metadata: { ad_id: adForNotifications.id },
          });
        if (notifError) {
          logger.error("Notification insert error:", notifError);
        }

        try {
          const emailRes = await fetch(
            `${SUPABASE_URL}/functions/v1/send-ad-update-ready-email`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
              },
              body: JSON.stringify({
                user_id: adForNotifications.user_id,
                ad_title: adForNotifications.title,
              }),
            },
          );
          if (!emailRes.ok) {
            const errBody = await emailRes.json().catch(() => null);
            emailError = maskSensitive(
              (errBody && (errBody.error || errBody.message)) ||
                `send-ad-update-ready-email request failed (${emailRes.status})`,
            );
          }
        } catch (emailErr) {
          const rawMessage = emailErr instanceof Error
            ? emailErr.message
            : String(emailErr);
          emailError = maskSensitive(rawMessage);
          logger.error("send-ad-update-ready-email error:", emailErr);
        }
      }

      if (status === "rejected" && adForNotifications) {
        const { error: notifError } = await supabaseAdmin.from("notifications")
          .insert({
            user_id: adForNotifications.user_id,
            type: "ad_rejected",
            title: "Ad Not Approved",
            content: rejection_reason
              ? `Your ad "${adForNotifications.title}" was not approved: ${rejection_reason}`
              : `Your ad "${adForNotifications.title}" was not approved.`,
            metadata: { ad_id: adForNotifications.id },
          });
        if (notifError) {
          logger.error("Notification insert error:", notifError);
        }

        try {
          const emailRes = await fetch(
            `${SUPABASE_URL}/functions/v1/send-ad-rejected-email`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
              },
              body: JSON.stringify({
                user_id: adForNotifications.user_id,
                ad_title: adForNotifications.title,
                rejection_reason: rejection_reason ?? null,
              }),
            },
          );
          if (!emailRes.ok) {
            const errBody = await emailRes.json().catch(() => null);
            emailError = maskSensitive(
              (errBody && (errBody.error || errBody.message)) ||
                `send-ad-rejected-email request failed (${emailRes.status})`,
            );
          }
        } catch (emailErr) {
          const rawMessage = emailErr instanceof Error
            ? emailErr.message
            : String(emailErr);
          emailError = maskSensitive(rawMessage);
          logger.error("send-ad-rejected-email error:", emailErr);
        }
      }

      return new Response(
        JSON.stringify({ ad: data, publishError, emailError }),
        {
          headers: { "Content-Type": "application/json", ...corsHeaders },
        },
      );
    }

    // A person confirms they have looked at an ad about an age-restricted
    // product, so publishing is allowed to continue.
    if (action === "mark_age_reviewed") {
      const adId = typeof body?.ad_id === "string" ? body.ad_id : "";
      if (!adId) {
        return new Response(JSON.stringify({ error: "ad_id is required" }), {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
      const { data: current, error: currentError } = await supabaseAdmin
        .from("ads")
        .select("compliance_flags")
        .eq("id", adId)
        .single();
      if (currentError) throw currentError;
      const existing =
        current?.compliance_flags && typeof current.compliance_flags === "object" &&
          !Array.isArray(current.compliance_flags)
          ? current.compliance_flags as Record<string, unknown>
          : {};
      const { error: updateError } = await supabaseAdmin
        .from("ads")
        .update({
          compliance_flags: {
            ...existing,
            age_restricted_reviewed: true,
            age_reviewed_by: userRes.user.id,
            age_reviewed_at: new Date().toISOString(),
          },
        })
        .eq("id", adId);
      if (updateError) throw updateError;
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "update") {
      const { id, updates } = body;
      const { data, error } = await supabaseAdmin
        .from("ads")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return new Response(JSON.stringify({ ad: data }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "bulk_delete") {
      const ids = Array.isArray(body?.ids)
        ? body.ids.filter((value: unknown): value is string =>
          typeof value === "string"
        )
        : [];

      if (ids.length === 0) {
        return new Response(JSON.stringify({ error: "No ad ids provided" }), {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const { error } = await supabaseAdmin.from("ads").delete().in("id", ids);
      if (error) throw error;

      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "feature") {
      const adId = body?.id as string | undefined;
      const shouldFeature = Boolean(body?.featured);
      const rawDays = body?.days;

      if (!adId || typeof adId !== "string") {
        return new Response(JSON.stringify({ error: "Ad id is required" }), {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const { data: currentAd, error: currentError } = await supabaseAdmin
        .from("ads")
        .select("id, featured_until")
        .eq("id", adId)
        .single();

      if (currentError) throw currentError;
      if (!currentAd) {
        return new Response(JSON.stringify({ error: "Ad not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      let updates: Record<string, unknown>;

      if (shouldFeature) {
        const requestedDays =
          typeof rawDays === "number" && Number.isFinite(rawDays) && rawDays > 0
            ? Math.min(Math.trunc(rawDays), MAX_FEATURE_DAYS)
            : 7;
        const now = new Date();
        let baseDate = now;
        if (currentAd.featured_until) {
          const existing = new Date(currentAd.featured_until);
          if (!Number.isNaN(existing.getTime()) && existing > now) {
            baseDate = existing;
          }
        }

        const newExpiry = new Date(baseDate);
        newExpiry.setDate(newExpiry.getDate() + requestedDays);

        updates = {
          is_featured: true,
          featured_until: newExpiry.toISOString(),
          featured_days: requestedDays,
          featured_payment_status: "completed",
          featured_payment_reference: "admin-manual",
          featured_purchased_at: new Date().toISOString(),
        };
      } else {
        updates = {
          is_featured: false,
          featured_until: null,
          featured_days: null,
          featured_payment_status: null,
          featured_payment_reference: null,
          featured_purchased_at: null,
        };
      }

      const { data: updatedAd, error: updateError } = await supabaseAdmin
        .from("ads")
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq("id", adId)
        .select(
          `
          *,
          profiles(first_name, last_name, email, role),
          ad_images (
            id,
            image_url,
            display_order,
            is_primary
          ),
          ad_platform_publications (*)
        `,
        )
        .single();

      if (updateError) throw updateError;

      return new Response(JSON.stringify({ ad: updatedAd }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "delete") {
      const { id } = body;
      const { error } = await supabaseAdmin.from("ads").delete().eq("id", id);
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
    logger.error("admin-ads error:", e);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
