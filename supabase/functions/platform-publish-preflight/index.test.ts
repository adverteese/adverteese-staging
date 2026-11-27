// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

let handler: (req: Request) => Promise<Response>;
const createClientMock = vi.fn();

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    handler = fn;
  },
}));

vi.mock("https://esm.sh/@supabase/supabase-js@2.94.0", () => ({
  createClient: createClientMock,
}));

let managedPublishingFlag = "false";
let activePlanTier: string | null = "basic";
let connectionRows: Array<Record<string, unknown>> = [];
let platformConfigurationRows: Array<Record<string, unknown>> = [];
let walletBalance = 0;

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules();
  managedPublishingFlag = "false";
  activePlanTier = "basic";
  connectionRows = [];
  platformConfigurationRows = [];
  walletBalance = 0;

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
          case "SUPABASE_ANON_KEY":
            return "anon";
          case "ALLOWED_ORIGINS":
            return "http://localhost";
          case "ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE":
            return managedPublishingFlag;
          default:
            return "";
        }
      },
    },
  };

  const from = vi.fn((table: string) => {
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: {
                  id: "ad-1",
                  user_id: "user-1",
                  budget: 10,
                  duration_days: 1,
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
                  data: activePlanTier
                    ? { subscription_plans: { tier: activePlanTier } }
                    : null,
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
          eq: () => Promise.resolve({ data: connectionRows, error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: platformConfigurationRows,
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_wallets") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({
                data: { balance: walletBalance },
                error: null,
              }),
          }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "ad_platform_publications") {
      return {
        select: () => ({
          eq: () => ({
            in: () => Promise.resolve({ data: [], error: null }),
          }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  createClientMock.mockReturnValue({
    auth: { getUser: vi.fn() },
    from,
  });

  await import("./index.ts");
});

const buildRequest = (body: Record<string, unknown>) =>
  new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify(body),
  });

test("non-enterprise without connection is blocked by CONNECTION_REQUIRED", async () => {
  managedPublishingFlag = "true";
  activePlanTier = "basic";
  connectionRows = [];

  const res = await handler(
    buildRequest({
      adId: "ad-1",
      platforms: ["facebook_ads"],
      platformConfigs: { facebook_ads: { budget: 10 } },
    }),
  );
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(false);
  expect(body.billing.mode).toBe("connected_account");
  expect(body.blockingIssues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ errorCode: "CONNECTION_REQUIRED" }),
    ]),
  );
});

test("enterprise without connection passes when platform config and wallet are ready", async () => {
  managedPublishingFlag = "true";
  activePlanTier = "enterprise";
  walletBalance = 50;
  platformConfigurationRows = [
    {
      platform: "facebook_ads",
      enabled: true,
      access_token: "meta-token",
      api_key: "act_123",
      api_secret: "page_456",
    },
  ];

  const res = await handler(
    buildRequest({
      adId: "ad-1",
      platforms: ["facebook_ads"],
      platformConfigs: { facebook_ads: { budget: 10 } },
    }),
  );
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(true);
  expect(body.blockingIssues).toEqual([]);
  expect(body.billing).toMatchObject({
    mode: "platform_wallet",
    estimatedTotalCharge: 10,
    availableWalletBalance: 50,
    walletSufficient: true,
  });
});

test("enterprise fails when platform config is incomplete", async () => {
  managedPublishingFlag = "true";
  activePlanTier = "enterprise";
  walletBalance = 50;
  platformConfigurationRows = [
    {
      platform: "facebook_ads",
      enabled: true,
      access_token: "meta-token",
      api_key: "act_123",
      api_secret: null,
    },
  ];

  const res = await handler(
    buildRequest({
      adId: "ad-1",
      platforms: ["facebook_ads"],
      platformConfigs: { facebook_ads: { budget: 10 } },
    }),
  );
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(false);
  expect(body.blockingIssues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ errorCode: "PLATFORM_CONFIG_NOT_READY" }),
    ]),
  );
});

test("enterprise fails with WALLET_INSUFFICIENT when balance is below estimate", async () => {
  managedPublishingFlag = "true";
  activePlanTier = "enterprise";
  walletBalance = 5;
  platformConfigurationRows = [
    {
      platform: "facebook_ads",
      enabled: true,
      access_token: "meta-token",
      api_key: "act_123",
      api_secret: "page_456",
    },
  ];

  const res = await handler(
    buildRequest({
      adId: "ad-1",
      platforms: ["facebook_ads"],
      platformConfigs: { facebook_ads: { budget: 10 } },
    }),
  );
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(false);
  expect(body.blockingIssues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        errorCode: "WALLET_INSUFFICIENT",
        details: expect.objectContaining({
          requiredAmount: 10,
          availableAmount: 5,
        }),
      }),
    ]),
  );
});
