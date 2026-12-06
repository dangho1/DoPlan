import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  indexOccurrenceExceptions,
  resolveOccurrence,
  type OccurrenceExceptionRow,
} from "../lib/calendar/exceptions";

const base = { name: "Football", start: "17:00", end: "18:30" };

const row = (
  patch: Partial<OccurrenceExceptionRow> = {},
): OccurrenceExceptionRow => ({
  activity_id: "a1",
  occurrence_date: "2026-12-10",
  is_cancelled: false,
  activity_name: null,
  start_time: null,
  end_time: null,
  ...patch,
});

describe("resolveOccurrence", () => {
  it("returns the series values when there is no exception", () => {
    const exceptions = indexOccurrenceExceptions([]);
    assert.deepEqual(resolveOccurrence("a1", "2026-12-10", base, exceptions), base);
  });

  it("hides an occurrence cancelled for that date only", () => {
    const exceptions = indexOccurrenceExceptions([row({ is_cancelled: true })]);
    assert.equal(resolveOccurrence("a1", "2026-12-10", base, exceptions), null);
    // The following week is untouched.
    assert.deepEqual(resolveOccurrence("a1", "2026-12-17", base, exceptions), base);
  });

  it("does not leak an exception to another activity", () => {
    const exceptions = indexOccurrenceExceptions([row({ is_cancelled: true })]);
    assert.deepEqual(resolveOccurrence("a2", "2026-12-10", base, exceptions), base);
  });

  it("applies a one-date change and trims DB time strings", () => {
    const exceptions = indexOccurrenceExceptions([
      row({ activity_name: " Match ", start_time: "16:00:00", end_time: "17:15:00" }),
    ]);
    assert.deepEqual(resolveOccurrence("a1", "2026-12-10", base, exceptions), {
      name: "Match",
      start: "16:00",
      end: "17:15",
    });
  });

  it("falls back to the series for fields the exception leaves empty", () => {
    const exceptions = indexOccurrenceExceptions([row({ start_time: "18:00:00" })]);
    assert.deepEqual(resolveOccurrence("a1", "2026-12-10", base, exceptions), {
      name: "Football",
      start: "18:00",
      end: "18:30",
    });
  });

  it("accepts a timestamp-style occurrence date", () => {
    const exceptions = indexOccurrenceExceptions([
      row({ occurrence_date: "2026-12-10T00:00:00+00:00", is_cancelled: true }),
    ]);
    assert.equal(resolveOccurrence("a1", "2026-12-10", base, exceptions), null);
  });
});
