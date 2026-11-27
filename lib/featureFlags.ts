const truthy = new Set(["1", "true", "yes", "on"]);

const readFlagValue = (
  preferredValue?: string | null,
  fallbackValue?: string | null,
): boolean => {
  const raw = (
    preferredValue ??
    fallbackValue ??
    ""
  )
    .trim()
    .toLowerCase();
  return truthy.has(raw);
};

export const isConnectedAccountBillingEnabled = (): boolean => {
  return readFlagValue(
    process.env.NEXT_PUBLIC_ADS_USE_CONNECTED_ACCOUNT_BILLING,
    process.env.ADS_USE_CONNECTED_ACCOUNT_BILLING,
  );
};

export const isEnterprisePlatformManagedPublishingEnabled = (): boolean => {
  return readFlagValue(
    process.env.NEXT_PUBLIC_ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE,
    process.env.ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE,
  );
};
