import type { AdsPublishingBillingMode } from "@/lib/publishingBillingMode";

export type SocialConnectionsAccess = {
  showInSettings: boolean;
  allowRouteAccess: boolean;
};

export const resolveSocialConnectionsAccess = (
  billingMode: AdsPublishingBillingMode,
): SocialConnectionsAccess => {
  const isPlatformWallet = billingMode === "platform_wallet";
  return {
    showInSettings: !isPlatformWallet,
    allowRouteAccess: !isPlatformWallet,
  };
};
