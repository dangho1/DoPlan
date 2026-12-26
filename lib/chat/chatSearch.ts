const MAX_RECENT = 8;

/** The one opened last comes first, and is there only once. */
export const addRecent = (recent: readonly string[], id: string): string[] =>
  [id, ...recent.filter((other) => other !== id)].slice(0, MAX_RECENT);

/** Whether any of the names has the typed text in it, whatever the capitals. */
export function matchesSearch(
  typed: string,
  names: readonly (string | null | undefined)[],
): boolean {
  const needle = typed.trim().toLocaleLowerCase().replace(/^@/, "");
  return !needle || names.some((name) => !!name && name.toLocaleLowerCase().includes(needle));
}
