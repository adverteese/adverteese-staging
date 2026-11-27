import type { Metadata } from 'next';
import HomePageClient from './HomePageClient';

export const metadata: Metadata = {
  title: 'Adverteese - Campaign Intelligence Platform',
  description: 'Adverteese is an AI advertising platform for small businesses. We also offer digital marketing services.',
};

export default function Page() {
  return <HomePageClient />;
}
