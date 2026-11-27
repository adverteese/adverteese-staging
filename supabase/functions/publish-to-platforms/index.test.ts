// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

let handler: (req: Request) => Promise<Response>;
let testingExports: typeof import("./index.ts").__testing;
const createClientMock = vi.fn();

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    handler = fn;
  },
}));

vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

beforeEach(async () => {
  vi.resetAllMocks();

  (globalThis as Record<string, unknown>).EdgeRuntime = {
    waitUntil: <T>(p: Promise<T>) => p,
  };
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          case "GOOGLE_ADS_DEVELOPER_TOKEN":
            return "dev-token";
          default:
            return "";
        }
      },
    },
  };
  (globalThis as Record<string, unknown>).fetch = vi.fn().mockImplementation(
    () =>
      Promise.resolve(
        new Response(
          JSON.stringify({ resourceNames: ["customers/1234567890"] }),
          {
            status: 200,
            headers: { "request-id": "req-google-access" },
          },
        ),
      ),
  );

  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      error: null,
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "",
                  cta_url: "",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
        update: () => ({
          eq: () => ({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Test", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  first_name: null,
                  last_name: null,
                  email: "fallback@example.com",
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  platform: "google_ads",
                  status: "connected",
                  account_id: "1234567890",
                  access_token: "google-test-token",
                },
                { platform: "facebook_ads", status: "connected" },
                { platform: "instagram_ads", status: "connected" },
                { platform: "tiktok_ads", status: "connected" },
                {
                  platform: "youtube_ads",
                  status: "connected",
                  account_id: "1234567890",
                  access_token: "google-test-token",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValue({ auth, from, rpc, functions });

  const module = await import("./index.ts");
  testingExports = module.__testing;
});

test("buildTikTokSchedule shifts past start time forward and drops invalid end", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-08T12:00:00.000Z"));
  try {
    const schedule = testingExports.buildTikTokSchedule({
      startDate: "2026-03-08T09:00:00.000Z",
      endDate: "2026-03-08T11:00:00.000Z",
    });
    expect(schedule).toBeDefined();
    expect(schedule?.startTime).toBe("2026-03-08T12:02:00.000Z");
    expect(schedule?.endTime).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

test("buildTikTokSchedule preserves a valid future range", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-08T12:00:00.000Z"));
  try {
    const schedule = testingExports.buildTikTokSchedule({
      startDate: "2026-03-08T14:00:00.000Z",
      endDate: "2026-03-08T16:00:00.000Z",
    });
    expect(schedule).toEqual({
      startTime: "2026-03-08T14:00:00.000Z",
      endTime: "2026-03-08T16:00:00.000Z",
    });
  } finally {
    vi.useRealTimers();
  }
});

test("service role request publishes without user auth", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["google_ads"],
      duration: 30,
      platformConfigs: {
        google_ads: {
          locations: "United States",
          keywords: "marketing",
        },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const client = createClientMock.mock.results[0].value;
  expect(client.auth.getUser).not.toHaveBeenCalled();
  expect(client.functions.invoke).toHaveBeenCalledWith(
    "google-ads-integration",
    expect.any(Object),
  );
  const invokeArgs = client.functions.invoke.mock.calls[0][1];
  expect(invokeArgs.headers["x-internal-call"]).toBe("true");
  expect(invokeArgs.body.campaignData.imageUrl).toBe(
    "https://example.com/ad.jpg",
  );
});

test("rejects publish when platform connection is missing", async () => {
  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      error: null,
    }),
  };
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "",
                  cta_url: "",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: [], error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["google_ads"],
      platformConfigs: { google_ads: { locations: "United States" } },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(403);
  const payload = await res.json();
  expect(payload.error).toBe("platform_connection_required");
  expect(payload.missingPlatforms).toEqual(["google_ads"]);
});

test("rejects publish when explicit platform connection id mismatches", async () => {
  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = { invoke: vi.fn() };
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "",
                  cta_url: "",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  id: "conn-good",
                  platform: "google_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["google_ads"],
      platformConfigs: { google_ads: { locations: "United States" } },
      platformConnectionIds: { google_ads: "conn-wrong" },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(403);
  const payload = await res.json();
  expect(payload.error).toBe("platform_connection_mismatch");
  expect(payload.mismatchPlatforms).toEqual(["google_ads"]);
});

test("rejects publish when multiple connected accounts exist without a default", async () => {
  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = { invoke: vi.fn() };
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "",
                  cta_url: "",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  id: "conn-1",
                  platform: "google_ads",
                  status: "connected",
                  is_default: false,
                  billing_status: "verified",
                },
                {
                  id: "conn-2",
                  platform: "google_ads",
                  status: "connected",
                  is_default: false,
                  billing_status: "verified",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["google_ads"],
      platformConfigs: { google_ads: { locations: "United States" } },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(403);
  const payload = await res.json();
  expect(payload.error).toBe("platform_connection_required");
  expect(payload.missingPlatforms).toEqual(["google_ads"]);
  expect(payload.missingPlatformDetails).toEqual([
    {
      platform: "google_ads",
      reason: "default_required",
      connectedCount: 2,
    },
  ]);
});

test("rejects publish when connected billing is enabled and account is not billable", async () => {
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          case "ADS_USE_CONNECTED_ACCOUNT_BILLING":
            return "true";
          default:
            return "";
        }
      },
    },
  };

  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = { invoke: vi.fn() };
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "",
                  cta_url: "",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  id: "conn-google",
                  platform: "google_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "unknown",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["google_ads"],
      platformConfigs: { google_ads: { locations: "United States" } },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(403);
  const payload = await res.json();
  expect(payload.error).toBe("platform_connection_not_billable");
  expect(payload.notBillablePlatforms).toEqual([
    { platform: "google_ads", billingStatus: "unknown" },
  ]);
});

test("uses default connected account ids for publish across all platforms", async () => {
  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      error: null,
    }),
  };
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "Learn more",
                  cta_url: "https://example.com",
                  services: ["Marketing"],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Test", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  first_name: null,
                  last_name: null,
                  email: "fallback@example.com",
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  id: "conn-google-default",
                  platform: "google_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                  account_id: "1234567890",
                  access_token: "google-test-token",
                },
                {
                  id: "conn-google-secondary",
                  platform: "google_ads",
                  status: "connected",
                  is_default: false,
                  billing_status: "verified",
                  account_id: "1111111111",
                  access_token: "google-test-token",
                },
                {
                  id: "conn-facebook-default",
                  platform: "facebook_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                },
                {
                  id: "conn-instagram-default",
                  platform: "instagram_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                },
                {
                  id: "conn-tiktok-default",
                  platform: "tiktok_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                },
                {
                  id: "conn-youtube-default",
                  platform: "youtube_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                  account_id: "1234567890",
                  access_token: "google-test-token",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: [
        "google_ads",
        "facebook_ads",
        "instagram_ads",
        "tiktok_ads",
        "youtube_ads",
      ],
      platformConfigs: {
        google_ads: { locations: "United States" },
        facebook_ads: { locations: "US" },
        instagram_ads: { locations: "US" },
        tiktok_ads: { locations: "US" },
        youtube_ads: { locations: "US" },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);

  const googleCall = functions.invoke.mock.calls.find(
    (call: any[]) => call[0] === "google-ads-integration",
  );
  expect(googleCall?.[1]?.body?.platformConnectionId).toBe(
    "conn-google-default",
  );
  expect(googleCall?.[1]?.body?.credentialMode).toBe("connected_account");

  const facebookAdsCall = functions.invoke.mock.calls.find(
    (call: any[]) =>
      call[0] === "facebook-ads-integration" &&
      call[1]?.body?.platform === "facebook_ads",
  );
  expect(facebookAdsCall?.[1]?.body?.platformConnectionId).toBe(
    "conn-facebook-default",
  );
  expect(facebookAdsCall?.[1]?.body?.credentialMode).toBe("connected_account");

  const instagramAdsCall = functions.invoke.mock.calls.find(
    (call: any[]) =>
      call[0] === "facebook-ads-integration" &&
      call[1]?.body?.platform === "instagram_ads",
  );
  expect(instagramAdsCall?.[1]?.body?.platformConnectionId).toBe(
    "conn-instagram-default",
  );
  expect(instagramAdsCall?.[1]?.body?.credentialMode).toBe("connected_account");

  const tiktokCall = functions.invoke.mock.calls.find(
    (call: any[]) => call[0] === "tiktok-ads-integration",
  );
  expect(tiktokCall?.[1]?.body?.platformConnectionId).toBe(
    "conn-tiktok-default",
  );
  expect(tiktokCall?.[1]?.body?.credentialMode).toBe("connected_account");

  const youtubeCall = functions.invoke.mock.calls.find(
    (call: any[]) => call[0] === "youtube-ads-integration",
  );
  expect(youtubeCall?.[1]?.body?.platformConnectionId).toBe(
    "conn-youtube-default",
  );
  expect(youtubeCall?.[1]?.body?.credentialMode).toBe("connected_account");
});

test("marks TikTok publish as failed when integration returns unsuccessful response", async () => {
  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = {
    invoke: vi.fn((name: string) => {
      if (name === "tiktok-ads-integration") {
        return Promise.resolve({
          data: {
            success: false,
            error: "TikTok Ad API error: identity_type invalid",
            data: {},
          },
          error: null,
        });
      }
      return Promise.resolve({
        data: { success: true, data: {} },
        error: null,
      });
    }),
  };
  const publicationUpdate = vi.fn(() => ({
    eq: () => ({
      eq: () => Promise.resolve({ error: null }),
    }),
  }));
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "Learn more",
                  cta_url: "https://example.com",
                  services: ["Marketing"],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: () => Promise.resolve({ error: null }),
        update: publicationUpdate,
      } as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Test", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  first_name: null,
                  last_name: null,
                  email: "fallback@example.com",
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  id: "conn-tiktok-default",
                  platform: "tiktok_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["tiktok_ads"],
      platformConfigs: {
        tiktok_ads: { locations: "US", placement: "in_feed" },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.results).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        platform: "tiktok_ads",
        status: "failed",
        error: "TikTok Ad API error: identity_type invalid",
      }),
    ]),
  );
});

test("forwards TikTok video aspect ratio and picks closest thumbnail from metadata", async () => {
  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      error: null,
    }),
  };
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "TikTok Ratio Ad",
                  description: "desc",
                  status: "approved",
                  image_url: "https://example.com/fallback.jpg",
                  budget: 25,
                  cta_text: "Learn more",
                  cta_url: "https://example.com",
                  services: ["Marketing"],
                  ad_images: [
                    {
                      id: "video-primary",
                      image_url: "https://example.com/video.mp4",
                      is_primary: true,
                      display_order: 0,
                      media_type: "video",
                      bucket: "ad-videos",
                      mime_type: "video/mp4",
                      metadata: { width: 1080, height: 1920, aspectRatio: "9:16" },
                    },
                    {
                      id: "image-square",
                      image_url: "https://example.com/square.jpg",
                      is_primary: true,
                      display_order: 1,
                      media_type: "image",
                      bucket: "ad-images",
                      mime_type: "image/jpeg",
                      metadata: { width: 1080, height: 1080, aspectRatio: "1:1" },
                    },
                    {
                      id: "image-vertical",
                      image_url: "https://example.com/vertical.jpg",
                      is_primary: false,
                      display_order: 2,
                      media_type: "image",
                      bucket: "ad-images",
                      mime_type: "image/jpeg",
                      metadata: { width: 1080, height: 1920, aspectRatio: "9:16" },
                    },
                  ],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Test", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  first_name: null,
                  last_name: null,
                  email: "fallback@example.com",
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  id: "conn-tiktok-default",
                  platform: "tiktok_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["tiktok_ads"],
      platformConfigs: {
        tiktok_ads: { locations: "US", placement: "in_feed" },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);

  const tiktokCall = functions.invoke.mock.calls.find(
    (call: any[]) => call[0] === "tiktok-ads-integration",
  );
  expect(tiktokCall).toBeDefined();
  expect(tiktokCall?.[1]?.body?.campaignData?.creative?.videoAspectRatio).toBe(
    "9:16",
  );
  expect(tiktokCall?.[1]?.body?.campaignData?.creative?.thumbnailUrl).toBe(
    "https://example.com/vertical.jpg",
  );
});

test("service role request succeeds without origin header", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["google_ads"],
      duration: 30,
      platformConfigs: {
        google_ads: {
          locations: "United States",
        },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
});

test("forwards facebook targeting configuration to integration", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["facebook_ads"],
      platformConfigs: {
        facebook_ads: {
          minAge: "25",
          maxAge: "55",
          locations: "US, CA",
          placement: "facebook_feed,facebook_marketplace",
          audience: "Coffee Lovers",
          interests: "Coffee, Espresso",
          gender: "female",
          startDate: "2025-01-01T00:00:00Z",
          endDate: "2025-01-10T00:00:00Z",
        },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);

  const latestClientCall = createClientMock.mock.results.at(-1);
  expect(latestClientCall?.value).toBeDefined();
  const client = latestClientCall!.value as any;

  const invokeCall = client.functions.invoke.mock.calls.find(
    (call: any[]) => call[0] === "facebook-ads-integration",
  );
  expect(invokeCall).toBeDefined();
  const invokeArgs = invokeCall?.[1];
  expect(invokeArgs).toBeDefined();
  const campaignData = invokeArgs?.body?.campaignData;
  expect(campaignData).toBeDefined();
  expect(campaignData.imageUrl).toBe("https://example.com/ad.jpg");
  expect(campaignData.galleryImageUrl).toBe("https://example.com/ad.jpg");
  expect(campaignData.minAge).toBe(25);
  expect(campaignData.maxAge).toBe(55);
  expect(campaignData.locations).toEqual(["US", "CA"]);
  expect(campaignData.placement).toEqual([
    "facebook_feed",
    "facebook_marketplace",
  ]);
  expect(campaignData.targetAudience).toBe("Coffee Lovers");
  expect(campaignData.interests).toEqual(["Coffee", "Espresso"]);
  expect(campaignData.gender).toBe("female");
  expect(campaignData.startDate).toBe("2025-01-01T00:00:00.000Z");
  expect(campaignData.endDate).toBe("2025-01-10T00:00:00.000Z");
  expect(campaignData.audienceDescription).toBe("Coffee Lovers");
  expect(campaignData.targetingRequest).toEqual({
    audience: "Coffee Lovers",
    derivedAudience: "Coffee Lovers",
    locations: ["US", "CA"],
    placement: ["facebook_feed", "facebook_marketplace"],
    rawPlacement: ["facebook_feed", "facebook_marketplace"],
    interests: ["Coffee", "Espresso"],
    minAge: 25,
    maxAge: 55,
    gender: "female",
    startDate: "2025-01-01T00:00:00.000Z",
    endDate: "2025-01-10T00:00:00.000Z",
  });
  expect(campaignData.beneficiaryName).toBe("Test User");
  expect(campaignData.payorName).toBe("Test User");
});

test("publishing metadata stores selected connection context", async () => {
  const publicationUpsert = vi.fn().mockResolvedValue({ error: null });
  const auth = { getUser: vi.fn() };
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      error: null,
    }),
  };
  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Ad Title",
                  description: "",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 25,
                  cta_text: "",
                  cta_url: "",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: publicationUpsert,
        update: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Test", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  first_name: null,
                  last_name: null,
                  email: "fallback@example.com",
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                {
                  id: "fb-conn-1",
                  platform: "facebook_ads",
                  status: "connected",
                  is_default: true,
                  billing_status: "verified",
                  account_id: "act_123",
                  provider_account_id: "page_456",
                  account_name: "My Page",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["facebook_ads"],
      platformConfigs: {
        facebook_ads: {
          locations: "US",
        },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);

  const publishingUpsertCall = publicationUpsert.mock.calls.find((call) =>
    call[0]?.status === "publishing" && call[0]?.platform === "facebook_ads"
  );
  expect(publishingUpsertCall).toBeDefined();
  expect(publishingUpsertCall[0]?.metadata).toMatchObject({
    selected_connection_id: "fb-conn-1",
    selected_connection_account_id: "act_123",
    selected_connection_provider_account_id: "page_456",
    selected_connection_account_name: "My Page",
  });
});

test("enterprise mode publishes without user connections and reserves wallet spend", async () => {
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          case "ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE":
            return "true";
          default:
            return "";
        }
      },
    },
  };

  const auth = { getUser: vi.fn() };
  const rpc = vi.fn((fn: string, params: Record<string, unknown>) => {
    if (fn === "wallet_adjust_balance") {
      return Promise.resolve({
        data: [
          {
            wallet_id: "wallet-1",
            user_id: "u1",
            balance: 90,
            transaction_id: "tx-reserve",
            applied: true,
          },
        ],
        error: null,
      });
    }
    if (fn === "enforce_plan_limits_publish" || fn === "enforce_plan_limits") {
      return Promise.resolve({ data: true, error: null });
    }
    return Promise.resolve({ data: true, error: null });
  });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, campaignId: "camp-1", adId: "ad-1" },
      error: null,
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Enterprise Ad",
                  description: "desc",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 10,
                  duration_days: 1,
                  cta_text: "Learn",
                  cta_url: "https://example.com",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
        update: () => ({
          eq: () => ({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_subscriptions") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { subscription_plans: { tier: "enterprise" } },
                  error: null,
                }),
            }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: [], error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () =>
          Promise.resolve({
            data: [{ platform: "facebook_ads", enabled: true }],
            error: null,
          }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Enterprise", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: null, last_name: null, email: "u1@test.com" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["facebook_ads"],
      platformConfigs: {
        facebook_ads: {
          budget: 10,
          locations: "US",
          startDate: "2025-01-01T00:00:00Z",
          endDate: "2025-01-01T00:00:00Z",
        },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(true);
  expect(body.billing).toMatchObject({
    mode: "platform_wallet",
    reservedAmount: 10,
    chargedAmount: 10,
    refundedAmount: 0,
    remainingReservedAmount: 0,
  });
  expect(functions.invoke).toHaveBeenCalledWith(
    "facebook-ads-integration",
    expect.objectContaining({
      body: expect.objectContaining({
        credentialMode: "platform_wallet",
        platformConnectionId: undefined,
      }),
    }),
  );
  expect(rpc).toHaveBeenCalledWith(
    "wallet_adjust_balance",
    expect.objectContaining({
      p_direction: "debit",
      p_amount: 10,
      p_user_id: "u1",
    }),
  );
});

test("enterprise mode returns WALLET_INSUFFICIENT before platform calls", async () => {
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          case "ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE":
            return "true";
          default:
            return "";
        }
      },
    },
  };

  const auth = { getUser: vi.fn() };
  const rpc = vi.fn((fn: string, params: Record<string, unknown>) => {
    if (fn === "wallet_adjust_balance") {
      return Promise.resolve({
        data: null,
        error: { message: "INSUFFICIENT_FUNDS" },
      });
    }
    if (fn === "enforce_plan_limits_publish" || fn === "enforce_plan_limits") {
      return Promise.resolve({ data: true, error: null });
    }
    return Promise.resolve({ data: true, error: null });
  });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      error: null,
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Enterprise Ad",
                  description: "desc",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 10,
                  duration_days: 1,
                  cta_text: "Learn",
                  cta_url: "https://example.com",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_subscriptions") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { subscription_plans: { tier: "enterprise" } },
                  error: null,
                }),
            }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () =>
          Promise.resolve({
            data: [{ platform: "facebook_ads", enabled: true }],
            error: null,
          }),
      } as Record<string, unknown>;
    }
    if (table === "ad_wallets") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { balance: 3 },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["facebook_ads"],
      platformConfigs: {
        facebook_ads: {
          budget: 10,
          locations: "US",
        },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(403);
  const body = await res.json();
  expect(body).toMatchObject({
    error: "wallet_insufficient_funds",
    code: "WALLET_INSUFFICIENT",
    requiredAmount: 10,
    availableAmount: 3,
    billingMode: "platform_wallet",
  });
  expect(functions.invoke).not.toHaveBeenCalled();
});

test("enterprise mode refunds failed platform share after partial publish failure", async () => {
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          case "ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE":
            return "true";
          default:
            return "";
        }
      },
    },
  };

  const auth = { getUser: vi.fn() };
  const rpc = vi.fn((fn: string, params: Record<string, unknown>) => {
    if (fn === "wallet_adjust_balance") {
      if (params.p_direction === "debit") {
        return Promise.resolve({
          data: [
            {
              wallet_id: "wallet-1",
              user_id: "u1",
              balance: 80,
              transaction_id: "tx-reserve",
              applied: true,
            },
          ],
          error: null,
        });
      }
      return Promise.resolve({
        data: [
          {
            wallet_id: "wallet-1",
            user_id: "u1",
            balance: 90,
            transaction_id: "tx-refund",
            applied: true,
          },
        ],
        error: null,
      });
    }
    if (fn === "enforce_plan_limits_publish" || fn === "enforce_plan_limits") {
      return Promise.resolve({ data: true, error: null });
    }
    return Promise.resolve({ data: true, error: null });
  });
  const functions = {
    invoke: vi.fn((name: string, payload: Record<string, any>) => {
      if (name === "facebook-ads-integration" && payload?.body?.platform === "facebook_ads") {
        return Promise.resolve({
          data: { success: true, campaignId: "fb-camp", adId: "fb-ad" },
          error: null,
        });
      }
      if (name === "facebook-ads-integration" && payload?.body?.platform === "instagram_ads") {
        return Promise.resolve({
          data: { success: false, error: "Instagram publish failed" },
          error: null,
        });
      }
      return Promise.resolve({ data: { success: true, data: {} }, error: null });
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Enterprise Ad",
                  description: "desc",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 10,
                  duration_days: 1,
                  cta_text: "Learn",
                  cta_url: "https://example.com",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
        update: () => ({
          eq: () => ({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_subscriptions") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { subscription_plans: { tier: "enterprise" } },
                  error: null,
                }),
            }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () =>
          Promise.resolve({
            data: [
              { platform: "facebook_ads", enabled: true },
              { platform: "instagram_ads", enabled: true },
            ],
            error: null,
          }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Enterprise", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: null, last_name: null, email: "u1@test.com" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["facebook_ads", "instagram_ads"],
      platformConfigs: {
        facebook_ads: { budget: 10, locations: "US" },
        instagram_ads: { budget: 10, locations: "US" },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.results).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ platform: "facebook_ads", status: "queued" }),
      expect.objectContaining({
        platform: "instagram_ads",
        status: "failed",
        error: "Instagram publish failed",
      }),
    ]),
  );
  expect(body.billing).toMatchObject({
    mode: "platform_wallet",
    reservedAmount: 20,
    chargedAmount: 10,
    refundedAmount: 10,
    remainingReservedAmount: 0,
  });
  const walletCalls = rpc.mock.calls.filter((call) => call[0] === "wallet_adjust_balance");
  expect(walletCalls).toHaveLength(2);
  expect(walletCalls[0][1]).toMatchObject({
    p_direction: "debit",
    p_amount: 20,
  });
  expect(walletCalls[1][1]).toMatchObject({
    p_direction: "credit",
    p_amount: 10,
  });
  expect(String(walletCalls[1][1].p_reference_key)).toContain("refund:instagram_ads");
});

test("enterprise mode refunds remaining reserve on unhandled error", async () => {
  (globalThis as Record<string, unknown>).Deno = {
    env: {
      get: (name: string) => {
        switch (name) {
          case "SUPABASE_URL":
            return "http://supabase.test";
          case "SUPABASE_SERVICE_ROLE_KEY":
            return "service";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          case "ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE":
            return "true";
          default:
            return "";
        }
      },
    },
  };

  const auth = { getUser: vi.fn() };
  const rpc = vi.fn((fn: string, params: Record<string, unknown>) => {
    if (fn === "wallet_adjust_balance") {
      if (params.p_direction === "debit") {
        return Promise.resolve({
          data: [
            {
              wallet_id: "wallet-1",
              user_id: "u1",
              balance: 90,
              transaction_id: "tx-reserve",
              applied: true,
            },
          ],
          error: null,
        });
      }
      return Promise.resolve({
        data: [
          {
            wallet_id: "wallet-1",
            user_id: "u1",
            balance: 100,
            transaction_id: "tx-refund-unhandled",
            applied: true,
          },
        ],
        error: null,
      });
    }
    if (fn === "enforce_plan_limits_publish" || fn === "enforce_plan_limits") {
      return Promise.resolve({ data: true, error: null });
    }
    return Promise.resolve({ data: true, error: null });
  });
  const functions = {
    invoke: vi.fn().mockResolvedValue({
      data: { success: true, data: {} },
      error: null,
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            single: () =>
              Promise.resolve({
                data: {
                  id: "1",
                  user_id: "u1",
                  title: "Enterprise Ad",
                  description: "desc",
                  status: "approved",
                  image_url: "https://example.com/ad.jpg",
                  budget: 10,
                  duration_days: 1,
                  cta_text: "Learn",
                  cta_url: "https://example.com",
                  services: [],
                },
                error: null,
              }),
          }),
        }),
        update: () => ({
          eq: () => ({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_subscriptions") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { subscription_plans: { tier: "enterprise" } },
                  error: null,
                }),
            }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () =>
          Promise.resolve({
            data: [{ platform: "facebook_ads", enabled: true }],
            error: null,
          }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {} as Record<string, unknown>;
    }
    if (table === "advertiser_profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: "Enterprise", last_name: "User" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { first_name: null, last_name: null, email: "u1@test.com" },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValueOnce({ auth, from, rpc, functions });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      adId: "1",
      platforms: ["facebook_ads"],
      platformConfigs: {
        facebook_ads: {
          budget: 10,
          locations: "US",
        },
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(500);
  expect(functions.invoke).not.toHaveBeenCalled();
  const walletCalls = rpc.mock.calls.filter((call) => call[0] === "wallet_adjust_balance");
  expect(walletCalls).toHaveLength(2);
  expect(walletCalls[0][1]).toMatchObject({
    p_direction: "debit",
    p_amount: 10,
  });
  expect(walletCalls[1][1]).toMatchObject({
    p_direction: "credit",
    p_amount: 10,
  });
  expect(String(walletCalls[1][1].p_reference_key)).toContain("refund:unhandled");
});

test("resolveAdvertiserIdentity falls back to ad title when profile data missing", async () => {
  const logStep = vi.fn();
  const supabaseStub = {
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    })),
  } as any;

  const identity = await testingExports.resolveAdvertiserIdentity(
    supabaseStub,
    "user-123",
    "Helpful Ad Title",
    logStep,
  );

  expect(identity).toEqual({
    beneficiaryName: "Helpful Ad Title",
    payorName: "Helpful Ad Title",
  });
  expect(logStep).toHaveBeenCalledWith(
    "Using ad title as advertiser identity fallback",
    {
      userId: "user-123",
    },
  );
});

test("resolveAdvertiserIdentity returns default when no data and no fallback provided", async () => {
  const logStep = vi.fn();
  const supabaseStub = {
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    })),
  } as any;

  const identity = await testingExports.resolveAdvertiserIdentity(
    supabaseStub,
    "user-456",
    undefined,
    logStep,
  );

  expect(identity).toEqual({
    beneficiaryName: "Adverteese Advertiser",
    payorName: "Adverteese Advertiser",
  });
});

test("resolveAdMediaAssets classifies video from mime_type when media_type is missing", () => {
  const result = testingExports.resolveAdMediaAssets({
    id: "ad-1",
    user_id: "u1",
    title: "Video Ad",
    description: "",
    status: "approved",
    image_url: null,
    objective: "traffic",
    cta_text: "",
    cta_url: "",
    services: [],
    budget: 10,
    ad_images: [
      {
        id: "m1",
        image_url: "https://example.com/media/upload-1",
        is_primary: true,
        display_order: 0,
        media_type: null,
        bucket: "ad-images",
        mime_type: "video/mp4",
      },
    ],
  } as any);

  expect(result.primaryVideoUrl).toBe("https://example.com/media/upload-1");
  expect(result.primaryMediaUrl).toBeUndefined();
});

test("maps instagram search placement to allowed fallbacks", () => {
  const mapped = testingExports.mapPlacementToPositions(
    "instagram_ads",
    "instagram_search",
  );
  expect(mapped).toEqual(testingExports.INSTAGRAM_FALLBACK_POSITIONS);
});

test("maps deprecated facebook video feeds placement to facebook reels", () => {
  const mapped = testingExports.mapPlacementToPositions(
    "facebook_ads",
    "facebook_video_feeds",
  );
  expect(mapped).toEqual(["facebook_reels"]);
});

test("maps meta combined placement to include facebook reels and exclude deprecated video feeds", () => {
  const mapped = testingExports.mapPlacementToPositions(
    "facebook_ads",
    "meta_reels_stories_feed_combo",
  );
  expect(mapped).toContain("facebook_reels");
  expect(mapped).not.toContain("facebook_video_feeds");
});

test("preserves instagram placements that are still supported", () => {
  const mapped = testingExports.mapPlacementToPositions(
    "instagram_ads",
    "instagram_feed,instagram_story",
  );
  expect(mapped).toEqual(["instagram_feed", "instagram_story"]);
});

test("falls back to allowed placements when instagram placement is empty", () => {
  const mapped = testingExports.mapPlacementToPositions("instagram_ads", "");
  expect(mapped).toEqual(testingExports.INSTAGRAM_FALLBACK_POSITIONS);
});

test("maps instagram search placement to allowed fallbacks", () => {
  const mapped = testingExports.mapPlacementToPositions(
    "instagram_ads",
    "instagram_search",
  );
  expect(mapped).toEqual(testingExports.INSTAGRAM_FALLBACK_POSITIONS);
});

test("preserves instagram placements that are still supported", () => {
  const mapped = testingExports.mapPlacementToPositions(
    "instagram_ads",
    "instagram_feed,instagram_story",
  );
  expect(mapped).toEqual(["instagram_feed", "instagram_story"]);
});

test("falls back to allowed placements when instagram placement is empty", () => {
  const mapped = testingExports.mapPlacementToPositions("instagram_ads", "");
  expect(mapped).toEqual(testingExports.INSTAGRAM_FALLBACK_POSITIONS);
});
