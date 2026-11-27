export const JOB_OPENINGS_FIELDS = [
  "title",
  "slug",
  "department",
  "description",
  "short_description",
  "location",
  "employment_type",
  "status",
];

export function normalizeJobUpdates(updates: Record<string, unknown>) {
  const normalized = { ...updates } as Record<string, unknown>;
  if ("type" in normalized) {
    normalized.employment_type = normalized.type;
    delete normalized.type;
  }
  return Object.fromEntries(
    Object.entries(normalized).filter(([key]) =>
      JOB_OPENINGS_FIELDS.includes(key)
    ),
  );
}
