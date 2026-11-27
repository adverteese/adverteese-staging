import { describe, expect, it } from 'vitest';
import { resolveSocialConnectionsAccess } from '@/utils/socialConnectionsAccess';

describe('socialConnectionsAccess', () => {
  it('hides social connections and blocks route access for platform wallet mode', () => {
    const access = resolveSocialConnectionsAccess('platform_wallet');
    expect(access).toEqual({
      showInSettings: false,
      allowRouteAccess: false,
    });
  });

  it('shows social connections and allows route access for connected account mode', () => {
    const access = resolveSocialConnectionsAccess('connected_account');
    expect(access).toEqual({
      showInSettings: true,
      allowRouteAccess: true,
    });
  });
});
