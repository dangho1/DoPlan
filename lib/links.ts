export type LinkPart = { text: string; url: string | null };

// Without https or www only the most common endings. No \p{…}: the phone's
// JavaScript may not know it.
const LINK =
  /(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9@._/-])(?:https?:\/\/[^\s<>"“”]+|www\.[^\s<>"“”]+|(?:[a-z0-9åäö](?:[a-z0-9åäö-]*[a-z0-9åäö])?\.)+(?:com|se|org|net|io|app|eu)(?![A-Za-zÀ-ÖØ-öø-ÿ0-9@-]|\.[A-Za-zÀ-ÖØ-öø-ÿ0-9])(?:[/?#][^\s<>"“”]*)?)/gi;

/** "imorgon.Se till att" is a forgotten space and not a link. */
const isSentence = (link: string) => /\.[A-ZÅÄÖ][a-zåäö]+$/.test(link.split(/[/?#]/)[0]);

/** A full stop or a bracket after a link belongs to the sentence. */
function withoutEnd(link: string): string {
  let end = link;
  for (;;) {
    const last = end.at(-1) ?? "";
    const isOpened = last === ")" && end.split("(").length >= end.split(")").length;
    if (isOpened || !/[.,!?:;'’)\]}*]/.test(last)) return end;
    end = end.slice(0, -1);
  }
}

/** The text in pieces, where what can be opened has an address. */
export function splitLinks(text: string): LinkPart[] {
  const parts: LinkPart[] = [];
  let from = 0;
  for (const found of text.matchAll(LINK)) {
    const link = withoutEnd(found[0]);
    const isFull = /^https?:\/\//i.test(link);
    const isLink = isFull
      ? /^https?:\/\/[^/?#]/i.test(link)
      : /^www\.[^.]/i.test(link) || (link.includes(".") && !isSentence(link));
    if (!isLink) continue;
    if (found.index > from) parts.push({ text: text.slice(from, found.index), url: null });
    parts.push({ text: link, url: isFull ? link : `https://${link}` });
    from = found.index + link.length;
  }
  if (from < text.length || parts.length === 0) parts.push({ text: text.slice(from), url: null });
  return parts;
}

/** Every link once. */
export const linksIn = (text: string): LinkPart[] =>
  splitLinks(text).filter(
    (part, index, all) => part.url && all.findIndex(({ url }) => url === part.url) === index,
  );

/** Where a place leads: a link is opened as it is, and the rest is looked up on the map. */
export const placeUrl = (place: string): string =>
  linksIn(place)[0]?.url ?? `https://maps.apple.com/?q=${encodeURIComponent(place.trim())}`;
