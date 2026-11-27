import type { NextConfig } from 'next';
import path from 'node:path';

const isDev = process.env.NODE_ENV !== 'production';
const scriptSrc = isDev
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://hcaptcha.com https://*.hcaptcha.com https://cdn.jsdelivr.net http://192.168.194.75:8080 http://192.168.246.75:8080 http://192.168.182.75:8080"
  : "script-src 'self' 'unsafe-inline' https://hcaptcha.com https://*.hcaptcha.com https://cdn.jsdelivr.net http://192.168.194.75:8080 http://192.168.246.75:8080 http://192.168.182.75:8080";

const csp = [
  "default-src 'self'",
  scriptSrc,
  "connect-src 'self' ws: wss: https://hcaptcha.com https://*.hcaptcha.com https://xwemyroexajqexwjzbby.supabase.co https://*.supabase.co https://*.functions.supabase.co https://*.supabase.in https://*.supabase.net http://localhost:4001 http://192.168.180.75:8080 http://127.0.0.1:4001 https://127.0.0.1:4001 http://192.168.182.75:8080",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://*.supabase.co https://cdn.jsdelivr.net https://graph.facebook.com https://*.fbcdn.net https://*.fbsbx.com https://platform-lookaside.fbsbx.com https://*.tiktokcdn.com https://*.byteimg.com https://*.ibyteimg.com https://*.ibytedtos.com https://*.byteoversea.com http://192.168.180.75:8080 http://192.168.194.75:8080 http://192.168.246.75:8080 http://192.168.182.75:8080",
  "font-src 'self' https://fonts.gstatic.com",
  "frame-src 'self' https://hcaptcha.com https://*.hcaptcha.com https://www.google.com https://maps.google.com",
  "media-src 'self' https://*.supabase.co blob: data:",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: csp,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
