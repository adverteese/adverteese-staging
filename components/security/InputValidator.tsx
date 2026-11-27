import { toast } from 'sonner';
import logger from '@/lib/logger';

export interface ValidationRule {
  pattern?: RegExp;
  minLength?: number;
  maxLength?: number;
  required?: boolean;
  custom?: (value: string) => boolean;
  message: string;
}

export interface ValidationSchema {
  [fieldName: string]: ValidationRule[];
}

export class InputValidator {
  private static sanitizeInput(input: string): string {
    // Remove potentially dangerous characters and scripts
    return input
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+\s*=/gi, '')
      .replace(/[<>]/g, '')
      .trim();
  }

  private static validateField(
    value: string,
    rules: ValidationRule[],
  ): { isValid: boolean; message?: string } {
    for (const rule of rules) {
      if (rule.required && (!value || value.trim().length === 0)) {
        return { isValid: false, message: rule.message };
      }

      if (value && rule.minLength && value.length < rule.minLength) {
        return { isValid: false, message: rule.message };
      }

      if (value && rule.maxLength && value.length > rule.maxLength) {
        return { isValid: false, message: rule.message };
      }

      if (value && rule.pattern && !rule.pattern.test(value)) {
        return { isValid: false, message: rule.message };
      }

      if (value && rule.custom && !rule.custom(value)) {
        return { isValid: false, message: rule.message };
      }
    }

    return { isValid: true };
  }

  static validateAndSanitize(
    data: Record<string, string>,
    schema: ValidationSchema,
    fieldTypes: Record<string, string> = {},
  ): {
    isValid: boolean;
    sanitizedData: Record<string, string>;
    errors: Record<string, string>;
  } {
    const sanitizedData: Record<string, string> = {};
    const errors: Record<string, string> = {};
    let isValid = true;

    for (const [fieldName, value] of Object.entries(data)) {
      const isPasswordField = fieldTypes[fieldName] === 'password';
      const sanitizedValue = isPasswordField ? value : this.sanitizeInput(value);
      sanitizedData[fieldName] = sanitizedValue;

      if (schema[fieldName]) {
        const validation = this.validateField(sanitizedValue, schema[fieldName]);
        if (!validation.isValid) {
          errors[fieldName] = validation.message || 'Invalid input';
          isValid = false;
        }
      }
    }

    return { isValid, sanitizedData, errors };
  }

  static validateUrl(url: string): boolean {
    try {
      const parsedUrl = new URL(url);
      const allowedProtocols = ['http:', 'https:', 'mailto:'];
      const allowedDomains = [
        'localhost',
        '.lovable.app',
        '.vercel.app',
        'adverteese.com',
        '.adverteese.com',
        'github.com',
        'twitter.com',
        'facebook.com',
        'linkedin.com',
        'instagram.com',
        'youtube.com',
      ];

      // Check protocol
      if (!allowedProtocols.includes(parsedUrl.protocol)) {
        return false;
      }

      // For mailto, allow it
      if (parsedUrl.protocol === 'mailto:') {
        return true;
      }

      // Check domain whitelist with exact and suffix matching
      const isAllowedDomain = allowedDomains.some((domain) =>
        domain.startsWith('.')
          ? parsedUrl.hostname.endsWith(domain)
          : parsedUrl.hostname === domain,
      );

      return isAllowedDomain;
    } catch {
      return false;
    }
  }

  static safeRedirect(url: string): void {
    if (this.validateUrl(url)) {
      const { origin, pathname } = new URL(url);
      logger.info('Safe redirect', `${origin}${pathname}`);
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      logger.warn('Blocked unsafe redirect attempt');
      toast.error('Invalid or unsafe URL detected');
    }
  }

  static safeInternalRedirect(url: string): void {
    // For internal redirects, ensure they're relative or to our domain
    if (url.startsWith('/') || url.startsWith(window.location.origin)) {
      window.location.href = url;
    } else {
      logger.warn('Blocked unsafe internal redirect');
      toast.error('Invalid internal redirect');
    }
  }
}

// Common validation schemas
export const commonSchemas = {
  email: [
    {
      required: true,
      pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      message: 'Please enter a valid email address',
    },
  ],
  password: [
    {
      required: true,
      minLength: 8,
      message: 'Password must be at least 8 characters long',
    },
    {
      pattern: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      message:
        'Password must contain at least one lowercase letter, one uppercase letter, and one number',
    },
  ],
  name: [
    {
      required: true,
      minLength: 2,
      maxLength: 50,
      pattern: /^[a-zA-Z\s'-]+$/,
      message:
        'Name must be 2-50 characters and contain only letters, spaces, hyphens, and apostrophes',
    },
  ],
  title: [
    {
      required: true,
      minLength: 3,
      maxLength: 100,
      message: 'Title must be between 3 and 100 characters',
    },
  ],
  description: [
    {
      maxLength: 1000,
      message: 'Description cannot exceed 1000 characters',
    },
  ],
  url: [
    {
      pattern: /^https?:\/\/.+/,
      custom: (value: string) => InputValidator.validateUrl(value),
      message: 'Please enter a valid URL starting with http:// or https://',
    },
  ],
};
