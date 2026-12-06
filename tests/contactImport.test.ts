import assert from "node:assert/strict";
import { test } from "node:test";
import { newPhoneContacts } from "../lib/contactImport";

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
