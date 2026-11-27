// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { encodeStateToken } from "../_shared/social-connections.ts";

let handler: (req: Request) => Promise<Response>;
const createClientMock = vi.fn();
let userConnectionInsertMock = vi.fn();
let userConnectionSelectMock = vi.fn();
let userConnectionUpdateClearDefaultsMock = vi.fn();
let platformConfigUpsertMock = vi.fn();
let platformConfigRows: Array<Record<string, unknown>> = [];
let profileRole = "admin";
let currentEnv: Record<string, string> = {};

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    handler = fn;
  },
}));

vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

vi.mock("../_shared/cors.ts", () => ({
  getCorsHeaders: () => ({}),
}));

vi.mock("../_shared/logger.ts", () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules();

  userConnectionInsertMock = vi.fn(() => ({
    select: () => ({
      single: () => Promise.resolve({ data: { id: "conn-1" }, error: null }),
    }),
  }));
  userConnectionSelectMock = vi.fn()
    .mockResolvedValueOnce({ data: null, error: null })
    .mockResolvedValue({
      data: {
        id: "conn-1",
        user_id: "u1",
        platform: "google_ads",
        account_id: "1234567890",
        access_token: "token",
        status: "connected",
      },
      error: null,
    });
  userConnectionUpdateClearDefaultsMock = vi.fn().mockResolvedValue({ error: null });
  platformConfigUpsertMock = vi.fn().mockResolvedValue({ error: null });
  platformConfigRows = [];
  profileRole = "admin";

  currentEnv = {
    SUPABASE_URL: "http://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service",
    ALLOWED_ORIGINS: "http://localhost",
    APP_URL: "http://app.local",
    SOCIAL_CONNECT_STATE_SECRET: "state-secret",
    SOCIAL_GOOGLE_TOKEN_URL: "https://oauth.example.com/token",
    SOCIAL_GOOGLE_CLIENT_ID: "google-client-id",
    SOCIAL_GOOGLE_CLIENT_SECRET: "google-client-secret",
    GOOGLE_ADS_DEVELOPER_TOKEN: "dev-token",
  };

  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => currentEnv[name] ?? "",
    },
  };

  (globalThis as Record<string, unknown>).fetch = vi.fn((input: RequestInfo | URL) => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;
    if (url.includes("oauth.example.com/token")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            access_token: "google-access-token",
            refresh_token: "google-refresh-token",
            expires_in: 3600,
            scope: "https://www.googleapis.com/auth/adwords",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    }
    if (url.includes("customers:listAccessibleCustomers")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            resourceNames: ["customers/1234567890", "customers/5555555555"],
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "request-id": "req-1",
            },
          },
        ),
      );
    }
    return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
  });

  const from = vi.fn((table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { role: profileRole },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }

    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () => Promise.resolve({ data: platformConfigRows, error: null }),
          eq: (_field: string, value: string) => ({
            maybeSingle: () =>
              Promise.resolve({
                data:
                  platformConfigRows.find((row) =>
                    typeof row.platform === "string" && row.platform === value
                  ) ?? null,
                error: null,
              }),
          }),
        }),
        upsert: platformConfigUpsertMock,
      } as Record<string, unknown>;
    }

    if (table === "user_platform_connections") {
      const selectChain: Record<string, unknown> = {
        eq: () => selectChain,
        maybeSingle: userConnectionSelectMock,
        order: () => selectChain,
        limit: () => selectChain,
      };
      return {
        select: () => selectChain,
        update: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => userConnectionUpdateClearDefaultsMock(),
            }),
          }),
        }),
        upsert: vi.fn().mockResolvedValue({ error: null }),
        insert: userConnectionInsertMock,
      } as Record<string, unknown>;
    }

    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValue({ from });

  await import("./index.ts");
});

test("stores connected status and redirects to user social connections on default target", async () => {
  const state = await encodeStateToken(
    "u1",
    "google_ads",
    Date.now(),
    "state-secret",
  );
  const req = new Request(
    `http://localhost/functions/v1/social-connect-callback?state=${
      encodeURIComponent(state)
    }`,
    {
      method: "GET",
      headers: { Origin: "http://localhost" },
    },
  );

  const res = await handler(req);
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toContain("/settings/social-connections");
  expect(res.headers.get("location")).toContain("socialConnect=success");
  expect(res.headers.get("location")).toContain("platform=google_ads");
  expect(userConnectionInsertMock).toHaveBeenCalled();
});

test("redirects with invalid_state when state token is malformed", async () => {
  const req = new Request(
    "http://localhost/functions/v1/social-connect-callback?state=bad-token",
    {
      method: "GET",
      headers: { Origin: "http://localhost" },
    },
  );

  const res = await handler(req);
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toContain("socialConnect=error");
  expect(res.headers.get("location")).toContain("reason=invalid_state");
  expect(platformConfigUpsertMock).not.toHaveBeenCalled();
});

test("platform_config target redirects to admin settings and mirrors google credentials", async () => {
  platformConfigRows = [
    {
      platform: "google_ads",
      api_key: "5555555555",
      refresh_token: "existing-refresh-token",
    },
  ];
  const state = await encodeStateToken(
    "u1",
    "google_ads",
    Date.now(),
    "state-secret",
    false,
    "platform_config",
  );
  const req = new Request(
    `http://localhost/functions/v1/social-connect-callback?code=oauth-code&state=${
      encodeURIComponent(state)
    }`,
    {
      method: "GET",
      headers: { Origin: "http://localhost" },
    },
  );

  const res = await handler(req);
  expect(res.status).toBe(302);
  const location = res.headers.get("location") ?? "";
  expect(location).toContain("/admin/platform-settings");
  expect(location).toContain("managedConnect=success");
  expect(location).toContain("platform=google_ads");
  expect(platformConfigUpsertMock).toHaveBeenCalled();
  const [rows] = platformConfigUpsertMock.mock.calls[0] as [Array<Record<string, unknown>>];
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        platform: "google_ads",
        api_key: "5555555555",
        enabled: true,
        client_id: "google-client-id",
        client_secret: "google-client-secret",
      }),
      expect.objectContaining({
        platform: "youtube_ads",
        api_key: "5555555555",
        enabled: true,
        client_id: "google-client-id",
        client_secret: "google-client-secret",
      }),
    ]),
  );
});

test("platform_config target enforces admin role", async () => {
  profileRole = "sub_admin";
  const state = await encodeStateToken(
    "u1",
    "google_ads",
    Date.now(),
    "state-secret",
    false,
    "platform_config",
  );
  const req = new Request(
    `http://localhost/functions/v1/social-connect-callback?state=${
      encodeURIComponent(state)
    }`,
    {
      method: "GET",
      headers: { Origin: "http://localhost" },
    },
  );

  const res = await handler(req);
  expect(res.status).toBe(302);
  const location = res.headers.get("location") ?? "";
  expect(location).toContain("/admin/platform-settings");
  expect(location).toContain("managedConnect=error");
  expect(location).toContain("reason=callback_failed");
  expect(platformConfigUpsertMock).not.toHaveBeenCalled();
});
