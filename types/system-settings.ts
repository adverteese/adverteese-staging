/**
 * How it works: Defines the strongly typed contract for system-wide settings consumed
 * throughout the admin dashboard.
 * How to run: Import this interface when loading or persisting global settings via Supabase or UI forms.
 * Assumptions: All properties are persisted as JSON and optional fields will be merged with defaults at runtime.
 * Limits: Update this schema when adding new configuration knobs so downstream sanitisation stays in sync.
 */
export interface SystemSettings {
  siteName: string;
  siteDescription: string;
  supportEmail: string;
  siteUrl: string;
  defaultCurrency: string;
  timezone: string;
  logoUrl: string;
  maintenanceMode: boolean;
  userRegistration: boolean;
  emailVerification: boolean;
  autoApproveAds: boolean;
  maxAdDuration: number;
  maxFileSize: number;
  allowedFileTypes: string[];
  stripeEnabled: boolean;
  emailNotifications: boolean;
  smsNotifications: boolean;
  twoFactorAuth: boolean;
  recaptchaEnabled: boolean;
  liveChatEnabled: boolean;
  featuredAdDailyFee: number;
}

export interface SystemSettingsRow {
  id: number;
  settings: SystemSettings;
}
