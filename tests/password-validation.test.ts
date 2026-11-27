import { describe, it, expect } from 'vitest';
import { InputValidator, commonSchemas } from '@/components/security/InputValidator';

describe('Password validation for signup and profile update', () => {
  const schema = { password: commonSchemas.password };

  it('rejects passwords shorter than 8 characters', () => {
    const result = InputValidator.validateAndSanitize({ password: 'Short1' }, schema);
    expect(result.isValid).toBe(false);
    expect(result.errors.password).toBe('Password must be at least 8 characters long');
  });

  it('rejects passwords lacking complexity', () => {
    const result = InputValidator.validateAndSanitize({ password: 'password' }, schema);
    expect(result.isValid).toBe(false);
    expect(result.errors.password).toBe(
      'Password must contain at least one lowercase letter, one uppercase letter, and one number',
    );
  });
});
