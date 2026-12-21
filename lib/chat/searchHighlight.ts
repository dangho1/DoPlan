export type MatchPart = { text: string; match: boolean };

/**
 * Split text into the parts that match a search and the parts around them,
 * case-insensitively, so a chat bubble can mark every hit.
 */
export function splitMatches(text: string, search: string): MatchPart[] {
  const needle = search.trim().toLocaleLowerCase();
  if (!needle) return [{ text, match: false }];

  const haystack = text.toLocaleLowerCase();
  // Lowercasing can change a string's length (e.g. "İ"); then mark nothing
  // rather than mark the wrong letters.
  if (haystack.length !== text.length) return [{ text, match: false }];

  const parts: MatchPart[] = [];
  let from = 0;
  let at = haystack.indexOf(needle, from);
  while (at !== -1) {
    if (at > from) parts.push({ text: text.slice(from, at), match: false });
    parts.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
    at = haystack.indexOf(needle, from);
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return parts.length ? parts : [{ text, match: false }];
}
