import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Confirm Email',
  description: 'Confirm Email page for Adverteese.',
};

export default function SegmentLayout({ children }: { children: ReactNode }) {
  return children;
}

