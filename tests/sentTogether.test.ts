import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { groupAnsweredSchedules, activityKey, groupSentTogether, isNewAnswer } from "../lib/sentTogether";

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

test("a schedule answered for several children is one answer", () => {
  const row = (id: string, status: string, second: number, days: number[] = []) => ({
    id,
    status,
    reviewed_at: `2026-12-29T18:00:${String(second).padStart(2, "0")}Z`,
    proposed_schedules: { me: { days } },
  });
  const groups = groupAnsweredSchedules([
    row("a", "rejected", 1),
    row("b", "rejected", 2),
    row("c", "approved", 2),
    row("d", "rejected", 3, [1]),
    { ...row("e", "rejected", 0), reviewed_at: "2026-12-28T18:00:00Z" },
  ]);
  assert.deepEqual(groups.map((group) => group.map(({ id }) => id)), [["d"], ["b", "a"], ["c"], ["e"]]);
});
