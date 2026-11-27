import type { PlatformKey } from '@/components/ads/PlatformAdapters';

export type PlatformConnectionStatus = 'connected' | 'expired' | 'error' | 'revoked' | 'not_connected';

export interface PlatformConnectionRecord {
  platform: PlatformKey;
  status: PlatformConnectionStatus;
}

export const createConnectionMap = (connections: PlatformConnectionRecord[]) => {
  return connections.reduce<Record<PlatformKey, PlatformConnectionStatus>>((acc, current) => {
    acc[current.platform] = current.status;
    return acc;
  }, {} as Record<PlatformKey, PlatformConnectionStatus>);
};

export const getMissingConnectedPlatforms = (
  requestedPlatforms: PlatformKey[],
  connectionMap: Record<PlatformKey, PlatformConnectionStatus>,
): PlatformKey[] => {
  return requestedPlatforms.filter((platform) => connectionMap[platform] !== 'connected');
};

export const hasAnyConnectedPlatform = (
  connectionMap: Record<PlatformKey, PlatformConnectionStatus>,
): boolean => {
  return Object.values(connectionMap).some((status) => status === 'connected');
};
