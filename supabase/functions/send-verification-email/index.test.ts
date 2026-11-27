// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const sendMock = vi.fn();
const generateLinkMock = vi.fn();

vi.mock("../_shared/resend.ts", () => ({
  resend: { emails: { send: sendMock } },
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    handler = fn;
  },
}));

vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: () => ({
    auth: { admin: { generateLink: generateLinkMock } },
  }),
}));

let handler: (req: Request) => Promise<Response>;

const loadHandler = async (
  env: Record<string, string | undefined> = {},
): Promise<typeof handler> => {
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        if (name === "ALLOWED_ORIGINS") return "http://localhost";
        if (Object.prototype.hasOwnProperty.call(env, name)) {
          return env[name];
        }
        return "test";
      },
    },
  };

  await import("./index.ts");
  return handler;
};

beforeEach(() => {
  vi.resetModules();
  sendMock.mockReset();
  generateLinkMock.mockReset();
  generateLinkMock.mockResolvedValue({
    data: { properties: { confirmation_url: "http://verify-link" } },
    error: null,
  });
  handler = undefined as any;
});

test("verification link included in email payload", async () => {
  const handler = await loadHandler();
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: "user@example.com",
      first_name: "John",
      last_name: "Doe",
    }),
  });

  await handler(req);

  expect(generateLinkMock).toHaveBeenCalledWith({
    type: "signup",
    email: "user@example.com",
  });
  expect(sendMock).toHaveBeenCalled();
  const payload = sendMock.mock.calls[0][0];
  expect(payload.html).toContain("http://verify-link");
});

test("returns 503 when SUPABASE_SERVICE_ROLE_KEY is missing", async () => {
  const handler = await loadHandler({ SUPABASE_SERVICE_ROLE_KEY: undefined });
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: "user@example.com" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(503);
  const body = await res.json();
  expect(body.error).toBe("Email service is temporarily unavailable.");
});

test("returns 503 when RESEND_API_KEY is missing", async () => {
  const handler = await loadHandler({ RESEND_API_KEY: undefined });
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: "user@example.com" }),
  });

  const res = await handler(req);
  expect(res.status).toBe(503);
  const body = await res.json();
  expect(body.error).toBe("Email service is temporarily unavailable.");
});
