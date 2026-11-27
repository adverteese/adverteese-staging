const truthy = new Set(["1", "true", "yes", "on"]);

const readFlag = (name: string): boolean => {
  const raw = (Deno.env.get(name) ?? "").trim().toLowerCase();
  return truthy.has(raw);
};

export const isConnectedAccountBillingEnabled = (): boolean => {
  return readFlag("ADS_USE_CONNECTED_ACCOUNT_BILLING");
};

export const isEnterprisePlatformManagedPublishingEnabled = (): boolean => {
  return readFlag("ADS_USE_PLATFORM_MANAGED_PUBLISHING_FOR_ENTERPRISE");
};
