import assert from "node:assert/strict";
import { test } from "node:test";
import { findCountries, getCountry, readCountry, setCountry } from "../lib/country";
import { getPaymentMethod, usesSwish } from "../lib/paymentMethod";

test("only takes countries that exist", () => {
  assert.equal(readCountry("SE"), "SE");
  for (const value of ["XX", "se", "", null, undefined, 46, "constructor"]) {
    assert.equal(readCountry(value), null);
  }
});

test("the chosen country counts, whatever the phone says", () => {
  setCountry("DK");
  assert.equal(getCountry(), "DK");
  assert.equal(usesSwish(getCountry()), false);
  setCountry("SE");
  assert.equal(usesSwish(getCountry()), true);
  setCountry(null);
});

test("a country without a way to pay has none", () => {
  assert.equal(getPaymentMethod("SE"), "swish");
  for (const country of ["DK", "NO", "FI", "AU", null]) assert.equal(getPaymentMethod(country), null);
});

test("finds countries by the start of any word, in the app language", () => {
  assert.deepEqual(findCountries("sver", "sv").map(({ code }) => code), ["SE"]);
  assert.deepEqual(findCountries("swed", "en").map(({ code }) => code), ["SE"]);
  assert.ok(findCountries("zeeland", "sv").some(({ code }) => code === "NZ"));
  assert.ok(findCountries("nya zee", "sv").some(({ code }) => code === "NZ"));
  assert.equal(findCountries("qqq", "sv").length, 0);
  assert.ok(findCountries("", "sv").length > 200);
});
