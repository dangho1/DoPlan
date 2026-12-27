import assert from "node:assert/strict";
import test from "node:test";
import { cleanOptions, countVotes, toggleChoice, withEmptyLast, withVote, type Poll } from "../lib/polls";

const poll = (votes: Poll["poll_votes"] = [], multiple = false): Poll => ({
  id: "p",
  created_by: "a",
  question: "?",
  options: ["Bio", "Bad", "Park"],
  multiple,
  closed_at: null,
  poll_votes: votes,
});

test("empty and repeated choices are left out", () => {
  assert.deepEqual(cleanOptions([" Bio ", "", "bio", "Bad"]), ["Bio", "Bad"]);
});

test("a new empty field comes when the last one is written in, up to ten", () => {
  assert.deepEqual(withEmptyLast(["a", ""]), ["a", ""]);
  assert.deepEqual(withEmptyLast(["a", "b"]), ["a", "b", ""]);
  assert.equal(withEmptyLast(Array(10).fill("a")).length, 10);
});

test("a tap votes, moves the vote or takes it back", () => {
  assert.deepEqual(toggleChoice([], 2, false), [2]);
  assert.deepEqual(toggleChoice([2], 3, false), [3]);
  assert.deepEqual(toggleChoice([3], 3, false), []);
  assert.deepEqual(toggleChoice([3], 1, true), [1, 3]);
  assert.deepEqual(toggleChoice([1, 3], 3, true), [1]);
});

test("each person's vote is replaced, not added", () => {
  const once = withVote(poll([{ user_id: "b", choices: [1] }]), "a", [1]);
  const moved = withVote(once, "a", [2]);
  assert.deepEqual(moved.poll_votes, [{ user_id: "b", choices: [1] }, { user_id: "a", choices: [2] }]);
  assert.equal(withVote(moved, "a", []).poll_votes.length, 1);
});

test("shares are of those who voted, and nothing leads before anyone has", () => {
  assert.ok(countVotes(poll()).rows.every(({ share, leads }) => share === 0 && !leads));
  const { voters, rows } = countVotes(
    poll([{ user_id: "a", choices: [1, 2] }, { user_id: "b", choices: [2] }], true),
  );
  assert.equal(voters, 2);
  assert.deepEqual(rows.map(({ share }) => share), [0.5, 1, 0]);
  assert.deepEqual(rows.map(({ leads }) => leads), [false, true, false]);
});
