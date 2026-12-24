/** The country a phone is set to, e.g. "AU" from "en-AU". */
export function regionOf(locale: string | undefined, timeZone: string | undefined): string | null {
  // Many in Sweden have their phone in English with an American region.
  if (timeZone === "Europe/Stockholm") return "SE";
  const region = locale?.split(/[-_]/).slice(1).find((part) => /^[A-Za-z]{2}$/.test(part));
  return region?.toUpperCase() ?? null;
}

export function getRegion(): string | null {
  try {
    const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return regionOf(locale, timeZone);
  } catch {
    return null;
  }
}
