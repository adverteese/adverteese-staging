// Share links for an Adverteese ad page. Each link carries a short label
// (?from=whatsapp) so Adverteese can count where visits come from.

export const SHARE_SOURCES = [
  { key: 'facebook', label: 'Facebook' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'email', label: 'Email' },
  { key: 'tiktok', label: 'TikTok' },
  { key: 'other', label: 'Anywhere else' },
] as const;

const MAX_SOURCE_CHARS = 24;

/** Keep only a short, safe word: lowercase letters, numbers, - and _. */
export function cleanSource(raw: string | null | undefined): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, MAX_SOURCE_CHARS);
}

export function buildShareLink(origin: string, slug: string, source: string): string {
  const base = origin.replace(/\/+$/, '');
  const clean = cleanSource(source);
  const url = `${base}/ads/${encodeURIComponent(slug)}`;
  return clean ? `${url}?from=${clean}` : url;
}
