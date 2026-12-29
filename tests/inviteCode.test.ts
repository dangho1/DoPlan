import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanCode, codeFromLink, findCode, findDoubles, groupInvites, showCode } from "../lib/inviteCode";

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

test("a child both parents had added is found, but not one that is shared already", () => {
  const mine = [{ id: "a", name: "Alva " }, { id: "b", name: "Bo" }, { id: "c", name: "Cleo" }];
  const guardians = { a: ["me"], b: ["me", "other"], c: ["me"] };
  assert.deepEqual(findDoubles(mine, ["alva", "Bo"], guardians), [mine[0]]);
  assert.deepEqual(findDoubles(mine, ["Dag"], guardians), []);
  // Not known who shares it: nothing to remove.
  assert.deepEqual(findDoubles(mine, ["Alva"], {}), []);
});

test("the code is read from an invite link, and from no other", () => {
  assert.equal(codeFromLink("https://www.doplan.se/invite/K7M4PX"), "K7M4PX");
  assert.equal(codeFromLink("doplan://invite/k7m4px?x=1"), "K7M4PX");
  assert.equal(codeFromLink("exp://192.168.1.2:8081/--/invite/K7M4PX/"), "K7M4PX");
  assert.equal(codeFromLink("doplan://invite/0f8fad5b-d9cb-469f-a165-70867728950e"), null);
  assert.equal(codeFromLink("doplan://auth/callback?code=K7M4PX"), null);
  assert.equal(codeFromLink("doplan://"), null);
});
