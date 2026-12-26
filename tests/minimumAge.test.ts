import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COUNTRIES } from "../lib/countries";
import { HIGHER_AGES, minimumAge } from "../lib/minimumAge";

test("13 years, and more where the law asks for it", () => {
  assert.equal(minimumAge("SE"), 13);
  assert.equal(minimumAge("US"), 13);
  assert.equal(minimumAge(null), 13);
  assert.equal(minimumAge("ES"), 14);
  assert.equal(minimumAge("DK"), 15);
  assert.equal(minimumAge("DE"), 16);
});

test("every country in the list can be chosen, and is there once", () => {
  const all = Object.values(HIGHER_AGES).flat();
  assert.deepEqual(all.filter((code) => !Object.hasOwn(COUNTRIES, code)), []);
  assert.equal(new Set(all).size, all.length);
});

test("the database has the same list", () => {
  const sql = readFileSync("supabase/minimum_age.sql", "utf8");
  const inSql = Object.fromEntries(
    [...sql.matchAll(/when p_country in \(([^)]*)\) then (\d+)/g)].map(([, codes, age]) => [
      age,
      [...codes.matchAll(/[A-Z]{2}/g)].map(([code]) => code),
    ]),
  );
  assert.deepEqual(inSql, HIGHER_AGES);
});
