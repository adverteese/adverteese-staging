import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Admin · Platform Analytics',
  description: 'Admin · Platform Analytics page for Adverteese.',
};

export default function SegmentLayout({ children }: { children: ReactNode }) {
  return children;
}

