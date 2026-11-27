export const AD_TITLE_MAX_LENGTH = 35;
export const AD_DESCRIPTION_MAX_LENGTH = 125;

const WHITESPACE_REGEX = /\s/;

export const truncateAtWordBoundary = (value: string, maxLength: number): string => {
  if (typeof value !== 'string') return '';
  if (value.length <= maxLength) {
    return value;
  }
  const clipped = value.slice(0, maxLength);
  for (let i = clipped.length - 1; i >= 0; i -= 1) {
    if (WHITESPACE_REGEX.test(clipped[i] ?? '')) {
      const candidate = clipped.slice(0, i).trimEnd();
      if (candidate.length > 0) {
        return candidate;
      }
    }
  }
  return clipped.trimEnd();
};
