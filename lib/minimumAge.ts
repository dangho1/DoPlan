/** The youngest that may have an account of their own, where nothing else is said. */
export const MINIMUM_AGE = 13;

/**
 * Where the law asks for a parent's consent up to a higher age. Where sources
 * disagree, the higher one. The same list is in supabase/minimum_age.sql.
 */
export const HIGHER_AGES: Record<number, readonly string[]> = {
  14: ["AT", "BG", "CA", "CN", "CY", "ES", "IT", "KR", "LT"],
  15: ["CZ", "DK", "FR", "GF", "GP", "GR", "MQ", "NO", "RE", "SI", "YT"],
  16: ["DE", "HR", "HU", "IE", "LI", "LU", "NL", "PL", "RO", "SK"],
  18: ["IN"],
};

export function minimumAge(country: string | null | undefined): number {
  for (const [age, countries] of Object.entries(HIGHER_AGES)) {
    if (country && countries.includes(country)) return Number(age);
  }
  return MINIMUM_AGE;
}
