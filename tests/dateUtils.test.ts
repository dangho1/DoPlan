import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ageLabel,
  calculateAge,
  formatBirthDate,
  isValidBirthDate,
  parseBirthDate,
  shortWhen,
  toDate,
} from "../lib/dateUtils";

describe("shortWhen", () => {
  const now = new Date(2026, 11, 31, 20, 0);

  test("says the weekday for the nearest week only", () => {
    assert.doesNotMatch(shortWhen(new Date(2027, 0, 6, 9, 0), now).split(" · ")[0], /\d/);
    assert.match(shortWhen(new Date(2027, 0, 7, 9, 0), now).split(" · ")[0], /7/);
    assert.match(shortWhen(new Date(2027, 0, 13, 9, 0), now).split(" · ")[0], /13/);
  });

  test("counts days and not hours", () => {
    assert.doesNotMatch(shortWhen(new Date(2026, 11, 31, 7, 0), now).split(" · ")[0], /\d/);
    assert.match(shortWhen(new Date(2027, 0, 7, 1, 0), now).split(" · ")[0], /7/);
  });
});

describe("parseBirthDate", () => {
  test("accepts a valid stored date", () => {
    const date = parseBirthDate("2015-04-09");
    assert.ok(date);
    assert.equal(date.getFullYear(), 2015);
    assert.equal(date.getMonth(), 3);
    assert.equal(date.getDate(), 9);
  });

  test("accepts a leap day", () => {
    assert.ok(parseBirthDate("2020-02-29"));
  });

  test("rejects the legacy zero date", () => {
    assert.equal(parseBirthDate("0000-00-00"), null);
  });

  test("rejects impossible dates", () => {
    assert.equal(parseBirthDate("2023-02-29"), null);
    assert.equal(parseBirthDate("2015-13-01"), null);
    assert.equal(parseBirthDate("2015-04-31"), null);
  });

  test("rejects free text and empty values", () => {
    assert.equal(parseBirthDate("9 April 2015"), null);
    assert.equal(parseBirthDate(""), null);
    assert.equal(parseBirthDate(null), null);
    assert.equal(parseBirthDate(undefined), null);
  });
});

describe("isValidBirthDate", () => {
  test("accepts ISO dates and rejects stored junk", () => {
    assert.equal(isValidBirthDate("2015-04-09"), true);
    assert.equal(isValidBirthDate("0000-00-00"), false);
    assert.equal(isValidBirthDate("31/12/1999"), false);
    assert.equal(isValidBirthDate(""), false);
    assert.equal(isValidBirthDate(null), false);
  });
});

describe("calculateAge", () => {
  test("counts completed years only", () => {
    const today = new Date();
    const birthday = new Date(
      today.getFullYear() - 10,
      today.getMonth(),
      today.getDate(),
    );
    const stored = `${birthday.getFullYear()}-${String(birthday.getMonth() + 1).padStart(2, "0")}-${String(birthday.getDate()).padStart(2, "0")}`;
    assert.equal(calculateAge(stored), 10);
  });

  test("returns null for a missing or invalid birthday", () => {
    assert.equal(calculateAge("0000-00-00"), null);
    assert.equal(calculateAge(null), null);
  });
});

describe("labels", () => {
  test("explains an unset birthday instead of showing NaN", () => {
    assert.equal(ageLabel("0000-00-00"), "Birthday not set");
    assert.equal(formatBirthDate("0000-00-00"), null);
  });

  test("special-cases children under one", () => {
    const today = new Date();
    const birthday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const stored = `${birthday.getFullYear()}-${String(birthday.getMonth() + 1).padStart(2, "0")}-${String(birthday.getDate()).padStart(2, "0")}`;
    assert.equal(ageLabel(stored), "Less than a year old");
  });
});

describe("toDate", () => {
  test("passes Dates through and parses restored cache strings", () => {
    const original = new Date(2026, 11, 2, 17, 30);
    assert.equal(toDate(original), original);
    assert.equal(toDate("2026-12-02T17:30:00.000Z")?.toISOString(), "2026-12-02T17:30:00.000Z");
  });

  test("returns null for missing or invalid values", () => {
    assert.equal(toDate(undefined), null);
    assert.equal(toDate(null), null);
    assert.equal(toDate("not-a-date"), null);
  });
});
