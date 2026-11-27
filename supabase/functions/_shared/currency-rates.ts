// Turns an exchange-rate response into a simple { CODE: rate } map (rates per
// 1 US dollar). Accepts the two shapes rate services commonly use, so a small
// change in the service does not break the pricing page.

export function parseRatesPayload(payload: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const put = (code: unknown, rate: unknown) => {
    const c = typeof code === "string" ? code.trim().toUpperCase() : "";
    const r = Number(rate);
    if (/^[A-Z]{3}$/.test(c) && Number.isFinite(r) && r > 0) out[c] = r;
  };
  if (Array.isArray(payload)) {
    for (const item of payload) {
      if (item && typeof item === "object") {
        const row = item as Record<string, unknown>;
        put(row.quote ?? row.currency ?? row.code, row.rate ?? row.value);
      }
    }
  } else if (payload && typeof payload === "object") {
    const rates = (payload as Record<string, unknown>).rates;
    if (rates && typeof rates === "object" && !Array.isArray(rates)) {
      for (const [code, rate] of Object.entries(rates as Record<string, unknown>)) put(code, rate);
    } else if (Array.isArray(rates)) {
      return parseRatesPayload(rates);
    }
  }
  return out;
}
