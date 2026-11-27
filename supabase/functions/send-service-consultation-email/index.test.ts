// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../_shared/cors.ts", () => ({ getCorsHeaders: () => ({}) }));
vi.mock("../_shared/logger.ts", () => ({
  default: { info: vi.fn(), error: vi.fn() },
}));
vi.mock("../_shared/hcaptcha.ts", () => ({
  verifyCaptcha: vi.fn().mockResolvedValue(true),
}));

const insertMock = vi.fn();
vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: () => ({
    from: () => ({ insert: insertMock }),
  }),
}));

let handler: (req: Request) => Promise<Response>;
vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({
  serve: (fn: typeof handler) => {
    handler = fn;
  },
}));

beforeEach(async () => {
  vi.resetModules();
  insertMock.mockReset();
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        if (name === "HCAPTCHA_SECRET_KEY") return "secret";
        if (name === "SUPABASE_URL") return "http://supabase";
        if (name === "SUPABASE_SERVICE_ROLE_KEY") return "key";
        return "";
      },
    },
  };
  await import("./index.ts");
});

describe("send-service-consultation-email", () => {
  it("queues consultation request", async () => {
    insertMock.mockResolvedValue({ error: null });
    const payload = {
      name: "John",
      email: "john@example.com",
      service: "SEO",
      subcategory: "On-page",
      budget: 1000,
      message: "Help me",
      captchaToken: "token",
    };
    const req = new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const res = await handler(req);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "John",
        email: "john@example.com",
        service: "SEO",
        subcategory: "On-page",
        budget: 1000,
        message: "Help me",
        status: "pending",
      }),
    );
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({
      success: true,
      message: "Consultation request queued",
    });
  });

  it("handles queue insertion errors", async () => {
    insertMock.mockResolvedValue({ error: { message: "fail" } });
    const payload = {
      name: "John",
      email: "john@example.com",
      service: "SEO",
      subcategory: "On-page",
      budget: 1000,
      message: "Help me",
      captchaToken: "token",
    };
    const req = new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const res = await handler(req);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Failed to queue consultation request.");
  });
});
