import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { activityKey, groupSentTogether, isNewAnswer } from "../lib/sentTogether";

const row = (id: string, patch = {}) => ({
  id,
  created_at: "2026-12-24T10:00:00.123456+00:00" as string | null,
  user_id: "me",
  activity_name: "Football",
  start_time: "2026-12-30T15:00:00+00:00",
  ...patch,
});
const ids = (rows: ReturnType<typeof row>[]) =>
  groupSentTogether(rows, activityKey).map((group) => group.map(({ id }) => id));

describe("groupSentTogether", () => {
  test("one activity for two children is one request", () => {
    assert.deepEqual(ids([row("1"), row("x", { activity_name: "Music" }), row("2")]), [
      ["1", "2"],
      ["x"],
    ]);
  });

  test("another moment, or none known, is another request", () => {
    assert.deepEqual(ids([row("1"), row("2", { created_at: "2026-12-24T10:00:01+00:00" })]), [
      ["1"],
      ["2"],
    ]);
    assert.deepEqual(ids([row("1", { created_at: null }), row("2", { created_at: null })]), [
      ["1"],
      ["2"],
    ]);
  });
});

describe("isNewAnswer", () => {
  test("only what came after the last look", () => {
    const seen = "2026-12-24T10:00:00.5+00:00";
    assert.equal(isNewAnswer("2026-12-24T10:00:01+00:00", seen), true);
    assert.equal(isNewAnswer(seen, seen), false);
    assert.equal(isNewAnswer(seen, null), true);
  });
});
