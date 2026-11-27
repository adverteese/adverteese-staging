const pick = (...values: Array<string | undefined>): string => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }

  return '';
};

export const env = {
  SUPABASE_URL: pick(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.VITE_SUPABASE_URL),
  SUPABASE_ANON_KEY: pick(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    process.env.VITE_SUPABASE_ANON_KEY,
  ),
  SUPABASE_FUNCTIONS_URL: pick(
    process.env.NEXT_PUBLIC_SUPABASE_FUNCTIONS_URL,
    process.env.VITE_SUPABASE_FUNCTIONS_URL,
    process.env.SUPABASE_FUNCTIONS_URL,
  ),
  SUPABASE_ALLOWED_ORIGINS: pick(
    process.env.NEXT_PUBLIC_SUPABASE_ALLOWED_ORIGINS,
    process.env.VITE_SUPABASE_ALLOWED_ORIGINS,
    process.env.SUPABASE_ALLOWED_ORIGINS,
  ),
  HCAPTCHA_SITE_KEY: pick(
    process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY,
    process.env.VITE_HCAPTCHA_SITE_KEY,
    process.env.HCAPTCHA_SITE_KEY,
  ),
  TEMPLATE_MEDIA_BUCKET: pick(
    process.env.NEXT_PUBLIC_SUPABASE_TEMPLATE_MEDIA_BUCKET,
    process.env.VITE_SUPABASE_TEMPLATE_MEDIA_BUCKET,
    process.env.SUPABASE_TEMPLATE_MEDIA_BUCKET,
  ),
  TEMPLATE_SIGNED_URL_EXPIRY_SECONDS: pick(
    process.env.NEXT_PUBLIC_SUPABASE_TEMPLATE_SIGNED_URL_EXPIRY_SECONDS,
    process.env.VITE_SUPABASE_TEMPLATE_SIGNED_URL_EXPIRY_SECONDS,
    process.env.SUPABASE_TEMPLATE_SIGNED_URL_EXPIRY_SECONDS,
  ),
  FUNCTIONS_URL: pick(
    process.env.NEXT_PUBLIC_FUNCTIONS_URL,
    process.env.VITE_FUNCTIONS_URL,
    process.env.SUPABASE_FUNCTIONS_URL,
  ),
};
