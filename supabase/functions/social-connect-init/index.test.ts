// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

let handler: (req: Request) => Promise<Response>;
const createClientMock = vi.fn();
let insertMock = vi.fn();
let defaultLookupMock = vi.fn();
let clearDefaultMock = vi.fn();
let platformConfigUpsertMock = vi.fn();
let rpcMock = vi.fn();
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

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules();
  insertMock = vi.fn().mockResolvedValue({ error: null });
  defaultLookupMock = vi.fn().mockResolvedValue({ data: null, error: null });
  clearDefaultMock = vi.fn().mockResolvedValue({ error: null });
  platformConfigUpsertMock = vi.fn().mockResolvedValue({ error: null });
  rpcMock = vi.fn().mockResolvedValue({ data: "admin", error: null });
  currentEnv = {
    SUPABASE_URL: "http://supabase.test",
    SUPABASE_ANON_KEY: "anon",
    ALLOWED_ORIGINS: "http://localhost",
    SOCIAL_CONNECT_MODE: "mock",
    SUPABASE_SERVICE_ROLE_KEY: "service",
  };

  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => currentEnv[name] ?? "",
    },
  };

  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "u1" } },
      error: null,
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                first_name: "Jane",
                last_name: "Doe",
                avatar_url: "https://example.com/avatar.jpg",
              },
              error: null,
            }),
          }),
        }),
      } as Record<string, unknown>;
    }

    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: defaultLookupMock,
                }),
              }),
            }),
          }),
        }),
        update: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => clearDefaultMock(),
            }),
          }),
        }),
        insert: insertMock,
      } as Record<string, unknown>;
    }

    if (table === "platform_configurations") {
      return {
        upsert: platformConfigUpsertMock,
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValue({ auth, from, rpc: rpcMock });

  await import("./index.ts");
});

test("mock mode immediately connects platform", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ platform: "google_ads" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.mode).toBe("mock");
  expect(insertMock).toHaveBeenCalled();
});

test("oauth mode returns provider auth URL", async () => {
  currentEnv.SOCIAL_CONNECT_MODE = "oauth";
  currentEnv.SOCIAL_GOOGLE_AUTH_URL =
    "https://accounts.example.com/oauth/authorize";
  currentEnv.SOCIAL_GOOGLE_CLIENT_ID = "client-123";
  currentEnv.SOCIAL_GOOGLE_SCOPE = "ads.read ads.write";
  currentEnv.SOCIAL_CONNECT_STATE_SECRET = "state-secret";

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ platform: "google_ads" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.mode).toBe("oauth");
  expect(payload.authUrl).toContain("accounts.example.com/oauth/authorize");
  expect(payload.authUrl).toContain("client_id=client-123");
  expect(payload.authUrl).toContain("state=");
  expect(payload.authUrl).toContain("access_type=offline");
  expect(payload.authUrl).toContain("include_granted_scopes=true");
  expect(payload.authUrl).toContain("prompt=consent");
  expect(insertMock).not.toHaveBeenCalled();
});

test("youtube oauth mode requests offline access", async () => {
  currentEnv.SOCIAL_CONNECT_MODE = "oauth";
  currentEnv.SOCIAL_YOUTUBE_AUTH_URL =
    "https://accounts.example.com/oauth/authorize";
  currentEnv.SOCIAL_YOUTUBE_CLIENT_ID = "yt-client-123";
  currentEnv.SOCIAL_YOUTUBE_SCOPE = "https://www.googleapis.com/auth/adwords";
  currentEnv.SOCIAL_CONNECT_STATE_SECRET = "state-secret";

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ platform: "youtube_ads" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.mode).toBe("oauth");
  expect(payload.authUrl).toContain("client_id=yt-client-123");
  expect(payload.authUrl).toContain("access_type=offline");
  expect(payload.authUrl).toContain("include_granted_scopes=true");
  expect(payload.authUrl).toContain("prompt=consent");
  expect(insertMock).not.toHaveBeenCalled();
});

test("tiktok oauth mode omits scope query param", async () => {
  currentEnv.SOCIAL_CONNECT_MODE = "oauth";
  currentEnv.SOCIAL_TIKTOK_AUTH_URL = "https://ads.tiktok.com/marketing_api/auth";
  currentEnv.SOCIAL_TIKTOK_CLIENT_ID = "tt-client-123";
  currentEnv.SOCIAL_TIKTOK_SCOPE = "ads.read,ads.write";
  currentEnv.SOCIAL_CONNECT_STATE_SECRET = "state-secret";

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ platform: "tiktok_ads" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.mode).toBe("oauth");
  expect(payload.authUrl).toContain("ads.tiktok.com/marketing_api/auth");
  expect(payload.authUrl).toContain("client_id=tt-client-123");
  expect(payload.authUrl).toContain("app_id=tt-client-123");
  expect(payload.authUrl).not.toContain("scope=");
  expect(insertMock).not.toHaveBeenCalled();
});

test("platform config target requires admin role", async () => {
  rpcMock.mockResolvedValue({ data: "sub_admin", error: null });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ platform: "google_ads", target: "platform_config" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(403);
  expect(platformConfigUpsertMock).not.toHaveBeenCalled();
});

test("mock mode supports platform_config target", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ platform: "youtube_ads", target: "platform_config" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.target).toBe("platform_config");
  expect(platformConfigUpsertMock).toHaveBeenCalled();
  expect(insertMock).not.toHaveBeenCalled();
});
