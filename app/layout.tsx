import type { Metadata } from 'next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import '@/styles/globals.css';
import Providers from './providers';

export const metadata: Metadata = {
  title: {
    default: 'Adverteese - Campaign Intelligence Platform',
    template: '%s | Adverteese',
  },
  description:
    'Adverteese is an AI advertising platform for small businesses. We also offer digital marketing services.',
  authors: [{ name: 'ADVERTEESE.COM LTD' }],
  openGraph: {
    title: 'Adverteese - Campaign Intelligence Platform',
    description:
      'Adverteese is an AI advertising platform for small businesses. We also offer digital marketing services.',
    type: 'website',
    images: [
      {
        url: 'https://adverteese.com/SL3WyJXjve.jpg',
        width: 400,
        height: 300,
        alt: 'Adverteese',
      },
    ],
  },
  icons: {
    icon: '/38b5c07a-2e3f-4ddd-9440-206215846ee2.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
        <SpeedInsights />
      </body>
    </html>
  );
}
