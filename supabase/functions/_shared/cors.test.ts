import { beforeEach, expect, test } from "vitest";
import { getCorsHeaders } from "./cors.ts";

beforeEach(() => {
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "ALLOWED_ORIGINS":
            return "localhost";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          default:
            return "";
        }
      },
    },
  };
});

test("allows service role requests with missing origin", () => {
  const req = new Request("http://localhost", {
    headers: { Authorization: "Bearer service" },
  });
  const headers = getCorsHeaders(req);
  expect(headers).not.toBeInstanceOf(Response);
});

test("allows explicitly internal requests with missing origin", () => {
  const req = new Request("http://localhost", {
    headers: { "X-Internal-Call": "true" },
  });
  const headers = getCorsHeaders(req);
  expect(headers).not.toBeInstanceOf(Response);
});

test("blocks missing origin without service role or internal flag", () => {
  const req = new Request("http://localhost");
  const res = getCorsHeaders(req);
  expect(res).toBeInstanceOf(Response);
  expect((res as Response).status).toBe(403);
});

test("matches host-only allowed origins against full request origins", () => {
  const req = new Request("http://localhost", {
    headers: { Origin: "http://localhost:3000" },
  });
  const headers = getCorsHeaders(req);
  expect(headers).not.toBeInstanceOf(Response);
});
