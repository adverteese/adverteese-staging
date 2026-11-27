import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('https://deno.land/x/imagescript@1.2.15/mod.ts', () => {
  class MockImage {
    static RESIZE_NEAREST_NEIGHBOR = 'RESIZE_NEAREST_NEIGHBOR';
    static RESIZE_AUTO = 'RESIZE_AUTO';

    width: number;
    height: number;

    constructor(width: number, height: number) {
      this.width = Math.round(width);
      this.height = Math.round(height);
    }

    static async decode(data: Uint8Array) {
      const text = new TextDecoder().decode(data);
      const parsed = JSON.parse(text);
      if (typeof parsed.width !== 'number' || typeof parsed.height !== 'number') {
        throw new Error('Invalid mock image payload');
      }
      return new MockImage(parsed.width, parsed.height);
    }

    crop(_x: number, _y: number, width: number, height: number) {
      return new MockImage(width, height);
    }

    resize(width: number | string, height: number | string) {
      let finalWidth = typeof width === 'number' ? Math.round(width) : this.width;
      let finalHeight = typeof height === 'number' ? Math.round(height) : this.height;

      if (width === MockImage.RESIZE_AUTO) {
        finalWidth = Math.round((this.width / this.height) * finalHeight);
      }

      if (height === MockImage.RESIZE_AUTO) {
        finalHeight = Math.round((this.height / this.width) * finalWidth);
      }

      return new MockImage(finalWidth, finalHeight);
    }

    async encode() {
      const payload = JSON.stringify({ width: this.width, height: this.height });
      return new TextEncoder().encode(payload);
    }
  }

  return { Image: MockImage };
});

const { handleEnhancedAIGeneration } = await import(
  '../../supabase/functions/enhanced-ai-generation/handler.ts'
);

declare global {
  var Deno: { env: { get: (key: string) => string | undefined } } | undefined;
}

const encodeImageMeta = (width: number, height: number) =>
  Buffer.from(JSON.stringify({ width, height }), 'utf8').toString('base64');

describe('handleEnhancedAIGeneration', () => {
  const originalFetch = global.fetch;
  const originalDeno = globalThis.Deno;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalDeno) {
      globalThis.Deno = originalDeno;
    } else {
      // @ts-expect-error cleanup
      delete globalThis.Deno;
    }
  });

  it('falls back to OpenAI generation when template hints are absent', async () => {
    const envGetMock = vi.fn((key: string) => {
      if (key === 'OPENAI_API_KEY') return 'test-key';
      return '';
    });
    globalThis.Deno = { env: { get: envGetMock } };

    const openAIResponse = {
      id: 'test',
      model: 'gpt-4o',
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: 'AI Title',
              description: 'AI Description',
              cta: 'AI CTA',
              performance_prediction: {
                click_rate: '10%',
                engagement_score: '8',
                target_match: '9',
              },
              optimization_tips: ['tip1', 'tip2', 'tip3'],
            }),
          },
        },
      ],
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(openAIResponse), { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessInfo: 'Test Business',
        targetAudience: 'Busy professionals',
        campaignGoals: 'Increase sales of subscriptions',
      }),
    });

    const response = await handleEnhancedAIGeneration(request);
    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data.title).toBe('AI Title');
    expect(data.description).toBe('AI Description');
    expect(data.cta).toBe('AI CTA');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.openai.com/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(envGetMock).toHaveBeenCalledWith('OPENAI_API_KEY');
  });

  it('populates image map when Gemini returns base64 data only', async () => {
    const envGetMock = vi.fn((key: string) => {
      if (key === 'OPENAI_API_KEY') return 'test-key';
      if (key === 'GEMINI_API_KEY') return 'gemini-key';
      return '';
    });
    globalThis.Deno = { env: { get: envGetMock } };

    const openAIResponse = {
      id: 'test',
      model: 'gpt-4o',
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: 'AI Title',
              description: 'AI Description',
              cta: 'AI CTA',
              performance_prediction: {
                click_rate: '10%',
                engagement_score: '8',
                target_match: '9',
              },
              optimization_tips: ['tip1', 'tip2', 'tip3'],
            }),
          },
        },
      ],
    };

    const base64Payload = encodeImageMeta(1024, 1024);

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (typeof input === 'string' && input.includes('chat/completions')) {
        return Promise.resolve(new Response(JSON.stringify(openAIResponse), { status: 200 }));
      }

      if (
        typeof input === 'string' &&
        input.startsWith(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent',
        )
      ) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        inlineData: {
                          mimeType: 'image/png',
                          data: base64Payload,
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }

      return Promise.resolve(new Response(null, { status: 404 }));
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessInfo: 'Test Business',
        targetAudience: 'Busy professionals',
        campaignGoals: 'Increase sales of subscriptions',
        generateImage: true,
      }),
    });

    const response = await handleEnhancedAIGeneration(request);
    expect(response.ok).toBe(true);

    const data = await response.json();

    expect(data.images).toBeDefined();
    const imageValues = Object.values(data.images ?? {});
    expect(imageValues).toHaveLength(4);
    imageValues.forEach((value) => {
      const url = typeof value === 'string' ? value : value?.url;
      expect(typeof url).toBe('string');
      expect(url?.startsWith('data:image/png;base64,')).toBe(true);
      expect(url?.length ?? 0).toBeGreaterThan('data:image/png;base64,'.length);
      if (typeof value !== 'string') {
        expect(value?.targetRatio).toBeDefined();
        expect(value?.requestedSize).toBeDefined();
      }
    });

    const geminiImageCalls = fetchMock.mock.calls.filter(
      ([input]) =>
        typeof input === 'string' &&
        input.startsWith(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent',
        ),
    );
    expect(geminiImageCalls).toHaveLength(4);
    geminiImageCalls.forEach(([url, init]) => {
      expect(String(url)).toContain(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent',
      );
      expect(String(url)).toContain('key=gemini-key');
      const headers = new Headers(init?.headers as Record<string, string> | undefined);
      expect(headers.get('x-goog-api-key')).toBe('gemini-key');
      expect(headers.get('content-type')).toContain('application/json');
      const body = init?.body ? JSON.parse(init.body as string) : undefined;
      expect(Array.isArray(body?.contents)).toBe(true);
      expect(body?.contents?.[0]?.parts?.[0]?.text).toContain('Advertisement image for');
    });
  });

  it('marks image generation failure when only gradient fallbacks are available', async () => {
    const envGetMock = vi.fn(() => '');
    globalThis.Deno = { env: { get: envGetMock } };

    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessInfo: 'Template Business',
        targetAudience: 'Families',
        campaignGoals: 'Increase awareness',
        platform: 'facebook_ads',
        objective: 'awareness',
        placement: 'feed',
        format: 'image',
        generateImage: true,
      }),
    });

    const response = await handleEnhancedAIGeneration(request);
    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data.model).toBe('template_catalog');
    expect(data.image_generation_failed).toBe(true);

    const images = (data.images ?? {}) as Record<string, { url?: string; fallback?: boolean }>;
    expect(Object.keys(images)).toEqual(['1:1', '4:5', '9:16', '16:9']);

    const square = images['1:1'];
    expect(square?.fallback).toBe(true);
    expect(square?.url).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it('falls back to gradients when Gemini requests fail', async () => {
    const envGetMock = vi.fn((key: string) => {
      if (key === 'OPENAI_API_KEY') return 'fallback-openai-key';
      if (key === 'GEMINI_API_KEY') return 'failing-gemini-key';
      return '';
    });
    globalThis.Deno = { env: { get: envGetMock } };

    const openAIResponse = {
      id: 'test',
      model: 'gpt-4o',
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: 'AI Title',
              description: 'AI Description',
              cta: 'AI CTA',
              performance_prediction: {
                click_rate: '10%',
                engagement_score: '8',
                target_match: '9',
              },
              optimization_tips: ['tip1', 'tip2', 'tip3'],
            }),
          },
        },
      ],
    };

    let geminiCallCount = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (typeof input === 'string' && input.includes('chat/completions')) {
        return Promise.resolve(new Response(JSON.stringify(openAIResponse), { status: 200 }));
      }

      if (
        typeof input === 'string' &&
        input.startsWith(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent',
        )
      ) {
        geminiCallCount += 1;
        return Promise.resolve(new Response('error', { status: 500 }));
      }

      return Promise.resolve(new Response(null, { status: 404 }));
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessInfo: 'Test Business',
        targetAudience: 'Busy professionals',
        campaignGoals: 'Increase sales of subscriptions',
        generateImage: true,
      }),
    });

    const response = await handleEnhancedAIGeneration(request);
    expect(response.ok).toBe(true);

    const data = await response.json();
    const images = (data.images ?? {}) as Record<string, { url?: string; fallback?: boolean }>;

    expect(Object.keys(images)).toContain('1:1');
    expect(images['1:1']?.fallback).toBe(true);
    expect(images['1:1']?.url).toMatch(/^data:image\/svg\+xml;base64,/);

    expect(data.image_generation_failed).toBe(true);

    expect(geminiCallCount).toBe(4);

    const imageCalls = fetchMock.mock.calls.filter(
      ([input]) =>
        typeof input === 'string' &&
        input.startsWith(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent',
        ),
    );
    expect(imageCalls).toHaveLength(4);
  });

  it('crops 4:5 variant to requested ratio', async () => {
    const envGetMock = vi.fn((key: string) => {
      if (key === 'OPENAI_API_KEY') return 'test-key';
      if (key === 'GEMINI_API_KEY') return 'gemini-key';
      return '';
    });
    globalThis.Deno = { env: { get: envGetMock } };

    const openAIResponse = {
      id: 'test',
      model: 'gpt-4o',
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: 'AI Title',
              description: 'AI Description',
              cta: 'AI CTA',
              performance_prediction: {
                click_rate: '10%',
                engagement_score: '8',
                target_match: '9',
              },
              optimization_tips: ['tip1', 'tip2', 'tip3'],
            }),
          },
        },
      ],
    };

    const imagePayloads = [
      encodeImageMeta(1024, 1024),
      encodeImageMeta(1024, 1792),
      encodeImageMeta(1024, 1792),
      encodeImageMeta(1792, 1024),
    ];

    let imageCall = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (typeof input === 'string' && input.includes('chat/completions')) {
        return Promise.resolve(new Response(JSON.stringify(openAIResponse), { status: 200 }));
      }

      if (
        typeof input === 'string' &&
        input.startsWith(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent',
        )
      ) {
        const payload = imagePayloads[imageCall] ?? imagePayloads[imagePayloads.length - 1];
        imageCall += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        inlineData: {
                          mimeType: 'image/png',
                          data: payload,
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }

      return Promise.resolve(new Response(null, { status: 404 }));
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessInfo: 'Test Business',
        targetAudience: 'Busy professionals',
        campaignGoals: 'Increase sales of subscriptions',
        generateImage: true,
      }),
    });

    const response = await handleEnhancedAIGeneration(request);
    expect(response.ok).toBe(true);

    const data = await response.json();
    const imageVariant = data.images?.['4:5'];
    expect(imageVariant).toBeDefined();
    const url = typeof imageVariant === 'string' ? imageVariant : imageVariant?.url;
    expect(typeof url).toBe('string');
    const payload = url?.split(',')[1] ?? '';
    const decoded = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    expect(decoded.width).toBeGreaterThan(0);
    expect(decoded.height).toBeGreaterThan(0);
    expect(decoded.width / decoded.height).toBeCloseTo(4 / 5, 2);
  });

  it('returns template-generated content with image variants when requested', async () => {
    const envGetMock = vi.fn((key: string) => {
      if (key === 'OPENAI_API_KEY') return 'test-key';
      if (key === 'GEMINI_API_KEY') return 'gemini-key';
      return '';
    });
    globalThis.Deno = { env: { get: envGetMock } };

    const imagePayloads = [
      encodeImageMeta(1024, 1024),
      encodeImageMeta(1024, 1792),
      encodeImageMeta(1024, 1792),
      encodeImageMeta(1792, 1024),
    ];

    let imageCall = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (
        typeof input === 'string' &&
        input.startsWith(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent',
        )
      ) {
        const payload = imagePayloads[imageCall] ?? imagePayloads[imagePayloads.length - 1];
        imageCall += 1;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        inlineData: {
                          mimeType: 'image/png',
                          data: payload,
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }

      return Promise.resolve(new Response(null, { status: 404 }));
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessInfo: 'Template Corp',
        targetAudience: 'Eco-conscious families',
        campaignGoals: 'Build awareness for a new eco-friendly product',
        platform: 'facebook_ads',
        objective: 'awareness',
        placement: 'feed',
        format: 'image',
        generateImage: true,
        brandKit: {
          palette: ['#112233', '#445566'],
          styleAdjectives: ['bold', 'clean'],
        },
        brand_name: 'Template Corp',
        offer: 'Special Launch Discount',
        cta: 'Shop Now',
      }),
    });

    const response = await handleEnhancedAIGeneration(request);
    expect(response.ok).toBe(true);

    const data = await response.json();

    expect(data.model).toBe('template_catalog');
    expect(data.title).toContain('Template Corp');
    expect(data.description).toContain('Special Launch Discount');
    expect(data.cta).toBe('Shop Now');
    expect(data.template_metadata).toEqual(
      expect.objectContaining({
        mediaType: 'image',
        thumbnailUrl: expect.stringContaining('/facebook/awareness-feed-cover.jpg'),
      }),
    );

    const chatCall = fetchMock.mock.calls.find(
      ([input]) => typeof input === 'string' && input.includes('chat/completions'),
    );
    expect(chatCall).toBeUndefined();

    expect(data.images).toBeDefined();
    const keys = Object.keys(data.images ?? {});
    expect(keys.sort()).toEqual(['16:9', '1:1', '4:5', '9:16'].sort());

    keys.forEach((key) => {
      const entry = data.images?.[key];
      const url = typeof entry === 'string' ? entry : entry?.url;
      expect(typeof url).toBe('string');
      expect(url?.startsWith('data:image/png;base64,')).toBe(true);
      if (typeof entry !== 'string') {
        expect(entry?.targetRatio).toBeDefined();
        expect(entry?.requestedSize).toBeDefined();
      }
    });

    expect(data.textLimits).toEqual({ title: 40, description: 125, cta: 20 });
  });

  it('maps UI impact levels to normalized fallback metrics', async () => {
    const envGetMock = vi.fn(() => undefined);
    globalThis.Deno = { env: { get: envGetMock } };

    const requestPayload = {
      businessInfo: 'Fallback Business',
      targetAudience: 'Local shoppers',
      campaignGoals: 'Drive in-store visits',
    };

    const createRequest = (impactLevel: string) =>
      new Request('http://localhost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...requestPayload, impactLevel }),
      });

    const mediumResponse = await handleEnhancedAIGeneration(createRequest('medium'));
    expect(mediumResponse.ok).toBe(true);
    const mediumData = await mediumResponse.json();
    expect(mediumData.model).toBe('enhanced_fallback');
    expect(mediumData.impactLevel).toBe('medium');
    expect(mediumData.template_metadata).toBeNull();
    expect(mediumData.performance_prediction.click_rate).toBe('5-8%');
    expect(mediumData.performance_prediction.engagement_score).toBe('6');

    const ultraResponse = await handleEnhancedAIGeneration(createRequest('ultra'));
    expect(ultraResponse.ok).toBe(true);
    const ultraData = await ultraResponse.json();
    expect(ultraData.model).toBe('enhanced_fallback');
    expect(ultraData.impactLevel).toBe('ultra');
    expect(ultraData.template_metadata).toBeNull();
    expect(ultraData.performance_prediction.click_rate).toBe('9-14%');
    expect(ultraData.performance_prediction.engagement_score).toBe('9');
  });
});
