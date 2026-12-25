import assert from "node:assert/strict";
import test from "node:test";
import { dragTo, fitInside } from "../lib/chat/photoText";

test("a picture keeps its shape", () => {
  assert.deepEqual(fitInside({ width: 4000, height: 3000 }, { width: 400, height: 600 }), { width: 400, height: 300 });
  assert.deepEqual(fitInside({ width: 3000, height: 4000 }, { width: 400, height: 400 }), { width: 300, height: 400 });
  assert.deepEqual(fitInside({ width: 0, height: 0 }, { width: 400, height: 400 }), { width: 0, height: 0 });
});

test("text follows the finger but stays on the picture", () => {
  const frame = { width: 200, height: 400 };
  assert.deepEqual(dragTo({ x: 0.5, y: 0.5 }, 50, -100, frame), { x: 0.75, y: 0.25 });
  assert.deepEqual(dragTo({ x: 0.5, y: 0.5 }, 900, -900, frame), { x: 0.96, y: 0.04 });
});
