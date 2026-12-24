import { sameNumber } from "./contactImport";

type ContactRow = {
  id: string;
  child_id: string;
  name: string;
  role: string | null;
  phone_number: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
};

/** One person, and the row that holds them for each child they belong to. */
export type ContactGroup = Omit<ContactRow, "id" | "child_id"> & {
  rows: { id: string; child_id: string }[];
};

const plain = (value: string | null) =>
  (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

const samePerson = (a: ContactGroup, b: ContactRow) =>
  plain(a.name) === plain(b.name) &&
  plain(a.role) === plain(b.role) &&
  plain(a.email) === plain(b.email) &&
  plain(a.address) === plain(b.address) &&
  plain(a.notes) === plain(b.notes) &&
  (plain(a.phone_number) === plain(b.phone_number) ||
    sameNumber(a.phone_number ?? "", b.phone_number ?? ""));

/**
 * The same person saved for several children becomes one contact. Everything
 * must match: children can be shared with different people, so a note that only
 * one child's contact has must not follow along to another child.
 */
export function groupContacts(rows: ContactRow[]): ContactGroup[] {
  const groups: ContactGroup[] = [];
  for (const row of rows) {
    const place = { id: row.id, child_id: row.child_id };
    const group = groups.find(
      (item) =>
        !item.rows.some(({ child_id }) => child_id === row.child_id) && samePerson(item, row),
    );
    if (group) {
      group.rows.push(place);
    } else {
      groups.push({
        name: row.name,
        role: row.role,
        phone_number: row.phone_number,
        email: row.email,
        address: row.address,
        notes: row.notes,
        rows: [place],
      });
    }
  }
  return groups;
}

/** What saving means when a contact should belong to exactly these children. */
export function planContactSave(rows: ContactGroup["rows"], childIds: string[]) {
  return {
    update: rows.filter((row) => childIds.includes(row.child_id)).map((row) => row.id),
    add: childIds.filter((id) => !rows.some((row) => row.child_id === id)),
    remove: rows.filter((row) => !childIds.includes(row.child_id)).map((row) => row.id),
  };
}
