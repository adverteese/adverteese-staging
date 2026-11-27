// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

let handler: (req: Request) => Promise<Response>;
const createClientMock = vi.fn();
let deleteMock = vi.fn();
let promoteUpdateMock = vi.fn();
let lookupMock = vi.fn();
let fallbackMock = vi.fn();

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
  deleteMock = vi.fn().mockResolvedValue({ error: null });
  promoteUpdateMock = vi.fn().mockResolvedValue({ error: null });
  lookupMock = vi.fn().mockResolvedValue({
    data: { id: "conn-1", platform: "google_ads", status: "connected", is_default: true },
    error: null,
  });
  fallbackMock = vi.fn().mockResolvedValue({
    data: { id: "conn-2" },
    error: null,
  });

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
      const query = {
        eq: vi.fn(() => query),
        maybeSingle: lookupMock,
        order: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(() => ({
              maybeSingle: fallbackMock,
            })),
          })),
        })),
      };

      return {
        select: () => query,
        delete: () => ({
          eq: () => ({
            eq: () => deleteMock(),
          }),
        }),
        update: () => ({
          eq: () => ({
            eq: () => promoteUpdateMock(),
          }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValue({ auth, from });

  await import("./index.ts");
});

test("deletes user platform connection", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ connectionId: "conn-1" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const payload = await res.json();
  expect(payload.success).toBe(true);
  expect(payload.platform).toBe("google_ads");
  expect(payload.connectionId).toBe("conn-1");

  expect(deleteMock).toHaveBeenCalled();
  expect(promoteUpdateMock).toHaveBeenCalled();
});
