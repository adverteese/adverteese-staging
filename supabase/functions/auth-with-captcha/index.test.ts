// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const createClientMock = vi.fn();
vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

vi.mock("https://esm.sh/otpauth@9.2.2", () => ({
  TOTP: class {
    // Keep test behavior deterministic; tests that exercise 2FA can override as needed.
    validate() {
      return 0;
    }
  },
}));
vi.mock(
  "https://deno.land/x/zod@v3.23.8/mod.ts",
  async () => await import("zod"),
);

vi.mock("../_shared/cors.ts", () => ({
  getCorsHeaders: () => ({}),
}));

vi.mock("../_shared/logger.ts", () => ({
  default: { warn: vi.fn(), error: vi.fn() },
}));

vi.mock("../_shared/rate-limit.ts", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
  resetRateLimit: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../_shared/hcaptcha.ts", () => ({
  verifyCaptcha: vi.fn().mockResolvedValue(true),
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    handler = fn;
  },
}));

let handler: (req: Request) => Promise<Response>;

const loadHandler = async (
  env: Record<string, string | undefined> = {},
): Promise<typeof handler> => {
  handler = undefined as any;

  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        if (name === "ALLOWED_ORIGINS") return "http://localhost";
        if (Object.prototype.hasOwnProperty.call(env, name)) {
          return env[name];
        }
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_ANON_KEY":
            return "anon";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "HCAPTCHA_SECRET_KEY":
            return "hcaptcha";
          default:
            return "";
        }
      },
    },
  } as any;

  await import("./index.ts");
  return handler;
};

beforeEach(() => {
  vi.clearAllMocks();
  createClientMock.mockReset();
  vi.resetModules();
});

test("signs up user via admin createUser", async () => {
  const createUserMock = vi.fn().mockResolvedValue({
    data: { user: { id: "u1" } },
    error: null,
  });
  const upsertMock = vi.fn().mockResolvedValue({ error: null });
  const getUserByEmailMock = vi.fn().mockResolvedValue({
    data: { user: null },
    error: null,
  });
  const supabaseAnon = { auth: { signInWithPassword: vi.fn() } } as any;
  const supabaseAdmin = {
    auth: {
      admin: { getUserByEmail: getUserByEmailMock, createUser: createUserMock },
    },
    from: () => ({ upsert: upsertMock }),
  } as any;
  createClientMock.mockImplementation((url: string, key: string) =>
    key === "service" ? supabaseAdmin : supabaseAnon
  );

  const handler = await loadHandler();
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "signUp",
      email: "user@example.com",
      password: "pass",
      token: "captcha",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ success: true });
  expect(getUserByEmailMock).toHaveBeenCalledWith("user@example.com");
  expect(createUserMock).toHaveBeenCalledWith({
    email: "user@example.com",
    password: "pass",
    email_confirm: false,
    user_metadata: { first_name: "", last_name: "" },
  });
  expect(upsertMock).toHaveBeenCalledWith(
    {
      user_id: "u1",
      email: "user@example.com",
      first_name: "",
      last_name: "",
    },
    { onConflict: "user_id" },
  );
});

test("returns 409 when email already registered", async () => {
  const getUserByEmailMock = vi.fn().mockResolvedValue({
    data: { user: { id: "u-existing", email: "user@example.com" } },
    error: null,
  });
  const createUserMock = vi.fn();
  const supabaseAnon = { auth: { signInWithPassword: vi.fn() } } as any;
  const supabaseAdmin = {
    auth: { admin: { getUserByEmail: getUserByEmailMock, createUser: createUserMock } },
    from: () => ({ upsert: vi.fn() }),
  } as any;
  createClientMock.mockImplementation((url: string, key: string) =>
    key === "service" ? supabaseAdmin : supabaseAnon
  );

  const handler = await loadHandler();
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "signUp",
      email: "user@example.com",
      password: "pass",
      token: "captcha",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "Email already registered" });
  expect(createUserMock).not.toHaveBeenCalled();
});

test("returns 503 when service role key is missing", async () => {
  createClientMock.mockImplementation(() => ({ auth: { signInWithPassword: vi.fn() } }) as any);

  const handler = await loadHandler({ SUPABASE_SERVICE_ROLE_KEY: undefined });
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "signUp",
      email: "user@example.com",
      password: "pass",
      token: "captcha",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(503);
  const body = await res.json();
  expect(body.error).toBe("Authentication service is temporarily unavailable. Please try again.");
});

test("returns weak password validation error from admin createUser", async () => {
  const createUserMock = vi.fn().mockResolvedValue({
    data: null,
    error: { message: "Password should be at least 8 characters", status: 400 },
  });
  const getUserByEmailMock = vi.fn().mockResolvedValue({
    data: { user: null },
    error: null,
  });
  const supabaseAnon = { auth: { signInWithPassword: vi.fn() } } as any;
  const supabaseAdmin = {
    auth: { admin: { getUserByEmail: getUserByEmailMock, createUser: createUserMock } },
    from: () => ({ upsert: vi.fn() }),
  } as any;
  createClientMock.mockImplementation((url: string, key: string) =>
    key === "service" ? supabaseAdmin : supabaseAnon
  );

  const handler = await loadHandler();
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "signUp",
      email: "user@example.com",
      password: "weak",
      token: "captcha",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({
    error: "Password is too weak. Please choose a stronger password.",
  });
});

test("returns 503 on retryable admin createUser failures", async () => {
  const createUserMock = vi.fn().mockResolvedValue({
    data: null,
    error: {
      __isAuthError: true,
      name: "AuthRetryableFetchError",
      status: 504,
      message: "gateway timeout",
    },
  });
  const getUserByEmailMock = vi.fn().mockResolvedValue({
    data: { user: null },
    error: null,
  });
  const supabaseAnon = { auth: { signInWithPassword: vi.fn() } } as any;
  const supabaseAdmin = {
    auth: { admin: { getUserByEmail: getUserByEmailMock, createUser: createUserMock } },
    from: () => ({ upsert: vi.fn() }),
  } as any;
  createClientMock.mockImplementation((url: string, key: string) =>
    key === "service" ? supabaseAdmin : supabaseAnon
  );

  const handler = await loadHandler();
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "signUp",
      email: "retry-fail@example.com",
      password: "pass",
      token: "captcha",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({
    error: "Authentication service is temporarily unavailable. Please try again.",
  });
});

test("logs and returns error when user profile fetch fails", async () => {
  const signInMock = vi.fn().mockResolvedValue({
    data: { user: { id: "u1" }, session: { access_token: "tok" } },
    error: null,
  });
  const maybeSingleMock = vi.fn().mockResolvedValue({
    data: null,
    error: { message: "db error" },
  });
  const supabaseAnon = { auth: { signInWithPassword: signInMock } } as any;
  const userClient = {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: maybeSingleMock }),
      }),
    }),
  } as any;
  createClientMock.mockImplementation((
    url: string,
    key: string,
    options?: any,
  ) => options && options.global ? userClient : supabaseAnon);

  const handler = await loadHandler();
  const logger = (await import("../_shared/logger.ts")).default as any;
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "signIn",
      email: "user@example.com",
      password: "pass",
      token: "captcha",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "Unable to complete sign in. Please try again." });
  expect(logger.error).toHaveBeenCalledWith(
    "Error fetching user profile",
    "db error",
  );
});

test("returns clearer error when profile is missing", async () => {
  const signInMock = vi.fn().mockResolvedValue({
    data: { user: { id: "u1" }, session: { access_token: "tok" } },
    error: null,
  });
  const maybeSingleMock = vi.fn().mockResolvedValue({
    data: null,
    error: null,
  });
  const supabaseAnon = { auth: { signInWithPassword: signInMock } } as any;
  const userClient = {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: maybeSingleMock }),
      }),
    }),
  } as any;
  createClientMock.mockImplementation((
    url: string,
    key: string,
    options?: any,
  ) => options && options.global ? userClient : supabaseAnon);

  const handler = await loadHandler();
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "signIn",
      email: "user@example.com",
      password: "pass",
      token: "captcha",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({
    error: "Unable to complete sign in. Please contact support.",
  });
});
