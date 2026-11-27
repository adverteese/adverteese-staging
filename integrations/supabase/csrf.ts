import { env } from '@/lib/env';

const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY;
const SUPABASE_FUNCTIONS_URL = env.SUPABASE_FUNCTIONS_URL;

// Build a robust allowlist of origins:
// 1) Anything explicitly provided via env (comma separated)
// 2) Always include the core Supabase project origin
// 3) If a functions domain is configured, include its origin too
const ENV_ALLOWED = (env.SUPABASE_ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const DERIVED_ORIGINS = [originOf(SUPABASE_URL), originOf(SUPABASE_FUNCTIONS_URL)].filter(
  (v): v is string => Boolean(v),
);

const SUPABASE_ALLOWED_ORIGINS = Array.from(new Set<string>([...ENV_ALLOWED, ...DERIVED_ORIGINS]));

let inMemoryToken = '';

function resolveFunctionsBase(): string {
  const base = (
    SUPABASE_FUNCTIONS_URL || `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1`
  ).replace(/\/+$/, '');
  return base;
}

function resolveTokenEndpoint(): string {
  // Always append /csrf-token to the functions base. If base already includes
  // /functions/v1, this yields the correct default path; if base is a
  // functions domain (e.g., https://xyz.functions.supabase.co), edge functions
  // are addressed as /{functionName}, so /csrf-token is still correct.
  const base = resolveFunctionsBase();
  return `${base}/csrf-token`;
}

export function getCsrfToken(): string {
  if (inMemoryToken) return inMemoryToken;
  const match = document.cookie.split('; ').find((row) => row.startsWith('csrf-token='));
  return match ? match.split('=')[1] : '';
}

let tokenPromise: Promise<void> | null = null;

export function ensureCsrfToken(forceRefresh = false): Promise<void> {
  // When forceRefresh is true (e.g., after a 403), bypass cached values and fetch a fresh token.
  if (!forceRefresh && getCsrfToken()) {
    return Promise.resolve();
  }
  if (forceRefresh) {
    inMemoryToken = '';
    tokenPromise = null;
  }
  if (!tokenPromise) {
    const functionsBase = resolveFunctionsBase();
    const supabaseOrigin = originOf(functionsBase);
    if (!supabaseOrigin || !SUPABASE_ALLOWED_ORIGINS.includes(supabaseOrigin)) {
      return Promise.reject(new Error(`Supabase origin ${supabaseOrigin} is not allowed`));
    }
    const tokenEndpoint = resolveTokenEndpoint();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    tokenPromise = fetch(tokenEndpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      credentials: 'include',
      signal: controller.signal,
    })
      .finally(() => clearTimeout(timeoutId))
      .then(async (res) => {
        if (!res.ok) {
          const responseText = await res.text().catch(() => '');
          const detail = responseText ? ` - ${responseText}` : '';
          throw new Error(`Failed to fetch CSRF token: ${res.status} ${res.statusText}${detail}`);
        }
        try {
          const data = await res.json().catch(() => ({}));
          if (data && typeof data.token === 'string' && data.token) {
            inMemoryToken = data.token;
          }
        } catch {
          // ignore parse errors
        }
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') {
          tokenPromise = null;
          const error = new Error('Fetching CSRF token timed out after 5s');
          console.error('Failed to fetch CSRF token', error);
          throw error;
        }
        tokenPromise = null;
        console.error('Failed to fetch CSRF token', err);
        throw err;
      })
      .then(
        () =>
          new Promise<void>((resolve) => {
            // Fallback: if cookie becomes available, ensure getCsrfToken returns it
            // Otherwise, we rely on inMemoryToken populated above
            const deadline = Date.now() + 3000; // up to 3s
            const check = () => {
              if (getCsrfToken() || inMemoryToken) {
                resolve();
              } else if (Date.now() < deadline) {
                setTimeout(check, 50);
              } else {
                resolve();
              }
            };
            check();
          }),
      );
  }
  return tokenPromise;
}
