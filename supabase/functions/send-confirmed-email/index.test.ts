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

test("sends confirmation email with user metadata", async () => {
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

  expect(sendMock).toHaveBeenCalled();
  const payload = sendMock.mock.calls[0][0];
  expect(payload.to).toEqual(["user@example.com"]);
  expect(payload.subject).toBe("Email confirmed");
  expect(payload.html).toContain("John");
  expect(payload.html).toContain("Doe");
});
