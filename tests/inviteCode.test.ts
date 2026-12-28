import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanCode,
  findCode,
  findDoubles,
  groupInvites,
  moreAdultsNeedPro,
  showCode,
} from "../lib/inviteCode";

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

test("one other adult is free, a second one is Pro", () => {
  const me = { userId: "me", isKid: false };
  const other = { userId: "other", isKid: false };
  const kid = { userId: "kid", isKid: true };
  // Alone, or with only a child's own account: the co-parent is free.
  assert.equal(moreAdultsNeedPro(["a"], "me", { a: [me] }, []), false);
  assert.equal(moreAdultsNeedPro(["a"], "me", { a: [me, kid] }, []), false);
  assert.equal(moreAdultsNeedPro(["a"], "me", {}, []), false);
  // The co-parent is in, or asked.
  assert.equal(moreAdultsNeedPro(["a"], "me", { a: [me, other] }, []), true);
  assert.equal(
    moreAdultsNeedPro(["a"], "me", { a: [me] }, [{ child_id: "a", invited_user_id: "other" }]),
    true,
  );
  // Asking a child to join is not another adult.
  assert.equal(
    moreAdultsNeedPro(["a"], "me", { a: [me] }, [
      { child_id: "a", invited_user_id: "kid", role: "child" },
    ]),
    false,
  );
  // An invitation to another child does not count for this one.
  assert.equal(
    moreAdultsNeedPro(["a"], "me", { a: [me] }, [{ child_id: "b", invited_user_id: "other" }]),
    false,
  );
  // Any of the children chosen is enough.
  assert.equal(moreAdultsNeedPro(["a", "b"], "me", { a: [me], b: [me, other] }, []), true);
});
