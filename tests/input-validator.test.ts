import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/logger', () => ({
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { InputValidator, commonSchemas } from '@/components/security/InputValidator';
import { toast } from 'sonner';
import logger from '@/lib/logger';

describe('InputValidator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sanitizes input and validates fields', () => {
    const data = {
      email: ' test@example.com ',
      script: '<script>alert(1)</script>',
    };
    const schema = { email: commonSchemas.email };

    const result = InputValidator.validateAndSanitize(data, schema);

    expect(result.isValid).toBe(true);
    expect(result.sanitizedData.email).toBe('test@example.com');
    expect(result.sanitizedData.script).toBe('');
    expect(result.errors).toEqual({});
  });

  it('skips sanitization for password fields', () => {
    const data = { password: 'P<as>sw0rd1' };
    const schema = { password: commonSchemas.password };

    const result = InputValidator.validateAndSanitize(data, schema, {
      password: 'password',
    });

    expect(result.isValid).toBe(true);
    expect(result.sanitizedData.password).toBe('P<as>sw0rd1');
  });

  it('returns errors for invalid inputs', () => {
    const data = { email: 'bad-email' };
    const schema = { email: commonSchemas.email };

    const result = InputValidator.validateAndSanitize(data, schema);

    expect(result.isValid).toBe(false);
    expect(result.errors.email).toBe('Please enter a valid email address');
  });

  it('opens valid URLs and blocks unsafe ones', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    InputValidator.safeRedirect('https://github.com');
    expect(openSpy).toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith('Safe redirect', 'https://github.com/');

    openSpy.mockClear();

    InputValidator.safeRedirect('javascript:alert(1)');
    expect(openSpy).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Invalid or unsafe URL detected');
    expect(logger.warn).toHaveBeenCalledWith('Blocked unsafe redirect attempt');

    openSpy.mockRestore();
  });

  it('handles unsafe internal redirects', () => {
    InputValidator.safeInternalRedirect('https://malicious.com');
    expect(toast.error).toHaveBeenCalledWith('Invalid internal redirect');
    expect(logger.warn).toHaveBeenCalledWith('Blocked unsafe internal redirect');
  });
});
