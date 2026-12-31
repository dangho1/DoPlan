import assert from "node:assert/strict";
import { test } from "node:test";
import { doubleKey, findDoubles, isAlike } from "../lib/doubles";

const child = (id: string, name: string) => ({ id, name });

test("names that are nearly the same are found", () => {
  for (const [a, b] of [
    ["Gustav", "Gustaf"], ["Gustav", "Gutsav"], ["Morgan", "Morgn"], ["Filip", "Philip"],
    ["Karl", "Carl"], ["Filippa", "Filipa"], ["Zoé", "Zoe"], ["Gustav Berg", "gustav"], ["Max", "Maxx"],
  ]) {
    assert.equal(isAlike(a, b), true, `${a} ${b}`);
    assert.equal(isAlike(b, a), true, `${b} ${a}`);
  }
});

test("other names are not", () => {
  for (const [a, b] of [
    ["Leo", "Lea"], ["Bo", "Bob"], ["Dodo", "Gustav"], ["Morgan", "Gustav"], ["Emil", "Emma"], ["", "Bo"],
  ]) assert.equal(isAlike(a, b), false, `${a} ${b}`);
});

test("the same name goes before one that is nearly the same", () => {
  const mine = [child("1", "Elsa"), child("2", "Ella ")];
  const shared = [child("a", "ella"), child("b", "Bo")];
  assert.deepEqual(findDoubles(mine, shared), [
    { mine: mine[1], shared: shared[0], isSameName: true },
  ]);
  const [double] = findDoubles([child("1", "Gustav")], [child("a", "Gustaf")]);
  assert.equal(double.isSameName, false);
});

test("two that were kept are not asked about again", () => {
  const mine = [child("1", "Alva")];
  const shared = [child("a", "Alva")];
  const [double] = findDoubles(mine, shared);
  assert.deepEqual(findDoubles(mine, shared, [doubleKey(double)]), []);
});
