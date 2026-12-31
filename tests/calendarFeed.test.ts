import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { buildSync } from "esbuild";
import { buildCalendarFeed, type FeedData } from "../lib/calendar/calendarFeed";

const now = new Date("2026-12-26T10:00:00Z");
const data = (changes: Partial<FeedData> = {}): FeedData => ({
  userId: "thai",
  timezone: "Europe/Stockholm",
  language: "sv",
  children: [
    { id: "dodo", name: "DoDo" },
    { id: "morgan", name: "Morgan " },
  ],
  events: [],
  activities: [],
  exceptions: [],
  schedules: [],
  overrides: [],
  people: [
    { user_id: "thai", first_name: "Thai", last_name: null, display_name: null },
    { user_id: "andy", first_name: "Andy", last_name: null, display_name: null },
  ],
  ...changes,
});
const event = (changes: Partial<FeedData["events"][number]> = {}) => ({
  id: "e1",
  child_id: "dodo",
  activity_name: "Tävling",
  start_time: "2026-12-27T09:00:00+00:00",
  end_time: "2026-12-27T11:00:00+00:00",
  location: null,
  event_type: null,
  approval_status: "approved",
  ...changes,
});
const swimming = {
  id: "a1",
  child_id: "dodo",
  activity_name: "Simning",
  days_of_week: [1],
  recurrence: "weekly",
  recurrence_start: null,
  start_time: "20:00:00",
  end_time: "21:00:00",
  location: "Badhuset, Solna",
  approval_status: "approved",
};
/** The events as objects, with the folded lines put together again. */
const read = (feed: string) =>
  feed
    .replace(/\r\n /g, "")
    .split("BEGIN:VEVENT\r\n")
    .slice(1)
    .map((block) =>
      Object.fromEntries(
        block
          .split("\r\n")
          .filter((line) => line.includes(":"))
          .map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)]),
      ),
    );
const feed = (changes: Partial<FeedData>) => read(buildCalendarFeed(data(changes), now));

test("an event for two children is one, at the right moment", () => {
  const [item, ...rest] = feed({ events: [event(), event({ id: "e2", child_id: "morgan" })] });
  assert.equal(rest.length, 0);
  assert.equal(item.SUMMARY, "Tävling · DoDo och Morgan");
  assert.equal(item.DTSTART, "20261227T090000Z");
  assert.equal(item.TRANSP, "TRANSPARENT");
});

test("your own events keep you busy, and whole days have no times", () => {
  const [item] = feed({
    events: [
      event({
        child_id: null,
        start_time: "2026-12-27T23:00:00+00:00",
        end_time: "2026-12-29T22:59:00+00:00",
      }),
    ],
  });
  assert.equal(item.SUMMARY, "Tävling");
  assert.equal(item.TRANSP, "OPAQUE");
  assert.equal(item["DTSTART;VALUE=DATE"], "20261228");
  assert.equal(item["DTEND;VALUE=DATE"], "20261230");
});

test("what repeats keeps its time of day in summer and winter", () => {
  const items = feed({ activities: [swimming] });
  const starts = items.map((item) => item.DTSTART);
  assert.ok(starts.includes("20261229T190000Z"));
  assert.ok(starts.includes("20270601T180000Z"));
  assert.equal(items[0].LOCATION, "Badhuset\\, Solna");
  assert.equal(new Set(items.map((item) => item.UID)).size, items.length);
});

test("cancelled, changed and paused days are followed", () => {
  const starts = feed({
    activities: [swimming],
    exceptions: [
      { activity_id: "a1", occurrence_date: "2026-12-29", is_cancelled: true, activity_name: null, start_time: null, end_time: null },
      { activity_id: "a1", occurrence_date: "2027-01-05", is_cancelled: false, activity_name: null, start_time: "18:00:00", end_time: "19:00:00" },
    ],
    events: [
      event({
        event_type: "school_break_paused",
        start_time: "2027-01-10T23:00:00+00:00",
        end_time: "2027-01-12T22:59:00+00:00",
      }),
    ],
  }).map((item) => item.DTSTART);
  assert.ok(!starts.includes("20261229T190000Z"));
  assert.ok(starts.includes("20270105T170000Z"));
  assert.ok(!starts.includes("20270112T190000Z"));
  assert.ok(starts.includes("20270119T190000Z"));
});

const schedules = ["dodo", "morgan"].flatMap((child_id) => [
  { child_id, user_id: "thai", days_of_week: [0, 1, 2, 3, 4, 5, 6], day_time_ranges: {}, week_pattern: "odd" },
  { child_id, user_id: "andy", days_of_week: [0, 1, 2, 3, 4, 5, 6], day_time_ranges: {}, week_pattern: "even" },
]);
const change = {
  id: "o1",
  child_id: "dodo",
  date: "2026-12-30",
  assigned_user_id: "andy",
  assigned_label: null,
  start_time: null,
  end_time: null,
  note: null,
};

test("days in a row with the same person are one line", () => {
  // Week 53 is odd, and so is week 1 after it.
  const items = feed({ schedules });
  const week = items.find((item) => item["DTSTART;VALUE=DATE"] === "20261221");
  assert.equal(week?.SUMMARY, "DoDo och Morgan hos Andy");
  assert.equal(week?.["DTEND;VALUE=DATE"], "20261228");
  assert.ok(items.some((item) => item.SUMMARY === "DoDo och Morgan hos dig"));
});

test("a changed day shows, also when it is only a part of it", () => {
  const whole = feed({ schedules, overrides: [change] });
  const day = (items: typeof whole) =>
    items.filter((item) => item["DTSTART;VALUE=DATE"] === "20261230").map((item) => item.SUMMARY);
  assert.deepEqual(day(whole).sort(), ["DoDo hos Andy", "Morgan hos dig"]);
  const part = feed({ schedules, overrides: [{ ...change, start_time: "14:00", end_time: "00:00" }] });
  assert.deepEqual(day(part).sort(), ["DoDo hos dig\\, från 14:00 hos Andy", "Morgan hos dig"]);
});

test("lines are short enough, and it is the same wherever the server is", () => {
  const all = data({ schedules, activities: [swimming], events: [event({ activity_name: "Å".repeat(90) })] });
  const here = buildCalendarFeed(all, now);
  assert.ok(here.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  const zone = process.env.TZ;
  try {
    for (const other of ["UTC", "Asia/Taipei", "America/New_York"]) {
      process.env.TZ = other;
      assert.equal(buildCalendarFeed(all, now), here, other);
    }
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("the server has the same code: npm run build:calendar-feed", () => {
  const { options } = createRequire(import.meta.url)("../scripts/build-calendar-feed.js");
  const [built] = buildSync({ ...options, write: false }).outputFiles!;
  assert.equal(readFileSync(built.path, "utf8"), built.text);
});

test("the other parent has a name once they have joined", () => {
  const turns = [
    { guardianId: "thai", days: 7 },
    { guardianId: "override:label:Den andra föräldern", days: 7 },
  ];
  const schedules = [
    {
      child_id: "dodo",
      user_id: "thai",
      days_of_week: [0, 1, 2, 3, 4, 5, 6],
      day_time_ranges: { rolling: { kind: "weeks", start: "2026-12-28", turns } },
      week_pattern: "all",
    },
  ];
  const link = (user_id: string) => ({ child_id: "dodo", user_id, role: "guardian" });
  const titles = (changes: Partial<FeedData>) => buildCalendarFeed(data({ schedules, ...changes }), now);
  assert.match(titles({}), /Den andra/);
  const joined = titles({ guardians: [link("thai"), link("andy")] });
  assert.match(joined, /hos Andy/);
  assert.doesNotMatch(joined, /Den andra/);
});

test("your own that repeats is yours, and makes you busy", () => {
  const items = feed({ activities: [{ ...swimming, child_id: null }] });
  assert.ok(items.length > 10);
  assert.equal(items[0].SUMMARY, "Simning");
  assert.notEqual(items[0].TRANSP, "TRANSPARENT");
});
