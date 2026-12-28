import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { getLevel, getLevelPatch } from "../lib/changeLevels";
import { getChanges, groupByDay, splitByNotice, type ChangeRow } from "../lib/changes";

describe("what the others' changes need", () => {
  test("as it always was until something is chosen", () => {
    assert.equal(getLevel(undefined, "custody_day"), "approve");
    assert.equal(getLevel({}, "activity"), "approve");
    assert.equal(getLevel({}, "expense"), "notify");
  });

  test("saves only what differs", () => {
    assert.deepEqual(getLevelPatch({}, "activity", "notify"), { activities_require_approval: false });
    assert.deepEqual(getLevelPatch({}, "custody_day", "list"), {
      custody_days_require_approval: false,
      muted: ["custody_day"],
    });
    assert.deepEqual(
      getLevelPatch({ activities_require_approval: false, muted: ["todo", "activity"] }, "activity", "approve"),
      { activities_require_approval: true, muted: ["todo"] },
    );
    assert.deepEqual(getLevelPatch({ muted: ["expense"] }, "expense", "list"), {});
  });

  test("what is chosen is what is read back", () => {
    for (const level of ["approve", "notify", "list"] as const) {
      const patch = getLevelPatch({}, "custody_schedule", level);
      assert.equal(getLevel(patch, "custody_schedule"), level);
    }
  });
});

const row = (over: Partial<ChangeRow>): ChangeRow => ({
  id: "1",
  child_id: "x",
  user_id: "other",
  approved_by: null,
  kind: "custody_day",
  action: "added",
  subject: "",
  details: {},
  created_at: "2026-12-24T10:00:00Z",
  ...over,
});

describe("the list of changes", () => {
  test("several children and days are one line", () => {
    const [change, ...rest] = getChanges(
      [
        row({ details: { date: "2026-12-30", assigned_user_id: "other", end_time: "14:00" } }),
        row({ id: "2", child_id: "y", details: { date: "2026-12-28", assigned_user_id: "other", start_time: "17:00" } }),
      ],
      "me",
    );
    assert.equal(rest.length, 0);
    assert.deepEqual(change.childIds, ["x", "y"]);
    assert.deepEqual(change.days, { from: "2026-12-28", to: "2026-12-30" });
  });

  test("without your own and what you approved", () => {
    assert.deepEqual(getChanges([row({ user_id: "me" }), row({ approved_by: "me" })], "me"), []);
  });

  test("newest first, by day", () => {
    const changes = getChanges(
      [
        row({ kind: "expense", subject: "Skor", created_at: "2026-12-22T10:00:00Z" }),
        row({ kind: "todo", subject: "Läxa", created_at: "2026-12-24T10:00:00Z" }),
        row({ kind: "expense", subject: "Mat", created_at: "2026-12-24T11:00:00Z" }),
      ],
      "me",
    );
    assert.deepEqual(
      groupByDay(changes).map(({ changes: list }) => list.map(({ subject }) => subject)),
      [["Mat", "Läxa"], ["Skor"]],
    );
  });
});

describe("splitByNotice", () => {
  const changes = getChanges(
    [row({ id: "t", kind: "todo", subject: "Book" }), row({ id: "e", kind: "expense", subject: "Shoes" })],
    "nobody",
  );
  const kinds = (muted?: string[]) => {
    const { told, quiet } = splitByNotice(changes, muted && { muted });
    return [told.map(({ kind }) => kind).sort(), quiet.map(({ kind }) => kind)];
  };

  test("everything is told about until something else is chosen", () => {
    assert.deepEqual(kinds(), [["expense", "todo"], []]);
    assert.deepEqual(kinds(["todo"]), [["expense"], ["todo"]]);
  });
});
