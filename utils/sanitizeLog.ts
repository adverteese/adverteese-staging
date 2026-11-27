export interface SanitizableOptions {
  body?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Clone an options object and replace sensitive fields with placeholders.
 * @param options The options object that may contain sensitive data.
 * @param fields A list of field names to redact within the body property.
 * @returns A cloned options object with sensitive fields replaced by "[REDACTED]".
 */
export function sanitizeLog<T extends SanitizableOptions>(
  options?: T,
  fields: string[] = ['password', 'twoFactorCode', 'token', 'captchaToken'],
): T | undefined {
  if (!options) return options;
  const cloned: T = {
    ...options,
    body: options.body ? { ...options.body } : undefined,
  } as T;

  if (cloned.body) {
    for (const field of fields) {
      if (field in cloned.body) {
        (cloned.body as Record<string, unknown>)[field] = '[REDACTED]';
      }
    }
  }

  return cloned;
}
