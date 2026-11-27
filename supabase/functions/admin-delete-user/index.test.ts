// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const createClientMock = vi.fn();
vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

let handler: (req: Request) => Promise<Response>;

let auditLogs: any[];
let events: string[];
let logCountAtDeletion: number;

beforeEach(async () => {
  vi.resetModules();
  (globalThis as Record<string, unknown>).fetch = vi.fn();
  auditLogs = [];
  events = [];
  logCountAtDeletion = 0;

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
  };

  const profiles: Record<string, { user_id: string; role: string }> = {
    "admin-user": { user_id: "admin-user", role: "admin" },
    "other-user": { user_id: "other-user", role: "user" },
  };

  const supabaseAdmin = {
    from: (table: string) => {
      switch (table) {
        case "profiles":
          return {
            select: () => ({
              eq: (_c: string, v: string) => ({
                maybeSingle: () =>
                  Promise.resolve({ data: profiles[v], error: null }),
              }),
            }),
            delete: () => ({
              eq: () => Promise.resolve({ error: null }),
            }),
          } as Record<string, unknown>;
        case "security_audit_log":
          return {
            insert: vi.fn(async (payload: any) => {
              events.push("insert");
              auditLogs.push(payload);
              return { error: null };
            }),
          } as Record<string, unknown>;
        default:
          return {} as Record<string, unknown>;
      }
    },
    auth: {
      admin: {
        deleteUser: vi.fn(async (uid: string) => {
          logCountAtDeletion = auditLogs.length;
          events.push("delete");
          auditLogs = auditLogs.filter((l) => l.resource_id !== uid);
          return { error: null };
        }),
      },
    },
  };

  createClientMock.mockImplementation((_url: string, key: string) =>
    key === "service" ? supabaseAdmin : supabaseUser
  );

  await import("./index.ts");
});

test("logs and cascades when deleting another user", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({ user_id: "other-user" }),
  });
  const res = await handler(req);
  expect(res.status).toBe(200);
  expect(events).toEqual(["insert", "delete"]);
  expect(logCountAtDeletion).toBe(1);
  expect(auditLogs).toHaveLength(0);
});

test("logs and cascades when deleting yourself", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({ user_id: "admin-user" }),
  });
  const res = await handler(req);
  expect(res.status).toBe(200);
  expect(events).toEqual(["insert", "delete"]);
  expect(logCountAtDeletion).toBe(1);
  expect(auditLogs).toHaveLength(0);
});
