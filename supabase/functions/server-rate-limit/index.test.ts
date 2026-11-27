// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

let handler: (req: Request) => Promise<Response>;
const createClientMock = vi.fn();
vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

vi.mock("https://deno.land/std@0.168.0/http/server.ts", () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    handler = fn;
  },
}));

beforeEach(async () => {
  vi.resetModules();
  const kvStore = new Map<string, unknown>();

  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (
        name: string,
      ) => (name === "ALLOWED_ORIGINS" ? "http://localhost" : ""),
    },
    serve: (fn: (req: Request) => Promise<Response>) => {
      handler = fn;
    },
    openKv: vi.fn().mockResolvedValue({
      get: async (key: unknown) => ({
        value: kvStore.get(JSON.stringify(key)),
      }),
      set: async (key: unknown, value: unknown) => {
        kvStore.set(JSON.stringify(key), value);
      },
      delete: async (key: unknown) => {
        kvStore.delete(JSON.stringify(key));
      },
    }),
  };

  await import("./index.ts");
});

test("throttles requests after limit exceeded", async () => {
  const makeReq = () =>
    new Request("http://localhost", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "1.1.1.1",
        Origin: "http://localhost",
      },
      body: JSON.stringify({
        action: "check",
        key: "upload",
        limit: 2,
        windowMs: 1000,
      }),
    });

  const res1 = await handler(makeReq());
  expect(res1.status).toBe(200);

  const res2 = await handler(makeReq());
  expect(res2.status).toBe(200);

  const res3 = await handler(makeReq());
  expect(res3.status).toBe(429);
});
