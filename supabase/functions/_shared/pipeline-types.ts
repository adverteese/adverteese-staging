// Small shared types and helpers for the campaign pipeline stages
// (website intelligence, planner, strategist, evaluator/reviser).
//
// The stage modules never talk to Vertex AI directly. They receive a
// `generateJson` callback from the caller (openai-campaign-agent), which keeps
// them free of credentials, easy to test with a stub, and means the only
// outside AI service they can ever reach is the one the agent already uses.

export interface JsonGenerationRequest {
  systemPrompt: string;
  userText: string;
  // Vertex "responseSchema" object (same lowercase-type style as
  // AD_COPY_RESPONSE_SCHEMA in openai-campaign-agent).
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
  temperature?: number;
}

/** Returns the parsed JSON object the model produced, or null if it failed. */
export type GenerateJson = (
  req: JsonGenerationRequest,
) => Promise<Record<string, unknown> | null>;

/** Cut text to a maximum length without throwing on non-strings. */
export function clampText(value: unknown, maxChars: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed.length > maxChars
    ? trimmed.slice(0, maxChars).trimEnd()
    : trimmed;
}

/**
 * Turn an unknown model value into a clean list of short strings.
 * Accepts an array, or a semicolon-separated string (the website extractor is
 * told to separate findings with semicolons).
 */
export function sanitizeStringList(
  value: unknown,
  maxItems: number,
  maxChars: number,
): string[] {
  let items: unknown[] = [];
  if (Array.isArray(value)) {
    items = value;
  } else if (typeof value === "string") {
    items = value.split(";");
  }
  const out: string[] = [];
  for (const entry of items) {
    const text = clampText(entry, maxChars);
    if (text) out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Pull a number inside [min, max] out of an unknown value, else null. */
export function readScore(
  value: unknown,
  min = 1,
  max = 5,
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}
