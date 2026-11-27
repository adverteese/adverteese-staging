const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const cleanString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const cleanNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

export interface MediaProvenanceMetadata {
  templateId?: string;
  templateAssetId?: string;
  source?: string;
  provider?: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  aspectRatio?: string;
  durationSeconds?: number;
  prompt?: string;
}

export const extractMediaMetadata = (
  metadata?: Record<string, unknown> | null,
  fallback?: Partial<MediaProvenanceMetadata>,
): MediaProvenanceMetadata => {
  const bag = isPlainRecord(metadata) ? metadata : {};
  const sources: Array<Partial<MediaProvenanceMetadata>> = [];
  if (fallback) {
    sources.push(fallback);
  }
  sources.push(bag as Partial<MediaProvenanceMetadata>);

  const pickString = (key: keyof MediaProvenanceMetadata) => {
    for (const source of sources) {
      const value = cleanString((source as Record<string, unknown>)[key as string]);
      if (value) return value;
    }
    return undefined;
  };

  const pickNumber = (key: keyof MediaProvenanceMetadata) => {
    for (const source of sources) {
      const value = cleanNumber((source as Record<string, unknown>)[key as string]);
      if (value !== undefined) return value;
    }
    return undefined;
  };

  return {
    templateId: pickString('templateId'),
    templateAssetId: pickString('templateAssetId'),
    source: pickString('source'),
    provider: pickString('provider'),
    thumbnailUrl: pickString('thumbnailUrl'),
    width: pickNumber('width'),
    height: pickNumber('height'),
    aspectRatio: pickString('aspectRatio'),
    prompt: pickString('prompt'),
    durationSeconds: pickNumber('durationSeconds'),
  };
};

export const buildMediaMetadata = (
  media: Partial<MediaProvenanceMetadata> & { metadata?: Record<string, unknown> | null },
): Record<string, unknown> => {
  const base = isPlainRecord(media.metadata) ? { ...media.metadata } : {};

  const setString = (key: keyof MediaProvenanceMetadata, value: string | undefined) => {
    if (value) {
      base[key as string] = value;
    }
  };

  const setNumber = (key: keyof MediaProvenanceMetadata, value: number | undefined) => {
    if (value !== undefined) {
      base[key as string] = value;
    }
  };

  setString('templateId', cleanString(media.templateId));
  setString('templateAssetId', cleanString(media.templateAssetId));
  setString('source', cleanString(media.source));
  setString('provider', cleanString(media.provider));
  setString('thumbnailUrl', cleanString(media.thumbnailUrl));
  setNumber('width', cleanNumber(media.width));
  setNumber('height', cleanNumber(media.height));
  setString('aspectRatio', cleanString(media.aspectRatio));
  setString('prompt', cleanString(media.prompt));
  setNumber('durationSeconds', cleanNumber(media.durationSeconds));

  return base;
};
