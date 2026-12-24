type ContactIdentity = {
  name: string;
  phone_number?: string | null;
  email?: string | null;
};

function contactKeys(contact: ContactIdentity): string[] {
  const name = contact.name.trim().replace(/\s+/g, " ").toLowerCase();
  const phone = contact.phone_number?.replace(/\D/g, "").replace(/^00/, "");
  const email = contact.email?.trim().toLowerCase();
  const keys: string[] = [];

  if (phone) keys.push(JSON.stringify([name, "phone", phone]));
  if (email) keys.push(JSON.stringify([name, "email", email]));
  return keys.length > 0 ? keys : [JSON.stringify([name])];
}

export function newPhoneContacts<T extends ContactIdentity>(incoming: T[], existing: ContactIdentity[]): T[] {
  const seen = new Set(existing.flatMap(contactKeys));
  return incoming.filter((contact) => {
    const keys = contactKeys(contact);
    if (keys.some((key) => seen.has(key))) return false;
    for (const key of keys) seen.add(key);
    return true;
  });
}

/** The parts of a contact on the phone that DoPlan can use. */
export type PhoneCard = {
  /** Missing when the card comes from the iOS picker; the parts are there. */
  name?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  company?: string;
  phoneNumbers?: { number?: string; label?: string; isPrimary?: boolean }[];
  emails?: { email?: string; isPrimary?: boolean }[];
  addresses?: { street?: string; postalCode?: string; city?: string }[];
};

export type PhoneContact = {
  name: string;
  phone: string | null;
  /** Every number on the card, to tell a changed number from a second one. */
  phones: string[];
  email: string | null;
  address: string | null;
};

const text = (value: string | null | undefined) => value?.trim() || null;

/** A card from the phone as a DoPlan contact; null when it has no name. */
export function fromPhoneCard(card: PhoneCard): PhoneContact | null {
  const name =
    text(card.name) ??
    text([card.firstName, card.middleName, card.lastName].filter(Boolean).join(" ")) ??
    text(card.company);
  if (!name) return null;

  const numbers = (card.phoneNumbers ?? []).filter((item) => text(item.number));
  const number =
    numbers.find((item) => item.isPrimary) ??
    numbers.find((item) => /mobile|mobil|iphone/i.test(item.label ?? "")) ??
    numbers[0];
  const emails = (card.emails ?? []).filter((item) => text(item.email));
  const place = card.addresses?.[0];
  // The street can hold several lines on the phone.
  const street = text(place?.street?.replace(/\s*\n\s*/g, ", "));
  const town = text([place?.postalCode, place?.city].filter(Boolean).join(" "));

  return {
    name,
    phone: text(number?.number),
    phones: numbers.map((item) => item.number!.trim()),
    email: text((emails.find((item) => item.isPrimary) ?? emails[0])?.email),
    address: text([street, town].filter(Boolean).join(", ")),
  };
}

/** 0705551234 and +46 70 555 12 34 are the same number. */
export function sameNumber(a: string, b: string): boolean {
  const [x, y] = [a, b].map((value) =>
    value.replace(/\D/g, "").replace(/^00/, "").replace(/^0/, ""),
  );
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return short.length >= 7 && long.length - short.length <= 3 && long.endsWith(short);
}

const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Saved contacts whose number is no longer on the phone's card for the same
 * person. Names that appear twice on either side are skipped: it is not
 * certain who is who.
 */
export function changedNumbers<T extends { name: string; phone_number: string | null }>(
  saved: T[],
  phone: PhoneContact[],
): { contact: T; phone: string }[] {
  const count = (names: string[]) => {
    const counts = new Map<string, number>();
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  };
  const savedCounts = count(saved.map((contact) => nameKey(contact.name)));
  const phoneCounts = count(phone.map((contact) => nameKey(contact.name)));
  const byName = new Map(phone.map((contact) => [nameKey(contact.name), contact]));

  return saved.flatMap((contact) => {
    const key = nameKey(contact.name);
    const card = byName.get(key);
    if (!contact.phone_number?.trim() || !card?.phone) return [];
    if (savedCounts.get(key) !== 1 || phoneCounts.get(key) !== 1) return [];
    if (card.phones.some((number) => sameNumber(number, contact.phone_number!))) return [];
    return [{ contact, phone: card.phone }];
  });
}
