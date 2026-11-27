type MetadataRecord = Record<string, unknown> | null;

const getNestedValue = (source: Record<string, unknown>, path: string[]): unknown => {
  return path.reduce<unknown>((value, segment) => {
    if (value && typeof value === 'object' && segment in (value as Record<string, unknown>)) {
      return (value as Record<string, unknown>)[segment];
    }
    return undefined;
  }, source);
};

const collectValuesFromPaths = (source: Record<string, unknown>, paths: string[][]): unknown[] => {
  const values: unknown[] = [];
  for (const path of paths) {
    const value = getNestedValue(source, path);
    if (value !== undefined && value !== null) {
      values.push(value);
    }
  }
  return values;
};

const toDelimitedArray = (value: string): string[] =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

const toCountryArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (
          entry &&
          typeof entry === 'object' &&
          'country' in entry &&
          typeof (entry as { country?: string }).country === 'string'
        ) {
          return (entry as { country?: string }).country;
        }
        if (
          entry &&
          typeof entry === 'object' &&
          'code' in entry &&
          typeof (entry as { code?: string }).code === 'string'
        ) {
          return (entry as { code?: string }).code;
        }
        return null;
      })
      .filter((entry): entry is string => Boolean(entry));
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return toDelimitedArray(value);
  }
  return [];
};

const toRegionArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (
          entry &&
          typeof entry === 'object' &&
          'region' in entry &&
          typeof (entry as { region?: string }).region === 'string'
        ) {
          return (entry as { region?: string }).region;
        }
        if (
          entry &&
          typeof entry === 'object' &&
          'name' in entry &&
          typeof (entry as { name?: string }).name === 'string'
        ) {
          return (entry as { name?: string }).name;
        }
        return null;
      })
      .filter((entry): entry is string => Boolean(entry));
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return toDelimitedArray(value);
  }
  return [];
};

const dedupe = (values: string[]): string[] => Array.from(new Set(values));
const normalizeLocationLabel = (entry: Record<string, unknown>): string | null => {
  const city = typeof entry.name === 'string' ? entry.name : typeof entry.city === 'string' ? entry.city : null;
  const region =
    typeof entry.region === 'string'
      ? entry.region
      : typeof (entry as { region_name?: string }).region_name === 'string'
        ? (entry as { region_name?: string }).region_name
        : null;
  const country =
    typeof entry.country === 'string'
      ? entry.country
      : typeof entry.country_code === 'string'
        ? entry.country_code
        : null;
  const components = [city, region, country].filter((part): part is string => Boolean(part));
  if (components.length > 0) {
    return components.join(', ');
  }
  return null;
};

const toLocationArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object') {
          return normalizeLocationLabel(entry as Record<string, unknown>);
        }
        return null;
      })
      .filter((entry): entry is string => Boolean(entry));
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return toDelimitedArray(value);
  }
  return [];
};

export const extractCountriesFromMetadata = (metadata: MetadataRecord): string[] => {
  if (!metadata || typeof metadata !== 'object') return [];

  const candidatePaths: string[][] = [
    ['targeting', 'geo_locations', 'countries'],
    ['targeting', 'applied', 'geo_locations', 'countries'],
    ['targeting', 'requested', 'geo_locations', 'countries'],
    ['targeting', 'countries'],
    ['targeting', 'applied', 'countries'],
    ['targeting', 'requested', 'countries'],
    ['geo_locations', 'countries'],
    ['geo', 'countries'],
    ['targetCountries'],
    ['countries'],
  ];

  for (const path of candidatePaths) {
    const value = getNestedValue(metadata as Record<string, unknown>, path);
    const normalized = toCountryArray(value);
    if (normalized.length > 0) return dedupe(normalized);
  }

  const locationSources = collectValuesFromPaths(metadata as Record<string, unknown>, [
    ['targeting', 'locations'],
    ['targeting', 'applied', 'locations'],
    ['targeting', 'requested', 'locations'],
  ]);
  for (const source of locationSources) {
    const derived = toCountryArray(source);
    if (derived.length > 0) return dedupe(derived);
  }

  if ('country' in (metadata as Record<string, unknown>)) {
    const countryValue = (metadata as { country?: string }).country;
    if (typeof countryValue === 'string' && countryValue.trim().length > 0) {
      return [countryValue];
    }
  }

  return [];
};

export const extractRegionsFromMetadata = (metadata: MetadataRecord): string[] => {
  if (!metadata || typeof metadata !== 'object') return [];

  const candidatePaths: string[][] = [
    ['targeting', 'geo_locations', 'regions'],
    ['targeting', 'applied', 'geo_locations', 'regions'],
    ['targeting', 'requested', 'geo_locations', 'regions'],
    ['targeting', 'regions'],
    ['targeting', 'applied', 'regions'],
    ['targeting', 'requested', 'regions'],
    ['geo_locations', 'regions'],
    ['geo', 'regions'],
    ['targetRegions'],
    ['regions'],
  ];

  for (const path of candidatePaths) {
    const value = getNestedValue(metadata as Record<string, unknown>, path);
    const normalized = toRegionArray(value);
    if (normalized.length > 0) return dedupe(normalized);
  }

  const citySources = collectValuesFromPaths(metadata as Record<string, unknown>, [
    ['targeting', 'geo_locations', 'cities'],
    ['targeting', 'applied', 'geo_locations', 'cities'],
    ['targeting', 'requested', 'geo_locations', 'cities'],
  ]);
  for (const cityTargets of citySources) {
    if (!Array.isArray(cityTargets)) continue;
    const derived = cityTargets
      .map((entry) => {
        if (
          entry &&
          typeof entry === 'object' &&
          'region' in entry &&
          typeof (entry as { region?: string }).region === 'string'
        ) {
          return (entry as { region?: string }).region;
        }
        if (
          entry &&
          typeof entry === 'object' &&
          'region_name' in entry &&
          typeof (entry as { region_name?: string }).region_name === 'string'
        ) {
          return (entry as { region_name?: string }).region_name;
        }
        return null;
      })
      .filter((entry): entry is string => Boolean(entry));
    if (derived.length > 0) return dedupe(derived);
  }

  if ('region' in (metadata as Record<string, unknown>)) {
    const regionValue = (metadata as { region?: string }).region;
    if (typeof regionValue === 'string' && regionValue.trim().length > 0) {
      return [regionValue];
    }
  }

  return [];
};

export const extractLocationsFromMetadata = (metadata: MetadataRecord): string[] => {
  if (!metadata || typeof metadata !== 'object') return [];

  const candidatePaths: string[][] = [
    ['targeting', 'geo_locations', 'cities'],
    ['targeting', 'applied', 'geo_locations', 'cities'],
    ['targeting', 'requested', 'geo_locations', 'cities'],
    ['targeting', 'geo_locations', 'countries'],
    ['targeting', 'applied', 'geo_locations', 'countries'],
    ['targeting', 'requested', 'geo_locations', 'countries'],
    ['targeting', 'geo_locations', 'locations'],
    ['targeting', 'applied', 'geo_locations', 'locations'],
    ['targeting', 'requested', 'geo_locations', 'locations'],
    ['targeting', 'cities'],
    ['targeting', 'applied', 'cities'],
    ['targeting', 'requested', 'cities'],
    ['targeting', 'countries'],
    ['targeting', 'applied', 'countries'],
    ['targeting', 'requested', 'countries'],
    ['targeting', 'locations'],
    ['targeting', 'applied', 'locations'],
    ['targeting', 'requested', 'locations'],
    ['geo_locations', 'cities'],
    ['geo_locations', 'countries'],
    ['geo_locations', 'locations'],
    ['targetLocations'],
    ['locations'],
  ];

  for (const path of candidatePaths) {
    const value = getNestedValue(metadata as Record<string, unknown>, path);
    const normalized = toLocationArray(value);
    if (normalized.length > 0) return dedupe(normalized);
  }

  const geoSources = collectValuesFromPaths(metadata as Record<string, unknown>, [
    ['targeting', 'geo_locations'],
    ['targeting', 'applied', 'geo_locations'],
    ['targeting', 'requested', 'geo_locations'],
    ['geo_locations'],
  ]);
  for (const geoValue of geoSources) {
    if (!geoValue || typeof geoValue !== 'object') continue;
    const targetRecord = geoValue as Record<string, unknown>;
    const fallback = ['cities', 'regions', 'zips']
      .map((key) => {
        const segment = targetRecord[key];
        if (!segment) return [];
        return toLocationArray(segment);
      })
      .flat();
    const countrySegment = targetRecord.countries;
    if (countrySegment) {
      fallback.push(...toLocationArray(countrySegment));
    }
    if (fallback.length > 0) return dedupe(fallback);
  }

  if ('city' in (metadata as Record<string, unknown>)) {
    const cityValue = (metadata as { city?: string }).city;
    if (typeof cityValue === 'string' && cityValue.trim().length > 0) {
      return [cityValue];
    }
  }

  return [];
};
