import logger from "../_shared/logger.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { resend } from "../_shared/resend.ts";
import { renderEmail } from "../_shared/email-templates.ts";
import supportTicketTemplate from "../email-templates/support-ticket.ts";

const CATEGORIES = ["technical", "billing", "account", "ads", "feature", "other"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
// At most this many tickets per client per hour (stops accidental or
// abusive floods; a genuine client rarely needs more).
const MAX_TICKETS_PER_HOUR = 5;

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // The caller must be a signed-in client; the ticket is always filed under
    // their own account, never an id supplied in the request.
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Please sign in to create a ticket." }, 401);
    const supabaseUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userRes, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !userRes?.user) {
      return json({ error: "Please sign in to create a ticket." }, 401);
    }
    const user = userRes.user;

    const body = await req.json().catch(() => null) as
      | Record<string, unknown>
      | null;
    const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
    const description = typeof body?.description === "string"
      ? body.description.trim()
      : "";
    const contactEmail = typeof body?.email === "string"
      ? body.email.trim()
      : (user.email ?? "");
    const category = typeof body?.category === "string" &&
        CATEGORIES.includes(body.category)
      ? body.category
      : "other";
    const priority = typeof body?.priority === "string" &&
        PRIORITIES.includes(body.priority)
      ? body.priority
      : "medium";

    if (!subject || subject.length > 200) {
      return json({ error: "Please add a subject (up to 200 characters)." }, 400);
    }
    if (!description || description.length > 5000) {
      return json(
        { error: "Please describe the issue (up to 5000 characters)." },
        400,
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail) || contactEmail.length > 254) {
      return json({ error: "Please enter a valid email address." }, 400);
    }

    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: countError } = await supabaseAdmin
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", since);
    if (countError) {
      logger.error("create-support-ticket: rate check failed", countError);
      return json({ error: "Could not create the ticket. Please try again." }, 500);
    }
    if ((count ?? 0) >= MAX_TICKETS_PER_HOUR) {
      return json(
        {
          error:
            "You've created several tickets in the last hour. Please wait a little, or reply on your existing ticket.",
        },
        429,
      );
    }

    const { data: ticket, error: insertError } = await supabaseAdmin
      .from("support_tickets")
      .insert({
        user_id: user.id,
        contact_email: contactEmail,
        subject,
        description,
        category,
        priority,
      })
      .select("id, created_at")
      .single();
    if (insertError || !ticket) {
      logger.error("create-support-ticket: insert failed", insertError);
      return json({ error: "Could not create the ticket. Please try again." }, 500);
    }

    const ticketRef = `T-${String(ticket.id).slice(0, 8).toUpperCase()}`;

    // Tell admin. If the email fails the ticket is still saved (and visible to
    // the client), so this never fails the request.
    let adminNotified = false;
    if (resend) {
      try {
        const html = renderEmail(
          "New Support Ticket",
          supportTicketTemplate
            .replace("{{ticket_ref}}", escapeHtml(ticketRef))
            .replace("{{email}}", escapeHtml(contactEmail))
            .replace("{{category}}", escapeHtml(category))
            .replace("{{priority}}", escapeHtml(priority))
            .replace("{{subject}}", escapeHtml(subject))
            // Replacer function so "$" in the client's text is never
            // interpreted as a replacement pattern.
            .replace("{{description}}", () => escapeHtml(description)),
          "Sent from the Adverteese in-app Support page",
        );
        await resend.emails.send({
          from: "Adverteese Support <noreply@adverteese.com>",
          to: ["admin@adverteese.com"],
          reply_to: contactEmail,
          subject: `[${priority.toUpperCase()}] Support ticket ${ticketRef}: ${
            subject.replace(/[\r\n]+/g, " ").slice(0, 120)
          }`,
          html,
        });
        adminNotified = true;
      } catch (emailError) {
        logger.error("create-support-ticket: admin email failed", emailError);
      }
    } else {
      logger.error("create-support-ticket: RESEND_API_KEY is not set");
    }

    return json({ success: true, ticketId: ticket.id, ticketRef, adminNotified });
  } catch (error: unknown) {
    logger.error("create-support-ticket: unexpected error", error);
    return json({ error: "Could not create the ticket. Please try again." }, 500);
  }
};

serve(handler);
