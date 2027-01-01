import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf } from "../lib/allOf";

test("everything is done before it fails", async () => {
  let done = false;
  const slow = new Promise<number>((resolve) =>
    setTimeout(() => {
      done = true;
      resolve(1);
    }, 20),
  );
  await assert.rejects(allOf([Promise.reject(new Error("first")), slow]), /first/);
  assert.equal(done, true);
  assert.deepEqual(await allOf([slow, Promise.resolve(2)]), [1, 2]);
});
