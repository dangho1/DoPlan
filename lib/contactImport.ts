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
