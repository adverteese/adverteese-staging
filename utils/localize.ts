/**
 * Utility helpers for localizing text, numbers and currency to a given locale.
 * These functions run in both browser and server contexts.
 */

export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatCurrency(value: number, locale: string, currency: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(value);
}

/**
 * Translate text to a target locale, adapting idioms and tone. If no API key is
 * provided the original text is returned.
 */
export async function localizeText(
  text: string,
  locale: string,
  {
    tone,
    readingLevel,
    apiKey = (globalThis as { Deno?: { env?: { get: (key: string) => string | undefined } } }).Deno?.env?.get(
      'OPENAI_API_KEY',
    ),
  }: {
    tone?: string;
    readingLevel?: string;
    apiKey?: string;
  } = {},
): Promise<string> {
  if (!apiKey) return text;

  const prompt = `Rewrite the following text in ${locale} locale${
    tone ? ` using a ${tone} tone` : ''
  }${readingLevel ? ` at a ${readingLevel} reading level` : ''}. Adapt idioms to sound natural.`;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: text },
      ],
      temperature: 0.7,
      max_tokens: 300,
    }),
  });

  if (!res.ok) return text;
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || text;
}

/**
 * Localize a piece of content with optional numeric formatting.
 */
export async function localizeContent(
  text: string,
  locale: string,
  opts?: {
    numbers?: number[];
    currency?: { value: number; code: string };
    tone?: string;
    readingLevel?: string;
    apiKey?: string;
  },
): Promise<{
  text: string;
  numbers: string[];
  currency?: string;
}> {
  const localizedText = await localizeText(text, locale, {
    tone: opts?.tone,
    readingLevel: opts?.readingLevel,
    apiKey: opts?.apiKey,
  });

  const formattedNumbers = (opts?.numbers || []).map((n) => formatNumber(n, locale));
  const formattedCurrency = opts?.currency
    ? formatCurrency(opts.currency.value, locale, opts.currency.code)
    : undefined;

  return {
    text: localizedText,
    numbers: formattedNumbers,
    currency: formattedCurrency,
  };
}
