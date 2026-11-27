import React from 'react';
import { sanitizeHtml, sanitizeText } from '@/utils/htmlSanitizer';

interface SecureContentProps {
  content: string;
  className?: string;
  allowHtml?: boolean;
}

/**
 * Secure content component that safely renders user-generated content
 * Prevents XSS attacks while preserving safe formatting
 */
export const SecureContent: React.FC<SecureContentProps> = ({
  content,
  className = '',
  allowHtml = true,
}) => {
  if (!content) return null;

  if (allowHtml) {
    return (
      <div className={className} dangerouslySetInnerHTML={{ __html: sanitizeHtml(content) }} />
    );
  }

  return <div className={className}>{sanitizeText(content)}</div>;
};
