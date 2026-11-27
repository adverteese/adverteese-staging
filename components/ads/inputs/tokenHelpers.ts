// @ts-nocheck
/**
 * How it works: Provides shared sanitisation and serialisation helpers for tokenised
 * targeting inputs so the UI and persistence layers stay consistent. Values hydrate
 * from JSON arrays first, then fall back to RFC 4180–style CSV parsing for legacy
 * strings; formatting mirrors the CSV escaping rules so commas and quotes round-trip.
 * How to run: Import the functions into any module that needs to sanitise or
 * transform comma-separated targeting values.
 * Assumptions: Callers pass plain strings and handle null/undefined guards before
 * invoking these helpers.
 * Limits: Minimal normalisation (removes angle brackets, condenses whitespace) and
 * does not perform locale-specific casing.
 */
const assertString = (value: unknown, label: string): asserts value is string => {
  if (typeof value !== 'string') {
    throw new TypeError(`${label} must be a string.`);
  }
};

export const sanitizeToken = (token: string): string => {
  assertString(token, 'Token value');
  return token
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

const parseJsonTokens = (raw: string): string[] | null => {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;

    return parsed
      .map((entry) => sanitizeToken(typeof entry === 'string' ? entry : String(entry)))
      .filter(Boolean);
  } catch {
    return null;
  }
};

type CsvState = 'unquoted' | 'quoted' | 'post-quote';

const shouldSplitOn = (char: string): boolean => char === ',' || char === '\n' || char === '\r';

const parseCsvTokens = (input: string): string[] => {
  const tokens: string[] = [];
  let buffer = '';
  let state: CsvState = 'unquoted';

  const commitBuffer = () => {
    tokens.push(buffer);
    buffer = '';
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];

    if (state === 'quoted') {
      if (char === '"') {
        if (input[index + 1] === '"') {
          buffer += '"';
          index += 1;
          continue;
        }

        state = 'post-quote';
        continue;
      }

      buffer += char;
      continue;
    }

    if (state === 'post-quote') {
      if (shouldSplitOn(char)) {
        if (char === '\r' && input[index + 1] === '\n') {
          index += 1;
        }
        commitBuffer();
        state = 'unquoted';
        continue;
      }

      if (/\s/.test(char)) {
        continue;
      }

      buffer += char;
      state = 'unquoted';
      continue;
    }

    if (char === '"') {
      state = 'quoted';
      continue;
    }

    if (shouldSplitOn(char)) {
      if (char === '\r' && input[index + 1] === '\n') {
        index += 1;
      }
      commitBuffer();
      state = 'unquoted';
      continue;
    }

    buffer += char;
  }

  commitBuffer();

  return tokens;
};

export const tokenizeValue = (raw: string): string[] => {
  assertString(raw, 'Token source');
  if (!raw) return [];

  const trimmed = raw.trim();
  if (!trimmed) return [];

  const fromJson = parseJsonTokens(trimmed);
  if (fromJson) return fromJson;

  const tokens = parseCsvTokens(trimmed);

  return tokens.map((entry) => sanitizeToken(entry)).filter(Boolean);
};

export const formatTokens = (tokens: string[]): string => {
  if (!Array.isArray(tokens)) {
    throw new TypeError('formatTokens expects an array of strings.');
  }

  const sanitized = tokens
    .map((token, index) => {
      if (typeof token !== 'string') {
        throw new TypeError(`Token at position ${index} must be a string.`);
      }
      return sanitizeToken(token);
    })
    .filter(Boolean);
  if (!sanitized.length) return '';

  const csvSafe = sanitized
    .map((token) => {
      const needsQuotes = /[",\n\r]/.test(token);
      const escaped = token.replace(/"/g, '""');
      return needsQuotes ? `"${escaped}"` : escaped;
    })
    .join(',');

  return csvSafe;
};
