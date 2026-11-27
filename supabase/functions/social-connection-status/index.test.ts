// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

let handler: (req: Request) => Promise<Response>;
const createClientMock = vi.fn();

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

  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_ANON_KEY":
            return "anon";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          default:
            return "";
        }
      },
    },
  };

  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "u1" } },
      error: null,
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () => ({
            neq: () =>
              Promise.resolve({
                data: [
                  {
                    id: "conn-1",
                    platform: "google_ads",
                    status: "connected",
                    is_default: true,
                    account_id: "acc-1",
                    account_name: "Main Account",
                    account_full_name: "Jane Doe",
                    account_avatar_url: "https://example.com/avatar.jpg",
                    last_validated_at: "2026-02-13T00:00:00.000Z",
                    last_error: null,
                  },
                ],
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValue({ auth, from });

  await import("./index.ts");
});

test("returns current user social connection status", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: { Authorization: "Bearer token", Origin: "http://localhost" },
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.connections[0]).toEqual({
    id: "conn-1",
    platform: "google_ads",
    status: "connected",
    isDefault: true,
    accountId: "acc-1",
    providerAccountId: null,
    pageId: null,
    instagramActorId: null,
    accountName: "Main Account",
    accountFullName: "Jane Doe",
    accountAvatarUrl: "https://example.com/avatar.jpg",
    lastValidatedAt: "2026-02-13T00:00:00.000Z",
    lastError: null,
    billingStatus: "unknown",
    billingCheckedAt: null,
    billingMessage: null,
    billingEvidence: null,
    authCapabilities: null,
    accessibleAccountsCount: null,
    lastVerifiedScopeSet: [],
  });
  expect(payload.platformGroups).toBeDefined();
});
