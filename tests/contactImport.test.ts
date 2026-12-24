import assert from "node:assert/strict";
import { test } from "node:test";
import { changedNumbers, fromPhoneCard, newPhoneContacts } from "../lib/contactImport";

test("skips a previously imported contact with different spacing and casing", () => {
  const saved = [{ name: "Kim Lund", phone_number: "+46 70 555 12 34" }];
  const incoming = [
    { name: "  KIM  LUND ", phone_number: "0046705551234" },
    { name: "Kim Lund", phone_number: "+46705559999" },
  ];

  assert.deepEqual(newPhoneContacts(incoming, saved), [incoming[1]]);
});

test("skips a duplicate in the same import even if the phone number has changed", () => {
  const incoming = [
    { name: "Kim Lund", email: "kim@example.com", phone_number: "+46705551234" },
    { name: "Kim Lund", email: "KIM@example.com", phone_number: "+46705559999" },
    { name: "Alex Lund", email: "kim@example.com", phone_number: "+46705551234" },
  ];

  assert.deepEqual(newPhoneContacts(incoming, []), [incoming[0], incoming[2]]);
});

test("reads a phone card: mobile number first, address on one line", () => {
  assert.deepEqual(
    fromPhoneCard({
      name: " Kim Lund ",
      phoneNumbers: [
        { label: "work", number: "08 123 45 67" },
        { label: "mobile", number: "070-555 12 34" },
      ],
      emails: [{ email: "kim@example.com" }],
      addresses: [{ street: "Storgatan 1\nlgh 2", postalCode: "111 22", city: "Stockholm" }],
    }),
    {
      name: "Kim Lund",
      phone: "070-555 12 34",
      phones: ["08 123 45 67", "070-555 12 34"],
      email: "kim@example.com",
      address: "Storgatan 1, lgh 2, 111 22 Stockholm",
    },
  );
  assert.equal(fromPhoneCard({ name: "  " }), null);
  assert.deepEqual(fromPhoneCard({ name: "Kim" }), {
    name: "Kim",
    phone: null,
    phones: [],
    email: null,
    address: null,
  });
});

const card = (name: string, ...phones: string[]) => ({
  name,
  phone: phones[0] ?? null,
  phones,
  email: null,
  address: null,
});

test("finds a number that has changed on the phone", () => {
  const kim = { name: "Kim Lund", phone_number: "070-555 12 34" };
  assert.deepEqual(changedNumbers([kim], [card("kim  lund", "070-555 99 99")]), [
    { contact: kim, phone: "070-555 99 99" },
  ]);
});

test("the same number written another way, or a second number, is no change", () => {
  const kim = { name: "Kim Lund", phone_number: "070-555 12 34" };
  assert.deepEqual(changedNumbers([kim], [card("Kim Lund", "+46 70 555 12 34")]), []);
  assert.deepEqual(changedNumbers([kim], [card("Kim Lund", "0046705551234")]), []);
  assert.deepEqual(changedNumbers([kim], [card("Kim Lund", "08 123 45 67", "0705551234")]), []);
});

test("leaves uncertain matches alone", () => {
  const kim = { name: "Kim", phone_number: "070-555 12 34" };
  assert.deepEqual(changedNumbers([kim], [card("Kim", "1111111"), card("Kim", "2222222")]), []);
  assert.deepEqual(changedNumbers([kim, { ...kim }], [card("Kim", "1111111")]), []);
  assert.deepEqual(changedNumbers([{ name: "Kim", phone_number: null }], [card("Kim", "1111111")]), []);
  assert.deepEqual(changedNumbers([kim], [card("Kim")]), []);
});

test("builds the name from its parts, or the company, when the picker leaves it out", () => {
  assert.equal(fromPhoneCard({ firstName: "Kim", lastName: "Lund", company: "Skolan" })?.name, "Kim Lund");
  assert.equal(fromPhoneCard({ company: "Vårdcentralen" })?.name, "Vårdcentralen");
});
