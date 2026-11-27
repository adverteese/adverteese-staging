// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

let handler: (req: Request) => Promise<Response>;
const createClientMock = vi.fn();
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
  currentEnv = {
    SUPABASE_URL: "http://supabase.test",
    SUPABASE_ANON_KEY: "anon",
    ALLOWED_ORIGINS: "http://localhost",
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
    if (table === "user_platform_connections") {
      const selectChain = {
        eq: vi.fn(),
        maybeSingle: vi.fn(async () => ({
          data: {
            id: "conn-2",
            platform: "google_ads",
            status: "connected",
          },
          error: null,
        })),
      };
      selectChain.eq.mockReturnValue(selectChain);
      return {
        select: () => selectChain,
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => Promise.resolve({ error: null })),
          })),
        })),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValue({ auth, from });

  await import("./index.ts");
});

test("sets a connected account as default", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ connectionId: "conn-2" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.connectionId).toBe("conn-2");
  expect(payload.platform).toBe("google_ads");
});
