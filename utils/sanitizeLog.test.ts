import { describe, expect, it } from 'vitest';
import { sanitizeLog } from './sanitizeLog';

describe('sanitizeLog', () => {
  it('redacts default sensitive fields', () => {
    const options = {
      body: { email: 'user@example.com', password: 'secret', twoFactorCode: '123456' },
    };
    const sanitized = sanitizeLog(options);
    expect(sanitized?.body?.password).toBe('[REDACTED]');
    expect(sanitized?.body?.twoFactorCode).toBe('[REDACTED]');
    expect(sanitized?.body?.email).toBe('user@example.com');
  });

  it('does not mutate original object', () => {
    const options = { body: { password: 'secret' } };
    const sanitized = sanitizeLog(options);
    expect(options.body?.password).toBe('secret');
    expect(sanitized?.body?.password).toBe('[REDACTED]');
  });

  it('allows custom fields', () => {
    const options = { body: { token: 'abc', secret: 'xyz' } };
    const sanitized = sanitizeLog(options, ['secret']);
    expect(sanitized?.body?.secret).toBe('[REDACTED]');
    expect(sanitized?.body?.token).toBe('abc');
  });

  it('returns undefined when options are undefined', () => {
    expect(sanitizeLog(undefined)).toBeUndefined();
  });
});
