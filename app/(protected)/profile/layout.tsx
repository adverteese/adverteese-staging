import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Profile',
  description: 'Profile page for Adverteese.',
};

export default function SegmentLayout({ children }: { children: ReactNode }) {
  return children;
}

