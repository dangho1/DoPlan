import { COUNTRIES } from "@/lib/countries";
import { getRegion } from "@/lib/region";

/** A country code as saved with the account, or null when there is none. */
export const readCountry = (value: unknown): string | null =>
  typeof value === "string" && Object.hasOwn(COUNTRIES, value) ? value : null;

let chosen: string | null = null;

/** Set for whoever is signed in, before any screen shows. */
export const setCountry = (value: unknown) => {
  chosen = readCountry(value);
};

/** The country of the account. Until it is chosen, the one the phone is set to. */
export const getCountry = (): string | null => chosen ?? readCountry(getRegion());

/** Countries whose name has a word that starts with what is typed, in order of name. */
export function findCountries(
  query: string,
  language: "en" | "sv",
): { code: string; name: string }[] {
  const needle = query.trim().toLowerCase();
  return Object.entries(COUNTRIES)
    .map(([code, names]) => ({ code, name: names[language] }))
    .filter(({ name }) => {
      const lower = name.toLowerCase();
      return lower.startsWith(needle) || [" ", "(", "-"].some((gap) => lower.includes(gap + needle));
    })
    .sort((a, b) => a.name.localeCompare(b.name, language));
}
