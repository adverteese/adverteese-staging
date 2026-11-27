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

let publication: any;
let adRecord: any;
let upsertMock: any;
let updateMock: any;

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules();
  publication = { status: "pending" };
  adRecord = {
    id: "ad1",
    user_id: "user1",
    status: "approved",
    title: "Test Ad",
    description: "desc",
    cta_text: "Learn",
    cta_url: "https://example.com",
    ad_images: [],
  };

  upsertMock = vi.fn(async (data: any) => {
    publication = { ...publication, ...data };
    return { error: null };
  });

  updateMock = vi.fn((data: any) => ({
    eq: () => ({
      eq: async () => {
        publication = { ...publication, ...data };
        return { error: null };
      },
    }),
  }));

  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () => ({ data: adRecord, error: null }),
            };
            return chain;
          },
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const connection = {
            id: "conn-facebook-default",
            access_token: "fb-token",
            status: "connected",
            last_error: null,
            account_id: "act123",
            provider_account_id: "page123",
            account_name: "Test Page",
          };
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: connection, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });

  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "user1" } },
      error: null,
    }),
  };

  createClientMock.mockReturnValue({ auth, from: fromMock });

  (globalThis as any).EdgeRuntime = {
    waitUntil: <T>(p: Promise<T>) => p,
  };

  const env: Record<string, string> = {
    SUPABASE_URL: "http://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service",
    ALLOWED_ORIGINS: "http://localhost",
    FACEBOOK_ACCESS_TOKEN: "fb-token",
    FACEBOOK_PAGE_ID: "page123",
    FACEBOOK_AD_ACCOUNT_ID: "act123",
  };

  (globalThis as any).Deno = {
    env: {
      get: (name: string) => env[name] || "",
    },
  };

  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
  ];

  (globalThis as any).fetch = vi.fn(() => Promise.resolve(responses.shift()!));

  await import("./index.ts");
});

test("publishes, pauses and resumes an ad", async () => {
  const publishReq = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Test Ad",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });
  let res = await handler(publishReq);
  let body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);
  expect(body.campaignId).toBe("camp1");
  expect(publication.status).toBe("published");
  expect(publication.platform_campaign_id).toBe("camp1");
  expect(publication.platform_ad_id).toBe("ad1");
  expect(publication.metadata.budget).toBe(10);
  expect(adRecord.status).toBe("approved");

  const pauseReq = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "pause_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignId: "camp1",
    }),
  });
  res = await handler(pauseReq);
  body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);
  expect(publication.status).toBe("paused");
  expect(adRecord.status).toBe("approved");

  const resumeReq = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "resume_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignId: "camp1",
    }),
  });
  res = await handler(resumeReq);
  body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);
  expect(publication.status).toBe("published");
  expect(adRecord.status).toBe("approved");
});

test("ad set payload includes targeting configuration", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ data: [{ id: "123", name: "Hiking" }] }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "123", name: "Hiking Enthusiasts" }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const publishReq = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Targeted Ad",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        galleryImageUrl: "https://example.com/gallery.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        minAge: 30,
        maxAge: 45,
        locations: ["US"],
        placement: ["facebook_story"],
        interests: ["Hiking"],
        startDate: "2025-01-01T00:00:00Z",
        endDate: "2025-01-02T00:00:00Z",
        gender: "female",
      },
    }),
  });

  const res = await handler(publishReq);
  expect(res.status).toBe(200);
  const responseBody = await res.json();
  expect(responseBody.data.targeting.requested.locations).toEqual(["US"]);
  expect(responseBody.data.targeting.requested.minAge).toBe(30);
  expect(responseBody.data.targeting.requested.maxAge).toBe(45);
  expect(responseBody.data.targeting.requested.endDate).toBe(
    "2025-01-02T00:00:00Z",
  );
  expect(responseBody.data.creative.galleryImageUrl).toBe(
    "https://example.com/gallery.jpg",
  );
  expect(responseBody.warnings ?? []).toEqual([]);

  const adsetCall = fetchMock.mock.calls.find((call) =>
    typeof call[0] === "string" && call[0].includes("/adsets")
  );
  const campaignCall = fetchMock.mock.calls.find((call) =>
    typeof call[0] === "string" && call[0].includes("/campaigns")
  );
  expect(campaignCall).toBeDefined();
  const campaignBody = JSON.parse(campaignCall?.[1]?.body ?? "{}");
  expect(campaignBody.is_adset_budget_sharing_enabled).toBe(false);
  expect(adsetCall).toBeDefined();
  const adsetBody = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetBody.targeting.geo_locations.countries).toEqual(["US"]);
  expect(adsetBody.is_adset_budget_sharing_enabled).toBe(false);
  expect(adsetBody.targeting.age_min).toBe(30);
  expect(adsetBody.targeting.age_max).toBe(45);
  expect(adsetBody.targeting.facebook_positions).toEqual(["story"]);
  expect(adsetBody.targeting.publisher_platforms).toEqual(["facebook"]);
  expect(adsetBody.targeting.genders).toEqual([2]);
  expect(adsetBody.start_time).toBe("2025-01-01T00:00:00.000Z");
  expect(adsetBody.end_time).toBe("2025-01-02T00:00:00.000Z");
  expect(adsetBody.dsa_beneficiary).toBe("Targeted Ad");
  expect(adsetBody.dsa_payor).toBe("Targeted Ad");

  const creativeCall = fetchMock.mock.calls.find((call) =>
    typeof call[0] === "string" && call[0].includes("/adcreatives")
  );
  expect(creativeCall).toBeDefined();
  const creativeBody = JSON.parse(creativeCall?.[1]?.body ?? "{}");
  expect(creativeBody.object_story_spec.link_data.picture).toBe(
    "https://example.com/img.jpg",
  );
  expect(creativeBody.object_story_spec.link_data.child_attachments).toBeUndefined();
});

test("enforces Facebook minimum age requirements for restricted countries", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(
      JSON.stringify({
        data: [
          {
            type: "country",
            key: "TH",
            country_code: "TH",
            name: "Thailand",
          },
        ],
      }),
      { status: 200 },
    ),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Restricted Country Campaign",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        minAge: 16,
        locations: ["Thailand"],
        placement: ["facebook_feed"],
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.success).toBe(true);
  expect(
    body.warnings?.some((warning: any) =>
      warning.code === "AGE_RESTRICTION_ENFORCED"
    ),
  ).toBe(
    true,
  );

  const adsetCall = fetchMock.mock.calls.find((call) =>
    typeof call[0] === "string" && call[0].includes("/adsets")
  );
  const adsetBody = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetBody.targeting.age_min).toBe(20);
  expect(adsetBody.dsa_beneficiary).toBe("Restricted Country Campaign");
  expect(adsetBody.dsa_payor).toBe("Restricted Country Campaign");
});

test("builds carousel creative when multiple images are provided for feed placements", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Carousel Test",
        description: "desc",
        imageUrl: "https://example.com/img-1.jpg",
        galleryImageUrl: "https://example.com/img-2.jpg",
        imageUrls: [
          "https://example.com/img-1.jpg",
          "https://example.com/img-2.jpg",
          "https://example.com/img-3.jpg",
        ],
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["facebook_feed"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const creativeCall = fetchMock.mock.calls.find((call) =>
    typeof call[0] === "string" && call[0].includes("/adcreatives")
  );
  expect(creativeCall).toBeDefined();
  const creativeBody = JSON.parse(creativeCall?.[1]?.body ?? "{}");
  expect(creativeBody.object_story_spec.link_data.child_attachments).toHaveLength(3);
});

test("preserves supported facebook marketplace placement", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(
      JSON.stringify({
        data: [
          { id: "fb_page_123", instagram_business_account: { id: "ig_actor_456" } },
        ],
      }),
      { status: 200 },
    ),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Marketplace Sanitization",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["facebook_marketplace"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();

  expect(res.status).toBe(200);
  expect(body.success).toBe(true);
  expect(body.warnings ?? []).toEqual([]);

  const adsetCall = fetchMock.mock.calls.find((call) =>
    typeof call[0] === "string" && call[0].includes("/adsets")
  );
  expect(adsetCall).toBeDefined();
  const adsetBody = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetBody.targeting.facebook_positions).toEqual(["marketplace"]);
  expect(adsetBody.targeting.publisher_platforms).toEqual(["facebook"]);
  expect(adsetBody.dsa_beneficiary).toBe("Marketplace Sanitization");
  expect(adsetBody.dsa_payor).toBe("Marketplace Sanitization");
});

test("maps facebook reels placement to facebook_reels position", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(
      JSON.stringify({
        data: [
          { id: "fb_page_123", instagram_business_account: { id: "ig_actor_456" } },
        ],
      }),
      { status: 200 },
    ),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Reels Placement",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["facebook_reels"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();

  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const adsetCall = fetchMock.mock.calls.find((call) =>
    typeof call[0] === "string" && call[0].includes("/adsets")
  );
  expect(adsetCall).toBeDefined();
  const adsetBody = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetBody.targeting.facebook_positions).toEqual(["facebook_reels"]);
});

test("retries with alternate image when primary creative image format is rejected", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  let creativeAttempts = 0;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("/funding_sources")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/campaigns")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "camp1" }), { status: 200 }));
    }
    if (url.includes("/me/accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              { id: "fb_page_123", instagram_business_account: { id: "ig_actor_456" } },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset1" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      creativeAttempts += 1;
      if (creativeAttempts === 1) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                message: "Invalid image format",
                code: 100,
                error_user_title: "Invalid image format",
                error_user_msg:
                  "We could not process the image you have uploaded. Please try again or upload a different image.",
              },
            }),
            { status: 400 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ id: "creative1" }), { status: 200 }));
    }
    if (url.includes("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad1" }), { status: 200 }));
    }
    return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Primary Image Rejected",
        description: "desc",
        imageUrl: "https://example.com/bad-image.webp",
        galleryImageUrl: "https://example.com/backup-image.jpg",
        imageUrls: [
          "https://example.com/bad-image.webp",
          "https://example.com/backup-image.jpg",
        ],
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["facebook_story"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();

  expect(res.status).toBe(200);
  expect(body.success).toBe(true);
  expect(body.warnings ?? []).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "IMAGE_ALTERNATE_FALLBACK" }),
    ]),
  );

  const creativeCalls = fetchMock.mock.calls.filter((call) =>
    typeof call[0] === "string" && call[0].includes("/adcreatives")
  );
  expect(creativeCalls).toHaveLength(2);
  const firstCreativeBody = JSON.parse(creativeCalls[0]?.[1]?.body ?? "{}");
  const secondCreativeBody = JSON.parse(creativeCalls[1]?.[1]?.body ?? "{}");
  expect(firstCreativeBody.object_story_spec.link_data.picture).toBe(
    "https://example.com/bad-image.webp",
  );
  expect(secondCreativeBody.object_story_spec.link_data.picture).toBe(
    "https://example.com/backup-image.jpg",
  );
});

test("rejects unsupported instagram placements", async () => {
  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "user1" } },
      error: null,
    }),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () => ({ data: adRecord, error: null }),
            };
            return chain;
          },
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const connection = {
            id: "conn-instagram-placement",
            access_token: "fb-token",
            status: "connected",
            last_error: null,
            account_id: "act123",
            provider_account_id: "ig_actor_456",
            account_name: "my_ig_account",
          };
          const chain = {
            eq: () => chain,
            maybeSingle: async () => ({ data: connection, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(
      JSON.stringify({
        data: [
          { id: "fb_page_123", instagram_business_account: { id: "ig_actor_456" } },
        ],
      }),
      { status: 200 },
    ),
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(
      JSON.stringify({
        data: [{ id: "ig_actor_456", username: "adverteese" }],
      }),
      { status: 200 },
    ),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(
      JSON.stringify({
        data: [
          {
            id: "fb_page_legacy",
            instagram_business_account: { id: "ig_actor_from_legacy" },
          },
        ],
      }),
      { status: 200 },
    ),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "instagram_ads",
      campaignData: {
        name: "Instagram Sanitization",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["instagram_search", "instagram_explore"],
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(400);
  const body = await res.json();

  expect(body.success).toBe(false);
  expect(body.error).toContain("instagram_search");

  const adsetCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adsets"),
  );
  expect(adsetCall).toBeUndefined();
});

test("publishes instagram ads with instagram actor id from selected connection", async () => {
  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "user1" } },
      error: null,
    }),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () => ({ data: adRecord, error: null }),
            };
            return chain;
          },
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const connection = {
            id: "conn-instagram-selected",
            access_token: "fb-token",
            status: "connected",
            last_error: null,
            account_id: "act123",
            provider_account_id: "ig_actor_456",
            account_name: "my_ig_account",
          };
          const chain = {
            eq: () => chain,
            maybeSingle: async () => ({ data: connection, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/me/accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                id: "fb_page_123",
                instagram_business_account: { id: "ig_actor_456" },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/fb_page_123?fields=instagram_business_account")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "fb_page_123",
            instagram_business_account: { id: "ig_actor_456" },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("fields=funding_source_details")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/instagram_accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [{ id: "ig_actor_456", username: "adverteese" }],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/campaigns")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "camp1" }), { status: 200 }));
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset1" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      return Promise.resolve(
        new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
      );
    }
    if (url.endsWith("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad1" }), { status: 200 }));
    }
    throw new Error(`Unexpected fetch URL in instagram actor test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "instagram_ads",
      campaignData: {
        name: "Instagram actor campaign",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const adsetCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adsets"),
  );
  expect(adsetCall).toBeDefined();
  const adsetBody = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetBody.promoted_object.page_id).toBe("fb_page_123");

  const creativeCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adcreatives"),
  );
  expect(creativeCall).toBeDefined();
  const creativeBody = JSON.parse(creativeCall?.[1]?.body ?? "{}");
  expect(creativeBody.object_story_spec.page_id).toBe("fb_page_123");
  expect(creativeBody.object_story_spec.instagram_actor_id).toBe("ig_actor_456");
});

test("publishes instagram ads from legacy page-id connection by resolving instagram actor id", async () => {
  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "user1" } },
      error: null,
    }),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () => ({ data: adRecord, error: null }),
            };
            return chain;
          },
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      const updateChain = {
        eq: vi.fn(async () => ({ error: null })),
      };
      return {
        select: () => {
          const connection = {
            id: "conn-legacy",
            access_token: "fb-token",
            status: "connected",
            last_error: null,
            account_id: "act123",
            provider_account_id: "fb_page_legacy",
            account_name: "legacy-page",
          };
          const chain = {
            eq: () => chain,
            maybeSingle: async () => ({ data: connection, error: null }),
          };
          return chain;
        },
        update: vi.fn(() => updateChain),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/me/accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                id: "fb_page_legacy",
                instagram_business_account: { id: "ig_actor_from_legacy" },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/fb_page_legacy?fields=instagram_business_account")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "fb_page_legacy",
            instagram_business_account: { id: "ig_actor_from_legacy" },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("fields=funding_source_details")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/instagram_accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [{ id: "ig_actor_from_legacy", username: "legacy-page" }],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/campaigns")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "camp1" }), { status: 200 }));
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset1" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      return Promise.resolve(
        new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
      );
    }
    if (url.endsWith("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad1" }), { status: 200 }));
    }
    throw new Error(`Unexpected fetch URL in legacy instagram test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "instagram_ads",
      campaignData: {
        name: "Instagram legacy campaign",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const creativeCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adcreatives"),
  );
  expect(creativeCall).toBeDefined();
  const creativeBody = JSON.parse(creativeCall?.[1]?.body ?? "{}");
  expect(creativeBody.object_story_spec.page_id).toBe("fb_page_legacy");
  expect(creativeBody.object_story_spec.instagram_actor_id).toBe(
    "ig_actor_from_legacy",
  );
});

test("uses platform-config fallback credentials for facebook when user connection is absent", async () => {
  const auth = {
    getUser: vi.fn(),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () =>
                Promise.resolve({
                  data: { user_id: "user1" },
                  error: null,
                }),
            };
            return chain;
          },
        }),
        update: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [
                {
                  platform: "facebook_ads",
                  enabled: true,
                  access_token: "cfg-token-facebook",
                  api_key: "1234567890",
                  api_secret: "cfg_page_fb",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("fields=funding_source_details")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/campaigns")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "camp1" }), { status: 200 }));
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset1" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "creative1" }), { status: 200 }));
    }
    if (url.endsWith("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad1" }), { status: 200 }));
    }
    throw new Error(`Unexpected fetch URL in facebook platform-config fallback test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      credentialMode: "platform_wallet",
      campaignData: {
        name: "Facebook Config Fallback",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const campaignCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/campaigns"),
  );
  expect(campaignCall).toBeDefined();
  expect(String(campaignCall?.[0])).toContain("/act_1234567890/campaigns");
  const campaignPayload = JSON.parse(campaignCall?.[1]?.body ?? "{}");
  expect(campaignPayload.access_token).toBe("cfg-token-facebook");

  const adsetCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adsets"),
  );
  expect(adsetCall).toBeDefined();
  const adsetPayload = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetPayload.promoted_object.page_id).toBe("cfg_page_fb");
});

test("does not fallback to platform credentials in connected mode when user connection is absent", async () => {
  const auth = {
    getUser: vi.fn(),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () =>
                Promise.resolve({
                  data: { user_id: "user1" },
                  error: null,
                }),
            };
            return chain;
          },
        }),
        update: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [
                {
                  platform: "facebook_ads",
                  enabled: true,
                  access_token: "cfg-token-facebook",
                  api_key: "1234567890",
                  api_secret: "cfg_page_fb",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    throw new Error(`No external calls expected. Received: ${String(input)}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Connected Mode Missing Connection",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(400);
  expect(body.success).toBe(false);
  expect(body.error).toContain(
    "A connected default account is required for facebook_ads before publishing.",
  );
  expect(fetchMock).not.toHaveBeenCalled();
});

test("retries managed publish with an accessible Meta ad account after permission failure", async () => {
  const auth = {
    getUser: vi.fn(),
  };
  let persistedManagedAccountId: string | null = null;
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () =>
                Promise.resolve({
                  data: { user_id: "user1" },
                  error: null,
                }),
            };
            return chain;
          },
        }),
        update: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [
                {
                  platform: "facebook_ads",
                  enabled: true,
                  access_token: "cfg-token-facebook",
                  api_key: "1111111111",
                  api_secret: "cfg_page_fb",
                },
              ],
              error: null,
            }),
        }),
        update: (payload: Record<string, unknown>) => ({
          eq: async () => {
            persistedManagedAccountId =
              typeof payload.api_key === "string" ? payload.api_key : null;
            return { error: null };
          },
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  let campaignAttempts = 0;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("fields=funding_source_details")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/me/adaccounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                id: "act_2222222222",
                name: "Fallback Account",
                account_status: 1,
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/campaigns")) {
      campaignAttempts += 1;
      if (campaignAttempts === 1) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                message:
                  "Permission Error: Either the object you are trying to access is not visible to you or the action you are trying to take is restricted to certain account types.",
              },
            }),
            { status: 400 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ id: "camp2" }), { status: 200 }));
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset2" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "creative2" }), { status: 200 }));
    }
    if (url.endsWith("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad2" }), { status: 200 }));
    }
    throw new Error(`Unexpected fetch URL in managed Meta fallback retry test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      credentialMode: "platform_wallet",
      campaignData: {
        name: "Managed Fallback Retry",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);
  expect(body.warnings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: "AD_ACCOUNT_FALLBACK" }),
    ]),
  );

  const campaignCalls = fetchMock.mock.calls.filter(
    (call) => typeof call[0] === "string" && call[0].includes("/campaigns"),
  );
  expect(campaignCalls).toHaveLength(2);
  expect(String(campaignCalls[0]?.[0])).toContain("/act_1111111111/campaigns");
  expect(String(campaignCalls[1]?.[0])).toContain("/act_2222222222/campaigns");
  expect(persistedManagedAccountId).toBe("2222222222");
});

test("uses platform-config fallback credentials for instagram when user connection is absent", async () => {
  const auth = {
    getUser: vi.fn(),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () =>
                Promise.resolve({
                  data: { user_id: "user1" },
                  error: null,
                }),
            };
            return chain;
          },
        }),
        update: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [
                {
                  platform: "instagram_ads",
                  enabled: true,
                  access_token: "cfg-token-instagram",
                  api_key: "9876543210",
                  api_secret: "cfg_page_ig",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/me/accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                id: "cfg_page_ig",
                instagram_business_account: { id: "ig_actor_cfg" },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/cfg_page_ig?fields=instagram_business_account")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "cfg_page_ig",
            instagram_business_account: { id: "ig_actor_cfg" },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("fields=funding_source_details")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/instagram_accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [{ id: "ig_actor_cfg", username: "cfg_account" }],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/campaigns")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "camp1" }), { status: 200 }));
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset1" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "creative1" }), { status: 200 }));
    }
    if (url.endsWith("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad1" }), { status: 200 }));
    }
    throw new Error(`Unexpected fetch URL in instagram platform-config fallback test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "instagram_ads",
      credentialMode: "platform_wallet",
      campaignData: {
        name: "Instagram Config Fallback",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const campaignCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/campaigns"),
  );
  expect(campaignCall).toBeDefined();
  expect(String(campaignCall?.[0])).toContain("/act_9876543210/campaigns");
  const campaignPayload = JSON.parse(campaignCall?.[1]?.body ?? "{}");
  expect(campaignPayload.access_token).toBe("cfg-token-instagram");

  const creativeCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adcreatives"),
  );
  expect(creativeCall).toBeDefined();
  const creativePayload = JSON.parse(creativeCall?.[1]?.body ?? "{}");
  expect(creativePayload.object_story_spec.page_id).toBe("cfg_page_ig");
  expect(creativePayload.object_story_spec.instagram_actor_id).toBe("ig_actor_cfg");
});

test("uses configured instagram page identity even when /me/accounts is empty", async () => {
  const auth = {
    getUser: vi.fn(),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () =>
                Promise.resolve({
                  data: { user_id: "user1" },
                  error: null,
                }),
            };
            return chain;
          },
        }),
        update: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [
                {
                  platform: "instagram_ads",
                  enabled: true,
                  access_token: "cfg-token-instagram",
                  api_key: "9876543210",
                  api_secret: "cfg_page_ig",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/cfg_page_ig?fields=instagram_business_account")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "cfg_page_ig",
            instagram_business_account: { id: "ig_actor_cfg" },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/me/accounts")) {
      return Promise.resolve(
        new Response(JSON.stringify({ data: [] }), { status: 200 }),
      );
    }
    if (url.includes("fields=funding_source_details")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/instagram_accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [{ id: "ig_actor_cfg", username: "cfg_account" }],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/campaigns")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "camp1" }), { status: 200 }));
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset1" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "creative1" }), { status: 200 }));
    }
    if (url.endsWith("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad1" }), { status: 200 }));
    }
    throw new Error(`Unexpected fetch URL in instagram page-id fallback test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "instagram_ads",
      credentialMode: "platform_wallet",
      campaignData: {
        name: "Instagram Page-ID Identity Resolution",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const meAccountsCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/me/accounts"),
  );
  expect(meAccountsCall).toBeUndefined();

  const creativeCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adcreatives"),
  );
  expect(creativeCall).toBeDefined();
  const creativePayload = JSON.parse(creativeCall?.[1]?.body ?? "{}");
  expect(creativePayload.object_story_spec.page_id).toBe("cfg_page_ig");
  expect(creativePayload.object_story_spec.instagram_actor_id).toBe("ig_actor_cfg");
});

test("returns 400 when configured instagram page is inaccessible for token", async () => {
  const auth = {
    getUser: vi.fn(),
  };
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () =>
                Promise.resolve({
                  data: { user_id: "user1" },
                  error: null,
                }),
            };
            return chain;
          },
        }),
        update: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        },
      } as Record<string, unknown>;
    }
    if (table === "platform_configurations") {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [
                {
                  platform: "instagram_ads",
                  enabled: true,
                  access_token: "cfg-token-instagram",
                  api_key: "9876543210",
                  api_secret: "1031685316943517",
                },
              ],
              error: null,
            }),
        }),
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/1031685316943517?fields=instagram_business_account")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({ error: { message: "Unsupported get request." } }),
          { status: 403 },
        ),
      );
    }
    if (url.includes("/me/accounts")) {
      return Promise.resolve(
        new Response(JSON.stringify({ data: [] }), { status: 200 }),
      );
    }
    throw new Error(`Unexpected fetch URL in inaccessible instagram page test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer service",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "instagram_ads",
      credentialMode: "platform_wallet",
      campaignData: {
        name: "Instagram Inaccessible Page",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(400);
  expect(body.success).toBe(false);
  expect(body.error).toContain("Configured page_id 1031685316943517 is not accessible");
});

test("recovers from stale instagram actor/page pair by refreshing identity and retrying creative", async () => {
  const auth = {
    getUser: vi.fn().mockResolvedValue({
      data: { user: { id: "user1" } },
      error: null,
    }),
  };
  const updateEqMock = vi.fn(async () => ({ error: null }));
  const updateMockForConnections = vi.fn(() => ({
    eq: updateEqMock,
  }));
  const fromMock = vi.fn((table: string) => {
    if (table === "ad_platform_publications") {
      return {
        upsert: upsertMock,
        update: updateMock,
      } as Record<string, unknown>;
    }
    if (table === "ads") {
      return {
        select: () => ({
          eq: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: adRecord, error: null }),
              maybeSingle: async () => ({ data: adRecord, error: null }),
            };
            return chain;
          },
        }),
      } as Record<string, unknown>;
    }
    if (table === "user_platform_connections") {
      return {
        select: () => {
          const connection = {
            id: "conn-instagram",
            access_token: "fb-token",
            status: "connected",
            last_error: null,
            account_id: "act123",
            page_id: "fb_page_old",
            instagram_actor_id: "ig_actor_old",
            provider_account_id: null,
            account_name: "instagram-connection",
          };
          const chain = {
            eq: () => chain,
            maybeSingle: async () => ({ data: connection, error: null }),
          };
          return chain;
        },
        update: updateMockForConnections,
      } as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  });
  createClientMock.mockReturnValue({ auth, from: fromMock });

  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  let meAccountsCalls = 0;
  let creativeAttemptCount = 0;
  fetchMock.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/me/accounts")) {
      meAccountsCalls += 1;
      if (meAccountsCalls >= 3) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: [
                {
                  id: "fb_page_new",
                  instagram_business_account: { id: "ig_actor_new" },
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                id: "fb_page_old",
                instagram_business_account: { id: "ig_actor_old" },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/fb_page_old?fields=instagram_business_account")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "fb_page_old",
            instagram_business_account: { id: "ig_actor_old" },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("fields=funding_source_details")) {
      return Promise.resolve(
        new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/instagram_accounts")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [{ id: "ig_actor_old", username: "adverteese" }],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/campaigns")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "camp1" }), { status: 200 }));
    }
    if (url.includes("/adsets")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "adset1" }), { status: 200 }));
    }
    if (url.includes("/adcreatives")) {
      creativeAttemptCount += 1;
      if (creativeAttemptCount === 1) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: {
                message:
                  "Invalid parameter: instagram_actor_id must be a valid instagram account id",
              },
            }),
            { status: 400 },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
      );
    }
    if (url.endsWith("/ads")) {
      return Promise.resolve(new Response(JSON.stringify({ id: "ad1" }), { status: 200 }));
    }
    throw new Error(`Unexpected fetch URL in stale instagram identity test: ${url}`);
  });

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "instagram_ads",
      campaignData: {
        name: "Instagram stale identity campaign",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();
  expect(res.status).toBe(200);
  expect(body.success).toBe(true);

  const creativeCalls = fetchMock.mock.calls.filter(
    (call) => typeof call[0] === "string" && call[0].includes("/adcreatives"),
  );
  expect(creativeCalls.length).toBe(2);

  const finalCreativeBody = JSON.parse(creativeCalls[1]?.[1]?.body ?? "{}");
  expect(finalCreativeBody.object_story_spec.page_id).toBe("fb_page_old");
  expect(finalCreativeBody.object_story_spec.instagram_actor_id).toBeUndefined();

  expect(updateMockForConnections).toHaveBeenCalledWith({
    page_id: "fb_page_old",
    instagram_actor_id: null,
  });
  expect(updateEqMock).toHaveBeenCalledWith("id", "conn-instagram");
});

test("rejects canonical graph placement keys without facebook_ prefix", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Graph Placement Canonical",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["feed"],
      },
    }),
  });

  const res = await handler(req);
  const body = await res.json();

  expect(res.status).toBe(400);
  expect(body.success).toBe(false);
  expect(body.error).toContain("Placement \"feed\" is not allowed");
});

test("fails when locations cannot be resolved", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ data: [] }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Location Test",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["Atlantis"],
        placement: ["facebook_feed"],
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(400);
  const body = await res.json();
  expect(body.success).toBe(false);
  expect(body.error).toMatch(/None of the provided locations/i);
  expect(publication.status).toBe("failed");
});

test("uses provided beneficiary and payor identity when supplied", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Identity Override",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["facebook_feed"],
        beneficiaryName: "Acme Beneficiary",
        payorName: "Acme Payor",
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);

  const adsetCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adsets"),
  );
  expect(adsetCall).toBeDefined();
  const adsetBody = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetBody.dsa_beneficiary).toBe("Acme Beneficiary");
  expect(adsetBody.dsa_payor).toBe("Acme Payor");
});

test("falls back to campaign name DSA identity when none provided", async () => {
  const fetchMock = (globalThis as any).fetch as ReturnType<typeof vi.fn>;
  const responses = [
    new Response(JSON.stringify({ funding_source_details: { id: "fund1" } }), {
      status: 200,
    }),
    new Response(JSON.stringify({ id: "camp1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "adset1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "creative1" }), { status: 200 }),
    new Response(JSON.stringify({ id: "ad1" }), { status: 200 }),
  ];
  fetchMock.mockImplementation(() => Promise.resolve(responses.shift()!));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Fallback Identity Campaign",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["facebook_feed"],
        beneficiaryName: "   ",
        payorName: "",
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(200);

  const adsetCall = fetchMock.mock.calls.find(
    (call) => typeof call[0] === "string" && call[0].includes("/adsets"),
  );
  expect(adsetCall).toBeDefined();
  const adsetBody = JSON.parse(adsetCall?.[1]?.body ?? "{}");
  expect(adsetBody.dsa_beneficiary).toBe("Fallback Identity Campaign");
  expect(adsetBody.dsa_payor).toBe("Fallback Identity Campaign");
});

test("rejects create campaign with invalid audience string", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "create_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignData: {
        name: "Invalid Audience Campaign",
        description: "desc",
        imageUrl: "https://example.com/img.jpg",
        ctaText: "Learn",
        ctaUrl: "https://example.com",
        budget: 10,
        locations: ["US"],
        placement: ["facebook_feed"],
        beneficiaryName: "   ",
        payorName: "",
        targetAudience: "",
      },
    }),
  });

  const res = await handler(req);
  expect(res.status).toBe(400);
  const body = await res.json();
  expect(body.success).toBe(false);
  expect(body.error).toContain("targetAudience");
});

test("fails without authorization", async () => {
  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "pause_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignId: "camp1",
    }),
  });
  const res = await handler(req);
  expect(res.status).toBe(500);
  const body = await res.json();
  expect(body.success).toBe(false);
});

test("handles RLS failures", async () => {
  updateMock.mockImplementationOnce(() => ({
    eq: () => ({
      eq: () => Promise.reject(new Error("RLS violation")),
    }),
  }));

  const req = new Request("http://localhost", {
    method: "POST",
    headers: {
      Authorization: "Bearer token",
      "Content-Type": "application/json",
      Origin: "http://localhost",
    },
    body: JSON.stringify({
      action: "pause_campaign",
      adId: "ad1",
      platform: "facebook_ads",
      campaignId: "camp1",
    }),
  });
  const res = await handler(req);
  expect(res.status).toBe(500);
  const body = await res.json();
  expect(body.success).toBe(false);
});
