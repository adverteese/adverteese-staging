import { getCorsHeaders } from "../_shared/cors.ts";
import logger from "../_shared/logger.ts";
import { checkRateLimit, resetRateLimit } from "../_shared/rate-limit.ts";
import { verifyCaptcha } from "../_shared/hcaptcha.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.94.0";
import { TOTP } from "https://esm.sh/otpauth@9.2.2";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";

const AuthRequestSchema = z.object({
  action: z.enum(["signIn", "signUp"]),
  email: z.string().email(),
  password: z.string().min(1),
  token: z.string().min(1),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  twoFactorCode: z.string().optional(),
});

const jsonResponse = (
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });

const GENERIC_SIGN_UP_ERROR = "Unable to create account. Please try again.";
const GENERIC_SIGN_IN_ERROR = "Unable to complete sign in. Please try again.";
const AUTH_SERVICE_TEMPORARY_ERROR =
  "Authentication service is temporarily unavailable. Please try again.";
const SIGNIN_RETRY_DELAYS_MS = [150, 350, 700];

interface AuthErrorLike {
  __isAuthError?: boolean;
  name?: string;
  status?: number;
  message?: string;
}

const isAlreadyRegisteredMessage = (message: string): boolean => {
  const lower = message.toLowerCase();
  return lower.includes("already registered") ||
    lower.includes("already exists") ||
    lower.includes("already in use");
};

const isWeakPasswordMessage = (message: string): boolean => {
  const lower = message.toLowerCase();
  return lower.includes("password") &&
    (lower.includes("weak") || lower.includes("short") ||
      lower.includes("at least"));
};

const getErrorMessage = (error: unknown): string => {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? message : String(message ?? "");
  }
  return "";
};

const isRetryableAuthError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const authError = error as AuthErrorLike;
  const name = (authError.name || "").toLowerCase();
  const message = (authError.message || "").toLowerCase();
  const status = authError.status;

  if (name.includes("retryable")) return true;
  if (status === 408 || status === 429) return true;
  if (typeof status === "number" && status >= 500) return true;
  if (message.includes("timeout") || message.includes("temporarily unavailable")) return true;
  return false;
};

async function retryAuthOperation<T>(
  label: string,
  operation: () => Promise<{ data: T; error: unknown }>,
  delaysMs: number[],
): Promise<{ data: T; error: unknown }> {
  let result = await operation();
  for (let attempt = 0; attempt < delaysMs.length; attempt += 1) {
    if (!result.error || !isRetryableAuthError(result.error)) {
      return result;
    }
    const delayMs = delaysMs[attempt];
    logger.warn(`${label} retryable error, retrying`, {
      attempt: attempt + 1,
      delayMs,
      error:
        result.error && typeof result.error === "object"
          ? {
            name: (result.error as AuthErrorLike).name,
            status: (result.error as AuthErrorLike).status,
          }
          : undefined,
    });
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    result = await operation();
  }
  return result;
}

async function getUserIdByEmail(admin: any, email: string): Promise<string | undefined> {
  try {
    if (typeof admin.auth.admin.getUserByEmail === "function") {
      const { data } = await admin.auth.admin.getUserByEmail(email);
      return data?.user?.id;
    }
    const { data } = await admin.auth.admin.listUsers();
    return data?.users?.find(
      (u: { id?: string; email?: string }) =>
        u.email?.toLowerCase() === email.toLowerCase(),
    )?.id;
  } catch (lookupError) {
    logger.warn("Admin email lookup failed", {
      message: getErrorMessage(lookupError),
    });
    return undefined;
  }
}

async function createUserWithAdmin(
  admin: any,
  email: string,
  password: string,
  firstName?: string,
  lastName?: string,
): Promise<{ userId?: string; alreadyExists?: boolean; error?: unknown }> {
  try {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: false,
      user_metadata: {
        first_name: firstName || "",
        last_name: lastName || "",
      },
    });

    if (error) {
      const message = getErrorMessage(error);
      if (isAlreadyRegisteredMessage(message)) {
        return { alreadyExists: true };
      }
      return { error };
    }

    return { userId: data?.user?.id };
  } catch (error) {
    return { error };
  }
}

const getClientIp = (req: Request): string | undefined => {
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }

  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();

  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  return undefined;
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (corsHeaders instanceof Response) return corsHeaders;

  const limit = 5;
  const windowMs = 60_000;
  const { allowed, message } = await checkRateLimit(
    req,
    "auth-with-captcha",
    limit,
    windowMs,
  );
  if (!allowed) {
    return new Response(JSON.stringify({ error: message }), {
      status: 429,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const hcaptchaSecret = Deno.env.get("HCAPTCHA_SECRET_KEY");

  if (!supabaseUrl || !anonKey || !hcaptchaSecret) {
    const missing = [] as string[];
    if (!supabaseUrl) missing.push("SUPABASE_URL");
    if (!anonKey) missing.push("SUPABASE_ANON_KEY");
    if (!hcaptchaSecret) missing.push("HCAPTCHA_SECRET_KEY");
    logger.error("Missing auth-with-captcha environment variables", { missing });
    return jsonResponse(
      { error: "Authentication service is temporarily unavailable." },
      500,
      corsHeaders,
    );
  }

  // Use anon key for auth flows; elevate only when necessary and available
  const supabase = createClient(supabaseUrl, anonKey);

  try {
    const raw = await req.json();
    const payload = { ...raw, token: raw.token ?? raw.captchaToken };
    const parsed = AuthRequestSchema.safeParse(payload);
    if (!parsed.success) {
      const errors = parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));
      logger.warn("Validation failed for auth-with-captcha", { errors });
      return new Response(JSON.stringify({ errors }), {
        status: 422,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }
    const {
      action,
      email,
      password,
      token,
      firstName,
      lastName,
      twoFactorCode,
    } = parsed.data;

    // Use shared hCaptcha verifier (reads secret from env)
    const captchaValid = await verifyCaptcha(token, getClientIp(req));
    if (!captchaValid) {
      return new Response(JSON.stringify({ error: "Invalid captcha" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "signUp") {
      if (!serviceRoleKey) {
        logger.error(
          "Cannot create signup user because service role key is missing",
        );
        return jsonResponse({ error: AUTH_SERVICE_TEMPORARY_ERROR }, 503, corsHeaders);
      }

      const admin = createClient(supabaseUrl, serviceRoleKey);
      const existingUserId = await getUserIdByEmail(admin, email);
      if (existingUserId) {
        return jsonResponse({ error: "Email already registered" }, 409, corsHeaders);
      }

      const {
        userId,
        alreadyExists,
        error: createUserError,
      } = await createUserWithAdmin(
        admin,
        email,
        password,
        firstName,
        lastName,
      );

      if (alreadyExists) {
        return jsonResponse({ error: "Email already registered" }, 409, corsHeaders);
      }

      if (createUserError) {
        const createUserErrorMessage = getErrorMessage(createUserError);
        if (isWeakPasswordMessage(createUserErrorMessage)) {
          return jsonResponse(
            { error: "Password is too weak. Please choose a stronger password." },
            400,
            corsHeaders,
          );
        }
        if (isRetryableAuthError(createUserError)) {
          logger.warn("Admin createUser failed with retryable auth error", {
            name: (createUserError as AuthErrorLike).name,
            status: (createUserError as AuthErrorLike).status,
          });
          return jsonResponse({ error: AUTH_SERVICE_TEMPORARY_ERROR }, 503, corsHeaders);
        }
        logger.error("Admin createUser failed", createUserError);
        return jsonResponse({ error: GENERIC_SIGN_UP_ERROR }, 400, corsHeaders);
      }

      if (!userId) {
        logger.error("Admin createUser did not return a user id");
        return jsonResponse({ error: AUTH_SERVICE_TEMPORARY_ERROR }, 503, corsHeaders);
      }

      // Ensure a profile row exists for this user (in addition to DB trigger).
      // If a service role key is available, perform a best-effort upsert; otherwise skip.
      try {
        if (userId) {
          const { error: profileError } = await admin.from("profiles").upsert(
            {
              user_id: userId,
              email,
              first_name: firstName || "",
              last_name: lastName || "",
            },
            { onConflict: "user_id" },
          );
          if (profileError) {
            // Log server-side but don't fail signup if profile insert races with trigger
            logger.error("Profile upsert failed after signup", profileError);
          }
        } else {
          logger.warn("Signup succeeded but no user.id returned to upsert profile");
        }
      } catch (profileErr) {
        logger.error(
          "Unexpected error upserting profile after signup",
          profileErr,
        );
      }

      await resetRateLimit(req, "auth-with-captcha");
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (action === "signIn") {
      const { data, error } = await retryAuthOperation(
        "Supabase signInWithPassword",
        () =>
          supabase.auth.signInWithPassword({
            email,
            password,
          }),
        SIGNIN_RETRY_DELAYS_MS,
      );

      if (error || !data.user || !data.session) {
        if (error) {
          if (isRetryableAuthError(error)) {
            return jsonResponse({ error: AUTH_SERVICE_TEMPORARY_ERROR }, 503, corsHeaders);
          }
          logger.warn("Supabase signInWithPassword failed", { message: getErrorMessage(error) });
        }
        return jsonResponse({ error: "Invalid credentials" }, 400, corsHeaders);
      }

      // Use a user-scoped client for RLS-protected reads
      const userClient = createClient(supabaseUrl, anonKey, {
        global: {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
        },
      });

      const { data: profile, error: profileError } = await userClient
        .from("profiles")
        .select("two_factor_enabled")
        .eq("user_id", data.user.id)
        .maybeSingle();

      if (profileError) {
        logger.error("Error fetching user profile", profileError.message);
        return jsonResponse({ error: GENERIC_SIGN_IN_ERROR }, 400, corsHeaders);
      }

      if (!profile) {
        return jsonResponse(
          { error: "Unable to complete sign in. Please contact support." },
          404,
          corsHeaders,
        );
      }

      if (profile?.two_factor_enabled) {
        if (!twoFactorCode) {
          return new Response(JSON.stringify({ requires2FA: true }), {
            status: 200,
            headers: { "Content-Type": "application/json", ...corsHeaders },
          });
        }

        const { data: twoFactorData, error: twoFactorError } = await userClient
          .from("user_two_factor_auth")
          .select("secret, backup_codes, is_enabled")
          .eq("user_id", data.user.id)
          .single();

        if (twoFactorError || !twoFactorData || !twoFactorData.is_enabled) {
          return jsonResponse(
            {
              error:
                "Unable to verify two-factor authentication. Please contact support if this continues.",
            },
            400,
            corsHeaders,
          );
        }

        let isValid = false;
        const totp = new TOTP({ secret: twoFactorData.secret });
        const validation = totp.validate({ token: twoFactorCode, window: 1 });
        if (validation !== null) {
          isValid = true;
        } else if (
          twoFactorData.backup_codes &&
          twoFactorData.backup_codes.includes(twoFactorCode)
        ) {
          isValid = true;
          const updatedCodes = twoFactorData.backup_codes.filter(
            (c: string) => c !== twoFactorCode,
          );
          const { error: updateError } = await supabase
            .from("user_two_factor_auth")
            .update({ backup_codes: updatedCodes })
            .eq("user_id", data.user.id);
          if (updateError) {
            logger.error("Error updating backup codes:", updateError);
          }
        }

        if (!isValid) {
          return jsonResponse({ error: "Invalid authentication code" }, 400, corsHeaders);
        }
      }
      await resetRateLimit(req, "auth-with-captcha");
      return new Response(JSON.stringify({ session: data.session }), {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    return new Response(JSON.stringify({ error: "Invalid action" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: unknown) {
    logger.error("Unhandled auth-with-captcha error", error);
    return jsonResponse(
      { error: "Authentication service is temporarily unavailable." },
      500,
      corsHeaders,
    );
  }
});
