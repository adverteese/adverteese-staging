// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const createClientMock = vi.fn();
vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

let handler: (req: Request) => Promise<Response>;
let existingPublications: Array<{ platform: string; status: string }>;

beforeEach(async () => {
  vi.resetModules();
  existingPublications = [];
  (globalThis as Record<string, unknown>).fetch = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({}) });

  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_ANON_KEY":
            return "anon";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          default:
            return "";
        }
      },
    },
    serve: (fn: (req: Request) => Promise<Response>) => {
      handler = fn;
    },
  };

  const supabaseUser = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "admin-user" } },
        error: null,
      }),
    },
    rpc: vi.fn().mockResolvedValue({ data: "admin", error: null }),
  };

  const storedAd = {
    id: "1",
    user_id: "u1",
    title: "Test Ad",
    publishing_platforms: ["google_ads"],
    duration_days: 30,
  };

  const supabaseAdmin = {
    from: (table: string) => {
      switch (table) {
        case "ads":
          return {
            select: (cols: string) => {
              if (cols.includes("profiles(role)")) {
                return {
                  eq: () => ({
                    single: () =>
                      Promise.resolve({
                        data: { ...storedAd, profiles: { role: "admin" } },
                        error: null,
                      }),
                  }),
                };
              }
              return {
                eq: () => ({
                  single: () =>
                    Promise.resolve({ data: storedAd, error: null }),
                }),
              };
            },
            update: () => ({
              eq: () => ({
                select: () => ({
                  single: () =>
                    Promise.resolve({ data: storedAd, error: null }),
                }),
              }),
            }),
          };
        case "notifications":
        case "security_audit_log":
          return {
            insert: () => Promise.resolve({ error: null }),
          };
        case "ad_platform_publications":
          return {
            select: () => ({
              eq: () =>
                Promise.resolve({ data: existingPublications, error: null }),
            }),
          };
        default:
          return {} as Record<string, unknown>;
      }
    },
  };

  createClientMock.mockImplementation((url: string, key: string) =>
    key === "service" ? supabaseAdmin : supabaseUser
  );

  await import("./index.ts");
});

test("publishes stored platforms on approval", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "update_status",
      ad_id: "1",
      status: "approved",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);

  const publishCall = (
    fetch as unknown as { mock: { calls: Array<[string, RequestInit]> } }
  ).mock.calls.find(([url]) => url.includes("publish-to-platforms"));
  expect(publishCall).toBeTruthy();
  const body = JSON.parse(publishCall[1].body);
  expect(body.platforms).toEqual(["google_ads"]);
  expect(publishCall[1].headers.Authorization).toBe("Bearer service");
  expect(publishCall[1].headers["x-internal-call"]).toBe("true");
  expect(publishCall[1].headers.Origin).toBeUndefined();
});

test("skips republishing when platforms are already published", async () => {
  existingPublications.push({ platform: "google_ads", status: "published" });
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "update_status",
      ad_id: "1",
      status: "approved",
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const publishCall = (
    fetch as unknown as { mock: { calls: Array<[string, RequestInit]> } }
  ).mock.calls.find(([url]) => url.includes("publish-to-platforms"));
  expect(publishCall).toBeUndefined();
});

test("returns publishError when publish-to-platforms fails", async () => {
  (fetch as any).mockResolvedValueOnce({
    ok: false,
    json: async () => ({ error: "Publish failed" }),
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "update_status",
      ad_id: "1",
      status: "approved",
    }),
  });

  const res = await handler(req);
  const json = await res.json();
  expect(json.publishError).toBe("Publish failed");
});

test("returns emailError when send-ad-approved-email fails", async () => {
  (fetch as any).mockResolvedValueOnce({ ok: true, json: async () => ({}) })
    .mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "Email failed" }),
    });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "update_status",
      ad_id: "1",
      status: "approved",
    }),
  });

  const res = await handler(req);
  const json = await res.json();
  expect(json.emailError).toBe("Email failed");
});
