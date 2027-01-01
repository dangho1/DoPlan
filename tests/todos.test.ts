import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  addDays,
  canSee,
  daysBetween,
  groupTodos,
  hasDueDate,
  NO_DUE_DATE,
  planTodoMove,
  planTodoReminders,
  suggestStart,
  todosForDay,
  todosTogether,
  visibleToOf,
  type Holder,
  type Todo,
} from "../lib/todos";

const todo = (patch: Partial<Todo> = {}): Todo => ({
  id: "t1",
  child_id: "c1",
  title: "Book review",
  notes: null,
  start_date: "2026-12-28",
  due_date: "2027-01-07",
  status: "open",
  status_by: null,
  status_at: null,
  created_by: "me",
  visible_to: null,
  ...patch,
});
const now = new Date(2026, 11, 23, 12);
const anyone = (): Holder => "unknown";
const plan = (item: Todo, holder: (day: string) => Holder = anyone, at = now) =>
  planTodoReminders(item, holder, at).map(({ kind, day }) => `${kind} ${day}`);

describe("when to begin", () => {
  test("five days before it is due", () => {
    assert.equal(suggestStart("2027-01-07", "2026-12-23"), "2027-01-02");
  });

  test("never before today, nor after it is due", () => {
    assert.equal(suggestStart("2026-12-26", "2026-12-23"), "2026-12-23");
    assert.equal(suggestStart("2026-12-20", "2026-12-23"), "2026-12-20");
  });

  test("days are counted across a year and a change of clocks", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(daysBetween("2026-12-28", "2027-01-07"), 10);
    assert.equal(daysBetween("2027-03-27", "2027-03-29"), 2);
    assert.equal(addDays("2027-03-27", 2), "2027-03-29");
  });
});

describe("the list", () => {
  test("splits into now, later and done, soonest first", () => {
    const groups = groupTodos(
      [
        todo({ id: "later" }),
        todo({ id: "now", start_date: "2026-12-23" }),
        todo({ id: "late", start_date: "2026-12-10", due_date: "2026-12-20" }),
        todo({ id: "early", status: "started", due_date: "2027-01-08" }),
        todo({ id: "done", status: "done" }),
      ],
      "2026-12-23",
    );
    assert.deepEqual(groups.now.map(({ id }) => id), ["late", "now", "early"]);
    assert.deepEqual(groups.later.map(({ id }) => id), ["later"]);
    assert.deepEqual(groups.done.map(({ id }) => id), ["done"]);
  });

  test("puts each on the day it is due, and what is late on today", () => {
    const todos = [
      todo({ id: "tomorrow", due_date: "2026-12-24" }),
      todo({ id: "today", due_date: "2026-12-23" }),
      todo({ id: "late", due_date: "2026-12-20" }),
      todo({ id: "done", due_date: "2026-12-23", status: "done", status_at: "2026-12-22T12:00:00Z" }),
      todo({ id: "ticked", due_date: "2026-12-25", status: "done", status_at: "2026-12-23T12:00:00Z" }),
    ];
    const on = (day: string) => todosForDay(todos, day, "2026-12-23").map(({ id }) => id);
    assert.deepEqual(on("2026-12-23"), ["late", "today"]);
    assert.deepEqual(on("2026-12-24"), ["tomorrow"]);
    assert.deepEqual(on("2026-12-25"), ["ticked"]);
  });
});

describe("without a due date", () => {
  const undated = todo({ id: "milk", start_date: "2026-12-23", due_date: NO_DUE_DATE });

  test("is something to do now, after what has a date, and never late", () => {
    const groups = groupTodos([undated, todo({ start_date: "2026-12-23" })], "2026-12-23");
    assert.deepEqual(groups.now.map(({ id }) => id), ["t1", "milk"]);
    assert.deepEqual(todosForDay([undated], "2026-12-23", "2026-12-23"), []);
    assert.equal(hasDueDate(undated), false);
    assert.equal(hasDueDate(todo()), true);
  });

  test("gives no reminders, also when the child changes home", () => {
    assert.deepEqual(plan(undated), []);
    assert.deepEqual(plan(undated, (day) => (day < "2026-12-26" ? "theirs" : "mine")), []);
  });
});

describe("reminders", () => {
  test("at the start, halfway and the day before", () => {
    assert.deepEqual(plan(todo()), [
      "start 2026-12-28",
      "halfway 2027-01-02",
      "last 2027-01-06",
    ]);
    assert.equal(planTodoReminders(todo(), anyone, now)[0].at.getHours(), 17);
  });

  test("a short task has none halfway", () => {
    assert.deepEqual(plan(todo({ start_date: "2027-01-05" })), [
      "start 2027-01-05",
      "last 2027-01-06",
    ]);
    assert.deepEqual(plan(todo({ start_date: "2027-01-06" })), ["last 2027-01-06"]);
  });

  test("once begun only the last remains, and none when done", () => {
    assert.deepEqual(plan(todo({ status: "started" })), ["last 2027-01-06"]);
    assert.deepEqual(plan(todo({ status: "done" })), []);
  });

  test("something for a single day is brought up that morning", () => {
    const item = todo({ start_date: "2026-12-24", due_date: "2026-12-24" });
    assert.deepEqual(plan(item), ["due 2026-12-24"]);
    assert.equal(planTodoReminders(item, anyone, now)[0].at.getHours(), 8);
  });

  test("what has passed is left out", () => {
    assert.deepEqual(plan(todo(), anyone, new Date(2027, 0, 3)), ["last 2027-01-06"]);
    assert.deepEqual(plan(todo(), anyone, new Date(2027, 0, 9)), []);
  });

  test("only whoever has the child is reminded, also when taking over", () => {
    const mineFrom = (first: string) => (day: string): Holder => (day >= first ? "mine" : "theirs");
    assert.deepEqual(plan(todo(), () => "theirs"), []);
    assert.deepEqual(plan(todo(), mineFrom("2027-01-04")), [
      "handover 2027-01-04",
      "last 2027-01-06",
    ]);
    assert.deepEqual(plan(todo({ status: "started" }), mineFrom("2027-01-04")), [
      "handover 2027-01-04",
      "last 2027-01-06",
    ]);
    // Taking over on a day that has a reminder of its own gives one, not two.
    assert.deepEqual(plan(todo(), mineFrom("2027-01-02")), [
      "halfway 2027-01-02",
      "last 2027-01-06",
    ]);
  });
});

describe("who sees it", () => {
  test("hidden from nobody stores nothing, so later guardians see it too", () => {
    assert.equal(visibleToOf(["me", "a", "b"], [], "me"), null);
    assert.equal(visibleToOf(["me", "a"], ["someone else"], "me"), null);
    assert.equal(visibleToOf(["me"], ["a"], "me"), null);
  });

  test("leaving someone out keeps you and the others", () => {
    assert.deepEqual(visibleToOf(["a", "me", "b"], ["a"], "me"), ["me", "b"]);
    assert.deepEqual(visibleToOf(["a", "me"], ["a"], "me"), ["me"]);
  });

  test("only those listed see it", () => {
    assert.equal(canSee(todo(), "a"), true);
    assert.equal(canSee(todo({ visible_to: ["me", "b"] }), "a"), false);
    assert.equal(canSee(todo({ visible_to: ["me", "b"] }), "b"), true);
  });
});

test("changing who a to-do is for keeps, copies or moves it", () => {
  assert.deepEqual(planTodoMove(["josef"], ["josef"]), { keep: ["josef"], add: [], remove: [] });
  assert.deepEqual(planTodoMove(["josef", "dodo"], ["josef", "me"]), {
    keep: ["josef"],
    add: ["me"],
    remove: ["dodo"],
  });
  assert.deepEqual(planTodoMove(["josef"], ["morgan"]), {
    keep: [],
    add: ["morgan"],
    remove: ["josef"],
  });
});

test("one to-do for several people is one line, however far each is", () => {
  const at = { created_at: "2026-12-24T12:00:00Z" };
  const groups = (todos: Todo[]) => todosTogether(todos).map((rows) => rows.map(({ id }) => id));
  const rows = [todo({ id: "a", ...at }), todo({ id: "b", ...at }), todo({ id: "c", ...at })];
  assert.deepEqual(groups(rows), [["a", "b", "c"]]);
  const mixed = [{ ...rows[0], status: "done" as const }, rows[1], rows[2]];
  assert.deepEqual(groups(mixed), [["a", "b", "c"]]);
  assert.equal(groupTodos(mixed, "2026-12-30").now.length, 3);
  assert.equal(groupTodos(mixed, "2026-12-30").done.length, 0);
  assert.deepEqual(groups([todo({ id: "x" }), todo({ id: "y" })]), [["x"], ["y"]]);
});
