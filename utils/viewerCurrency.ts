// Works out which currency to show a visitor, and formats prices.
// UK visitors are shown (and charged) pounds. Everyone else sees dollars,
// plus a clearly labelled estimate in their own currency.

const COUNTRY_CURRENCY: Record<string, string> = {
  GB: 'GBP', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', IE: 'EUR', DE: 'EUR', FR: 'EUR',
  ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR', PT: 'EUR', AT: 'EUR', FI: 'EUR', GR: 'EUR',
  LU: 'EUR', SK: 'EUR', SI: 'EUR', EE: 'EUR', LV: 'EUR', LT: 'EUR', MT: 'EUR', CY: 'EUR',
  HR: 'EUR', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF',
  RO: 'RON', BG: 'BGN', TR: 'TRY', IN: 'INR', PK: 'PKR', BD: 'BDT', LK: 'LKR', SG: 'SGD',
  MY: 'MYR', TH: 'THB', ID: 'IDR', PH: 'PHP', VN: 'VND', HK: 'HKD', JP: 'JPY', KR: 'KRW',
  CN: 'CNY', TW: 'TWD', AE: 'AED', SA: 'SAR', IL: 'ILS', EG: 'EGP', ZA: 'ZAR', NG: 'NGN',
  KE: 'KES', GH: 'GHS', MX: 'MXN', BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN',
};

/** Two-letter country from a locale like "en-GB", or from the time zone as a fallback. */
export function detectViewerCountry(
  locale?: string | null,
  timeZone?: string | null,
): string | null {
  const match = String(locale ?? '').match(/[-_]([A-Za-z]{2})\b/);
  if (match) return match[1].toUpperCase();
  const tz = String(timeZone ?? '');
  if (tz === 'Europe/London') return 'GB';
  return null;
}

export function currencyForCountry(country: string | null | undefined): string | null {
  return COUNTRY_CURRENCY[String(country ?? '').toUpperCase()] ?? null;
}

export function isUkViewer(country: string | null | undefined): boolean {
  return String(country ?? '').toUpperCase() === 'GB';
}

export function formatMoney(amount: number, currency: string, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

/** A rough local-currency figure from dollars. Null when no rate is known. */
export function estimateLocal(
  amountUsd: number,
  currency: string | null,
  rates: Record<string, number> | null | undefined,
): number | null {
  if (!currency || currency === 'USD' || !rates) return null;
  const rate = Number(rates[currency]);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return Math.round(amountUsd * rate * 100) / 100;
}
