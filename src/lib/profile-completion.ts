/** Backend `profile_completion.missing_minimum` keys we have i18n for. */
export const KNOWN_MISSING_MINIMUM_FIELDS = [
  'primary_country',
  'primary_locale',
  'career_goal',
  'target_role',
  'english_level',
  'weekly_hours_budget',
] as const;

export type KnownMissingMinimumField = (typeof KNOWN_MISSING_MINIMUM_FIELDS)[number];

export function isKnownMissingMinimumField(
  field: string
): field is KnownMissingMinimumField {
  return (KNOWN_MISSING_MINIMUM_FIELDS as readonly string[]).includes(field);
}

/** Human-readable fallback when i18n is missing for a new backend field. */
export function formatMissingFieldFallback(field: string): string {
  return field.replace(/_/g, ' ');
}

/**
 * KAZI-1560: `profile_completion` is decided by the server. These fields are no longer on the
 * profile form (KaziSpace is an English-learning partner now), so the UI never names them or asks
 * for them. KAZI-1563: weekly study time is on the form again, so it is not hidden any more; the
 * server stops counting the two career fields (HSM v4.1.5).
 */
export const HIDDEN_MISSING_MINIMUM_FIELDS: ReadonlySet<string> = new Set(['career_goal', 'target_role']);

/** The server's `missing_minimum`, without the fields the profile form no longer shows. */
export function visibleMissingMinimumFields(missing: readonly string[]): string[] {
  return missing.filter((field) => !HIDDEN_MISSING_MINIMUM_FIELDS.has(field));
}
