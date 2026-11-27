export type GeneratedImageEntry =
  | string
  | {
      url?: string;
      targetRatio?: string;
      requestedSize?: string;
      fallback?: boolean;
    };

export const selectGeneratedImage = (images?: Record<string, GeneratedImageEntry>) => {
  if (!images) return undefined;
  const preferredOrder = ['1:1', '4:5', '16:9', '9:16'] as const;
  for (const key of preferredOrder) {
    const candidate = images[key];
    const url = typeof candidate === 'string' ? candidate : candidate?.url;
    if (typeof url === 'string' && url.trim().length > 0) {
      return url;
    }
  }
  for (const value of Object.values(images)) {
    const url = typeof value === 'string' ? value : value?.url;
    if (typeof url === 'string' && url.trim().length > 0) {
      return url;
    }
  }
  return undefined;
};
