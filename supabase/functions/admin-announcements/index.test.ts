// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const createClientMock = vi.fn();
vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

let handler: (req: Request) => Promise<Response>;
import type { Mock } from "vitest";

let insertAnnouncement: Mock;
let selectAnnouncements: Mock;
let updateAnnouncement: Mock;
let deleteAnnouncement: Mock;
let insertNotifications: Mock;

beforeEach(async () => {
  vi.resetModules();
  (globalThis as Record<string, unknown>).fetch = vi.fn();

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

  const profiles = [{ user_id: "u1" }];

  insertAnnouncement = vi.fn(() => ({
    select: () => ({
      single: () =>
        Promise.resolve({
          data: { id: "a1", title: "Test", content: "Body", type: "info" },
          error: null,
        }),
    }),
  }));
  selectAnnouncements = vi.fn(() => ({
    order: () => Promise.resolve({ data: [{ id: "a1" }], error: null }),
  }));
  updateAnnouncement = vi.fn(() => ({
    eq: () => ({
      select: () => ({
        single: () =>
          Promise.resolve({
            data: { id: "a1", title: "Updated", content: "Body", type: "info" },
            error: null,
          }),
      }),
    }),
  }));
  deleteAnnouncement = vi.fn(() => ({
    eq: () => Promise.resolve({ error: null }),
  }));

  insertNotifications = vi.fn().mockResolvedValue({ error: null });

  const supabaseAdmin = {
    from: (table: string) => {
      switch (table) {
        case "announcements":
          return {
            insert: insertAnnouncement,
            select: selectAnnouncements,
            update: updateAnnouncement,
            delete: deleteAnnouncement,
          } as Record<string, unknown>;
        case "profiles":
          return {
            select: vi.fn().mockResolvedValue({ data: profiles, error: null }),
          } as Record<string, unknown>;
        case "notifications":
          return { insert: insertNotifications } as Record<string, unknown>;
        case "security_audit_log":
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
          } as Record<string, unknown>;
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

test("creates announcement and broadcasts notifications", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create",
      announcementData: { title: "Test", content: "Body", type: "info" },
    }),
  });
  const res = await handler(req);
  expect(res.status).toBe(200);
  expect(insertAnnouncement).toHaveBeenCalled();
  expect(insertNotifications).toHaveBeenCalled();
  const notifPayload = insertNotifications.mock.calls[0][0];
  expect(notifPayload).toHaveLength(1);
});

test("lists announcements", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({ action: "list" }),
  });
  const res = await handler(req);
  expect(res.status).toBe(200);
  expect(selectAnnouncements).toHaveBeenCalled();
});

test("updates announcement", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "update",
      id: "a1",
      updates: { title: "Updated" },
    }),
  });
  const res = await handler(req);
  expect(res.status).toBe(200);
  expect(updateAnnouncement).toHaveBeenCalled();
});

test("deletes announcement", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({ action: "delete", id: "a1" }),
  });
  const res = await handler(req);
  expect(res.status).toBe(200);
  expect(deleteAnnouncement).toHaveBeenCalled();
});
