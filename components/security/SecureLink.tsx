import React from 'react';
import { InputValidator } from './InputValidator';
import { cn } from '@/lib/utils';

interface SecureLinkProps {
  href: string;
  children: React.ReactNode;
  className?: string;
  external?: boolean;
}

export const SecureLink: React.FC<SecureLinkProps> = ({
  href,
  children,
  className,
  external = false,
}) => {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();

    if (external || href.startsWith('http')) {
      InputValidator.safeRedirect(href);
    } else {
      // Internal navigation
      InputValidator.safeInternalRedirect(href);
    }
  };

  return (
    <a
      href={href}
      onClick={handleClick}
      className={cn(
        'text-primary hover:text-primary/80 transition-colors cursor-pointer',
        className,
      )}
      rel={external ? 'noopener noreferrer' : undefined}
    >
      {children}
    </a>
  );
};
