type LocationClassification =
  | { type: 'country'; keys: Set<string> }
  | { type: 'city'; keys: Set<string>; parentKeys: Set<string> };

const normalizeTokens = (value: string) =>
  value
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

export const buildLocationKeys = (value: string): Set<string> => {
  const keys = new Set<string>();
  const trimmed = value.trim();
  if (!trimmed) return keys;
  const lower = trimmed.toLowerCase();
  if (lower) {
    keys.add(lower);
  }
  const sanitized = lower.replace(/[^a-z0-9\s]/gi, ' ').replace(/\s+/g, ' ').trim();
  if (sanitized && sanitized !== lower) {
    keys.add(sanitized);
  }
  if (sanitized) {
    keys.add(sanitized.replace(/\s+/g, ''));
  } else {
    keys.add(lower.replace(/\s+/g, ''));
  }
  const tokens = normalizeTokens(sanitized || lower);
  if (tokens.length > 1) {
    const initials = tokens.map((token) => token[0]).join('');
    if (initials.length >= 2) {
      keys.add(initials);
    }
  } else if (tokens.length === 1 && tokens[0].length <= 3) {
    keys.add(tokens[0]);
  }
  return keys;
};

export const classifyLocationTarget = (value: string): LocationClassification | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parts = trimmed
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const keys = buildLocationKeys(trimmed);
  if (parts.length >= 2) {
    const parentRaw = parts[parts.length - 1];
    const parentKeys = buildLocationKeys(parentRaw);
    if (parentKeys.size > 0) {
      return {
        type: 'city',
        keys,
        parentKeys,
      };
    }
  }
  return {
    type: 'country',
    keys,
  };
};

const shareAnyKey = (a?: Set<string>, b?: Set<string>) => {
  if (!a || !b) return false;
  for (const key of a) {
    if (b.has(key)) {
      return true;
    }
  }
  return false;
};

export const findConflictingLocation = (
  location: string,
  existingLocations: string[],
): string | null => {
  const classification = classifyLocationTarget(location);
  if (!classification) return null;
  for (const existing of existingLocations) {
    const existingMeta = classifyLocationTarget(existing);
    if (!existingMeta) continue;
    if (
      classification.type === 'city' &&
      existingMeta.type === 'country' &&
      shareAnyKey(classification.parentKeys, existingMeta.keys)
    ) {
      return existing;
    }
    if (
      classification.type === 'country' &&
      existingMeta.type === 'city' &&
      shareAnyKey(existingMeta.parentKeys, classification.keys)
    ) {
      return existing;
    }
    if (
      classification.type === 'city' &&
      existingMeta.type === 'city' &&
      shareAnyKey(classification.parentKeys, existingMeta.parentKeys)
    ) {
      return existing;
    }
  }
  return null;
};

export type { LocationClassification };
