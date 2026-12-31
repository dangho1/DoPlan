import assert from "node:assert/strict";
import { test } from "node:test";
import { readText, type ReadText } from "../lib/readText";

/** A Thursday. */
const now = new Date(2026, 11, 31, 12, 0);
const sv = (text: string) => readText(text, { now, language: "sv" });
const en = (text: string) => readText(text, { now, language: "en" });
const read = (
  name: string,
  day: string | null,
  start: string | null = null,
  end: string | null = null,
  repeat: ReadText["repeat"] = null,
): ReadText => ({ name, days: day ? { from: day, to: day } : null, start, end, repeat });

test("a weekday and a time", () => {
  assert.deepEqual(sv("Fotboll tisdag 17"), read("Fotboll", "2027-01-05", "17:00"));
  assert.deepEqual(sv("Fotboll på tisdag kl 17.30"), read("Fotboll", "2027-01-05", "17:30"));
  assert.deepEqual(sv("Fotboll tis 17-18"), read("Fotboll", "2027-01-05", "17:00", "18:00"));
  assert.deepEqual(sv("tisdag 17 fotboll"), read("Fotboll", "2027-01-05", "17:00"));
  assert.deepEqual(sv("Fotboll kl 17 på tisdag"), read("Fotboll", "2027-01-05", "17:00"));
  assert.deepEqual(en("Football on Tuesday at 5pm"), read("Football", "2027-01-05", "17:00"));
  assert.deepEqual(en("Football tue 17:30"), read("Football", "2027-01-05", "17:30"));
  assert.deepEqual(en("Football Tuesday 5-6pm"), read("Football", "2027-01-05", "17:00", "18:00"));
});

test("today, tomorrow and the day after", () => {
  assert.deepEqual(sv("Tandläkare imorgon 9"), read("Tandläkare", "2027-01-01", "09:00"));
  assert.deepEqual(sv("Tandläkare i övermorgon"), read("Tandläkare", "2027-01-02"));
  assert.deepEqual(sv("Bio ikväll 19:15"), read("Bio", "2026-12-31", "19:15"));
  assert.deepEqual(en("Dentist tomorrow at 9"), read("Dentist", "2027-01-01", "09:00"));
});

test("dates, which come next year when they are over", () => {
  assert.deepEqual(sv("Kalas 5 jan 14-16"), read("Kalas", "2027-01-05", "14:00", "16:00"));
  assert.deepEqual(sv("Kalas den 5 januari"), read("Kalas", "2027-01-05"));
  assert.deepEqual(sv("Kalas tisdag 5 januari 14"), read("Kalas", "2027-01-05", "14:00"));
  assert.deepEqual(sv("Kalas 5/1"), read("Kalas", "2027-01-05"));
  assert.deepEqual(sv("Kalas 2027-02-03"), read("Kalas", "2027-02-03"));
  assert.deepEqual(en("Party May 5"), read("Party", "2027-05-05"));
  assert.deepEqual(sv("Läger 5-8 maj")?.days, { from: "2027-05-05", to: "2027-05-08" });
  assert.equal(sv("Kalas 31 feb"), null);
});

test("the same weekday is today until the time has passed", () => {
  assert.equal(sv("Fotboll torsdag 17")?.days?.from, "2026-12-31");
  assert.equal(sv("Fotboll torsdag 9")?.days?.from, "2027-01-07");
  assert.equal(sv("Fotboll nästa tisdag")?.days?.from, "2027-01-05");
  assert.equal(sv("Fotboll nästa lördag")?.days?.from, "2027-01-09");
});

test("what comes again", () => {
  assert.deepEqual(sv("Simning varje tisdag 17"), read("Simning", "2027-01-05", "17:00", null, "weekly"));
  assert.deepEqual(sv("Simning på tisdagar 17-18"), read("Simning", "2027-01-05", "17:00", "18:00", "weekly"));
  assert.deepEqual(sv("Simning varannan onsdag"), read("Simning", "2027-01-06", null, null, "biweekly"));
  assert.deepEqual(en("Swimming every other Friday 5pm"), read("Swimming", "2027-01-01", "17:00", null, "biweekly"));
  assert.equal(readText("Simning varje tisdag", { now, language: "sv", repeats: false }), null);
});

test("ordinary names are left alone", () => {
  for (const name of [
    "Fotboll", "Fotboll P12", "Klass 5", "Match 12", "Läxa sid 17-18", "Kapitel 12-14", "Köpa 2 bollar",
    "Barn 5-7 år", "Handla 17 kr", "Fredagsmys", "Månadsmöte", "Tisdagsklubben", "Dodo", "Onsala", "17", "tisdag 17",
    "Loreen", "Betala 12.50 kr",
  ]) {
    assert.equal(sv(name), null, name);
  }
  for (const name of ["Fun in the sun", "Mon Cheri", "Free 4 all", "Maybe later", "March band"]) {
    assert.equal(en(name), null, name);
  }
});

test("a to-do has a day but no time", () => {
  const todo = (text: string) => readText(text, { now, language: "sv", times: false, repeats: false });
  assert.deepEqual(todo("Lämna boken senast fredag"), read("Lämna boken", "2027-01-01"));
  assert.deepEqual(todo("Handla till lördag"), read("Handla", "2027-01-02"));
  assert.equal(todo("Ring kl 17"), null);
});
