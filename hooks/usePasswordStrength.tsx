import { useState, useCallback } from 'react';

export interface PasswordStrength {
  score: number; // 0-4
  feedback: string[];
  isStrong: boolean;
}

export const usePasswordStrength = () => {
  const [strength, setStrength] = useState<PasswordStrength>({
    score: 0,
    feedback: [],
    isStrong: false,
  });

  const checkStrength = useCallback((password: string): PasswordStrength => {
    const checks = {
      length: password.length >= 12,
      uppercase: /[A-Z]/.test(password),
      lowercase: /[a-z]/.test(password),
      numbers: /\d/.test(password),
      symbols: /[!@#$%^&*(),.?":{}|<>]/.test(password),
      noCommon: !isCommonPassword(password),
      noSequential: !hasSequentialChars(password),
    };

    const passedChecks = Object.values(checks).filter(Boolean).length;
    const score = Math.min(Math.floor(passedChecks / 2), 4);

    const feedback: string[] = [];
    if (!checks.length) feedback.push('Use at least 12 characters');
    if (!checks.uppercase) feedback.push('Add uppercase letters');
    if (!checks.lowercase) feedback.push('Add lowercase letters');
    if (!checks.numbers) feedback.push('Add numbers');
    if (!checks.symbols) feedback.push('Add special characters');
    if (!checks.noCommon) feedback.push('Avoid common passwords');
    if (!checks.noSequential) feedback.push('Avoid sequential characters');

    const result = {
      score,
      feedback,
      isStrong: score >= 3 && checks.length && checks.noCommon,
    };

    setStrength(result);
    return result;
  }, []);

  return { strength, checkStrength };
};

function isCommonPassword(password: string): boolean {
  const common = [
    'password',
    '123456',
    'qwerty',
    'abc123',
    'password123',
    'admin',
    'letmein',
    'welcome',
    'monkey',
    '1234567890',
  ];
  return common.some((common) => password.toLowerCase().includes(common.toLowerCase()));
}

function hasSequentialChars(password: string): boolean {
  const sequential = ['123', '234', '345', '456', '567', '678', '789', '890', 'abc', 'bcd', 'cde'];
  return sequential.some((seq) => password.toLowerCase().includes(seq));
}
