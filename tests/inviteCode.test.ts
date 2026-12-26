import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanCode, findCode, groupInvites, showCode } from "../lib/inviteCode";

test("a code can be typed with small letters, spaces and dashes", () => {
  assert.equal(cleanCode(" k7m-4px "), "K7M4PX");
  assert.equal(cleanCode("K7M4PXQ"), "K7M4PX");
  assert.equal(showCode("K7M4PX"), "K7M 4PX");
  assert.equal(showCode("k7m"), "K7M");
  assert.equal(showCode(""), "");
});

test("a code that is out is found by who it is for", () => {
  const codes = [{ child_ids: ["a", "b"], role: "guardian" }, { child_ids: ["a"], role: "child" }];
  assert.equal(findCode(codes, ["b", "a"], "guardian"), codes[0]);
  assert.equal(findCode(codes, ["a"], "guardian"), undefined);
  assert.equal(findCode(codes, ["a"], "child"), codes[1]);
});

test("invites from one person are one question", () => {
  const invite = (invited_by: string, asKid = false) => ({ invited_by, inviter_name: "Thai", asKid });
  const groups = groupInvites([invite("1"), invite("2"), invite("1"), invite("1", true)]);
  assert.deepEqual(groups.map((group) => group.length), [2, 1, 1]);
});
