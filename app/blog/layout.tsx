import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Blog page for Adverteese.',
};

export default function SegmentLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      <main>{children}</main>
      <Footer />
    </div>
  );
}

