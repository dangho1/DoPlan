import assert from "node:assert/strict";
import { test } from "node:test";
import { groupContacts, planContactSave } from "../lib/contactGroups";

const row = (id: string, child_id: string, extra = {}) => ({
  id,
  child_id,
  name: "Anna Berg",
  role: "Tränare",
  phone_number: "070-555 12 34",
  email: null,
  address: null,
  notes: null,
  ...extra,
});

test("the same person for two children is one contact", () => {
  const groups = groupContacts([
    row("1", "josef"),
    row("2", "morgan", { name: "anna  berg", phone_number: "+46705551234", notes: "" }),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].rows, [
    { id: "1", child_id: "josef" },
    { id: "2", child_id: "morgan" },
  ]);
});

test("anything that differs keeps them apart, so nothing leaks between children", () => {
  for (const extra of [
    { notes: "Ring inte pappa" },
    { role: "Granne" },
    { phone_number: "070-555 99 99" },
    { phone_number: null },
    { email: "anna@example.com" },
    { address: "Storgatan 1" },
  ]) {
    assert.equal(groupContacts([row("1", "josef"), row("2", "morgan", extra)]).length, 2);
  }
});

test("two equal contacts for the same child both stay visible", () => {
  assert.equal(groupContacts([row("1", "josef"), row("2", "josef")]).length, 2);
});

test("saving updates, adds and removes per child", () => {
  const rows = [
    { id: "1", child_id: "josef" },
    { id: "2", child_id: "morgan" },
  ];
  assert.deepEqual(planContactSave(rows, ["josef", "dodo"]), {
    update: ["1"],
    add: ["dodo"],
    remove: ["2"],
  });
  assert.deepEqual(planContactSave([], ["josef"]), { update: [], add: ["josef"], remove: [] });
});
