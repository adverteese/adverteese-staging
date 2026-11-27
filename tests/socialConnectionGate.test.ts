import { describe, expect, it } from 'vitest';
import {
  createConnectionMap,
  getMissingConnectedPlatforms,
  hasAnyConnectedPlatform,
  type PlatformConnectionRecord,
} from '../utils/socialConnectionGate';

describe('socialConnectionGate', () => {
  it('creates a connection map and marks hasAnyConnected correctly', () => {
    const records: PlatformConnectionRecord[] = [
      { platform: 'google_ads', status: 'connected' },
      { platform: 'facebook_ads', status: 'revoked' },
    ];

    const map = createConnectionMap(records);
    expect(map.google_ads).toBe('connected');
    expect(map.facebook_ads).toBe('revoked');
    expect(hasAnyConnectedPlatform(map)).toBe(true);
  });

  it('returns missing platforms when any requested platform is not connected', () => {
    const records: PlatformConnectionRecord[] = [
      { platform: 'google_ads', status: 'connected' },
      { platform: 'facebook_ads', status: 'error' },
      { platform: 'instagram_ads', status: 'connected' },
    ];

    const map = createConnectionMap(records);
    const missing = getMissingConnectedPlatforms(['google_ads', 'facebook_ads', 'youtube_ads'], map);

    expect(missing).toEqual(['facebook_ads', 'youtube_ads']);
  });
});
