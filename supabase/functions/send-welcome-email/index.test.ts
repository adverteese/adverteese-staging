// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const sendMock = vi.fn();
vi.mock("../_shared/resend.ts", () => ({
  resend: { emails: { send: sendMock } },
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    handler = fn;
  },
}));

vi.mock(
  "https://deno.land/x/zod@v3.23.8/mod.ts",
  async () => await import("zod"),
);

let handler: (req: Request) => Promise<Response>;

beforeEach(async () => {
  vi.resetModules();
  sendMock.mockReset();

  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (
        name: string,
      ) => (name === "ALLOWED_ORIGINS" ? "http://localhost" : "test"),
    },
  };

  await import("./index.ts");
});

test("email payload includes user metadata", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: { Origin: "http://localhost" },
    body: JSON.stringify({
      email: "user@example.com",
      first_name: "John",
      last_name: "Doe",
    }),
  });

  await handler(req);

  expect(sendMock).toHaveBeenCalled();
  const payload = sendMock.mock.calls[0][0];
  expect(payload.to).toEqual(["user@example.com"]);
  expect(payload.html).toContain("John");
  expect(payload.html).toContain("Doe");
  expect(payload.html).toContain("https://adverteese.com/dashboard");
});

test("welcome email matches snapshot", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: { Origin: "http://localhost" },
    body: JSON.stringify({
      email: "user@example.com",
      first_name: "John",
      last_name: "Doe",
    }),
  });

  await handler(req);

  const payload = sendMock.mock.calls[0][0];
  expect(payload.html).toMatchSnapshot();
});

test("returns 400 for invalid payload", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: { Origin: "http://localhost" },
    body: JSON.stringify({ email: "not-an-email", first_name: 123 }),
  });

  const res = await handler(req);

  expect(res.status).toBe(400);
  const data = await res.json();
  expect(data.errors).toBeDefined();
  expect(sendMock).not.toHaveBeenCalled();
});
