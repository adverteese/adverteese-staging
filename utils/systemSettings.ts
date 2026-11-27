/**
 * How it works: Provides shared helpers for loading and sanitising system settings pulled
 * from Supabase as well as converting UI input into safe configuration values.
 * How to run: Import the constants/functions here when initialising state or validating settings before persistence.
 * Assumptions: Incoming payloads may omit fields or contain strings instead of numbers, so we defensively coerce them.
 * Limits: Only supports the current SystemSettings schema; extend helpers when new fields are introduced.
 */
import type { SystemSettings } from '@/types/system-settings';

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  siteName: 'Adverteese',
  siteDescription: 'Professional advertising platform for businesses',
  supportEmail: 'support@adverteese.com',
  siteUrl: 'https://adverteese.com',
  defaultCurrency: 'USD',
  timezone: 'UTC',
  logoUrl: '',
  maintenanceMode: false,
  userRegistration: true,
  emailVerification: true,
  autoApproveAds: false,
  maxAdDuration: 90,
  maxFileSize: 2,
  allowedFileTypes: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
  stripeEnabled: true,
  emailNotifications: true,
  smsNotifications: false,
  twoFactorAuth: false,
  recaptchaEnabled: false,
  liveChatEnabled: false,
  featuredAdDailyFee: 25,
};

const stringOrDefault = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : fallback;
};

const booleanOrDefault = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const numberOrDefault = (value: unknown, fallback: number): number => {
  const normalised =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim().length
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(normalised) ? normalised : fallback;
};

const normaliseAllowedFileTypes = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return [...DEFAULT_SYSTEM_SETTINGS.allowedFileTypes];
  }

  const cleaned = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toLowerCase().replace(/^\./, ''))
    .filter((item) => item.length > 0 && /^[a-z0-9]+$/.test(item));

  return cleaned.length
    ? Array.from(new Set(cleaned))
    : [...DEFAULT_SYSTEM_SETTINGS.allowedFileTypes];
};

export const sanitizeSystemSettings = (
  raw: Partial<SystemSettings> | null | undefined,
): SystemSettings => {
  const source = raw ?? {};
  return {
    siteName: stringOrDefault(source.siteName, DEFAULT_SYSTEM_SETTINGS.siteName),
    siteDescription: stringOrDefault(
      source.siteDescription,
      DEFAULT_SYSTEM_SETTINGS.siteDescription,
    ),
    supportEmail: stringOrDefault(source.supportEmail, DEFAULT_SYSTEM_SETTINGS.supportEmail),
    siteUrl: stringOrDefault(source.siteUrl, DEFAULT_SYSTEM_SETTINGS.siteUrl),
    defaultCurrency: stringOrDefault(
      source.defaultCurrency,
      DEFAULT_SYSTEM_SETTINGS.defaultCurrency,
    ),
    timezone: stringOrDefault(source.timezone, DEFAULT_SYSTEM_SETTINGS.timezone),
    logoUrl: stringOrDefault(source.logoUrl, DEFAULT_SYSTEM_SETTINGS.logoUrl),
    maintenanceMode: booleanOrDefault(
      source.maintenanceMode,
      DEFAULT_SYSTEM_SETTINGS.maintenanceMode,
    ),
    userRegistration: booleanOrDefault(
      source.userRegistration,
      DEFAULT_SYSTEM_SETTINGS.userRegistration,
    ),
    emailVerification: booleanOrDefault(
      source.emailVerification,
      DEFAULT_SYSTEM_SETTINGS.emailVerification,
    ),
    autoApproveAds: booleanOrDefault(source.autoApproveAds, DEFAULT_SYSTEM_SETTINGS.autoApproveAds),
    maxAdDuration: Math.max(
      0,
      numberOrDefault(source.maxAdDuration, DEFAULT_SYSTEM_SETTINGS.maxAdDuration),
    ),
    maxFileSize: Math.max(
      0,
      numberOrDefault(source.maxFileSize, DEFAULT_SYSTEM_SETTINGS.maxFileSize),
    ),
    allowedFileTypes: normaliseAllowedFileTypes(source.allowedFileTypes),
    stripeEnabled: booleanOrDefault(source.stripeEnabled, DEFAULT_SYSTEM_SETTINGS.stripeEnabled),
    emailNotifications: booleanOrDefault(
      source.emailNotifications,
      DEFAULT_SYSTEM_SETTINGS.emailNotifications,
    ),
    smsNotifications: booleanOrDefault(
      source.smsNotifications,
      DEFAULT_SYSTEM_SETTINGS.smsNotifications,
    ),
    twoFactorAuth: booleanOrDefault(source.twoFactorAuth, DEFAULT_SYSTEM_SETTINGS.twoFactorAuth),
    recaptchaEnabled: booleanOrDefault(
      source.recaptchaEnabled,
      DEFAULT_SYSTEM_SETTINGS.recaptchaEnabled,
    ),
    liveChatEnabled: booleanOrDefault(
      source.liveChatEnabled,
      DEFAULT_SYSTEM_SETTINGS.liveChatEnabled,
    ),
    featuredAdDailyFee: Math.max(
      0,
      numberOrDefault(source.featuredAdDailyFee, DEFAULT_SYSTEM_SETTINGS.featuredAdDailyFee),
    ),
  };
};

export const coercePositiveNumberInput = (input: string, fallback: number): number => {
  if (!input.trim().length) {
    return 0;
  }
  const parsed = Number(input);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return parsed < 0 ? 0 : parsed;
};
