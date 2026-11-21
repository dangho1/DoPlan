import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getHolidayForDate, getHolidays } from "../lib/holidays";

const names = (year: number) => getHolidays(year).map((holiday) => holiday.name);

describe("Swedish public holidays", () => {
  test("fixed dates", () => {
    assert.ok(names(2026).includes("New Year's Day"));
    assert.ok(names(2026).includes("Epiphany"));
    assert.ok(names(2026).includes("National Day"));
    assert.ok(names(2026).includes("Christmas Day"));
  });

  test("Easter-derived dates for 2026", () => {
    // Easter Sunday 2026 is 5 April.
    assert.equal(getHolidayForDate(new Date(2026, 3, 3)), "Good Friday");
    assert.equal(getHolidayForDate(new Date(2026, 3, 5)), "Easter Sunday");
    assert.equal(getHolidayForDate(new Date(2026, 3, 6)), "Easter Monday");
    assert.equal(getHolidayForDate(new Date(2026, 4, 14)), "Ascension Day");
  });

  test("Midsummer and All Saints fall on Saturdays", () => {
    const midsummer = new Date(2026, 5, 20);
    assert.equal(midsummer.getDay(), 6);
    assert.equal(getHolidayForDate(midsummer), "Midsummer Day");

    const allSaints = new Date(2026, 9, 31);
    assert.equal(allSaints.getDay(), 6);
    assert.equal(getHolidayForDate(allSaints), "All Saints' Day");
  });

  test("ordinary days have no holiday", () => {
    assert.equal(getHolidayForDate(new Date(2026, 10, 21)), null);
  });
});
