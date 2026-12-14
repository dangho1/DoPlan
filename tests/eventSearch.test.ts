import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSearchHit } from "../lib/calendar/eventSearch";
import { indexOccurrenceExceptions } from "../lib/calendar/exceptions";

const series = {
  id: "swim", child_id: "one", activity_name: "Simning",
  start_time: "19:00", end_time: "20:00", days_of_week: [0],
};
const now = new Date(2026, 11, 27, 10);
const exceptions = indexOccurrenceExceptions([
  {
    activity_id: "swim", occurrence_date: "2026-12-28", is_cancelled: true,
    activity_name: null, start_time: null, end_time: null,
  },
  {
    activity_id: "swim", occurrence_date: "2027-01-04", is_cancelled: false,
    activity_name: "Tävling", start_time: "08:30", end_time: "10:00",
  },
]);

test("search skips cancellations and renamed sessions across the year boundary", () => {
  const hit = nextSearchHit(series, "SIM", exceptions, now);
  assert.equal(hit?.startTime, new Date(2027, 0, 11, 19).toISOString());
});

test("a one-day title match opens the changed local start time", () => {
  const hit = nextSearchHit(series, "TÄV", exceptions, now);
  assert.equal(hit?.name, "Tävling");
  assert.equal(hit?.startTime, new Date(2027, 0, 4, 8, 30).toISOString());
  assert.equal(nextSearchHit(series, "running", exceptions, now), null);
});
