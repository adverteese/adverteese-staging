import { describe, expect, it } from 'vitest';
import {
  buildLocationKeys,
  classifyLocationTarget,
  findConflictingLocation,
} from '@/utils/locationTargets';

describe('buildLocationKeys', () => {
  it('creates normalized tokens and initials', () => {
    const keys = buildLocationKeys('New   York City!!');
    expect(keys.has('new york city!!'.toLowerCase())).toBe(true);
    expect(keys.has('new york city')).toBe(true);
    expect(keys.has('newyorkcity')).toBe(true);
    expect(keys.has('nyc')).toBe(true);
  });

  it('returns empty set for blank values', () => {
    expect(buildLocationKeys('   ').size).toBe(0);
  });
});

describe('classifyLocationTarget', () => {
  it('classifies entries with a comma as city targets', () => {
    const classification = classifyLocationTarget('Paris, France');
    expect(classification).toMatchObject({ type: 'city' });
    expect(classification?.parentKeys.size).toBeGreaterThan(0);
  });

  it('classifies single tokens as countries', () => {
    const classification = classifyLocationTarget('France');
    expect(classification).toMatchObject({ type: 'country' });
  });
});

describe('findConflictingLocation', () => {
  it('detects conflicts between city and country of same parent', () => {
    const conflict = findConflictingLocation('New York City, United States', ['United States']);
    expect(conflict).toBe('United States');
  });

  it('detects city to city conflicts with shared parent', () => {
    const conflict = findConflictingLocation('Lyon, France', ['Paris, France']);
    expect(conflict).toBe('Paris, France');
  });

  it('returns null when no conflicts exist', () => {
    const conflict = findConflictingLocation('Sydney, Australia', ['Berlin, Germany']);
    expect(conflict).toBeNull();
  });
});
