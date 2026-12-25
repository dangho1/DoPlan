import assert from "node:assert/strict";
import test from "node:test";
import {
  cropEdits,
  cropPixels,
  dragCrop,
  rotateEdits,
  strokePath,
  WHOLE_PICTURE,
  type PhotoEdits,
} from "../lib/chat/photoEdits";

const text = { id: "a", text: "Hej", color: "#FFFFFF", x: 0.25, y: 0.5, size: 1 };
const edits: PhotoEdits = {
  texts: [text],
  strokes: [{ color: "#FFFFFF", width: 0.01, points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }] }],
};

test("a line goes from the first to the last point, and a tap is a dot", () => {
  const frame = { width: 100, height: 200 };
  assert.equal(strokePath([], frame), "");
  assert.equal(strokePath([{ x: 0.5, y: 0.5 }], frame), "M50 100l0.1 0");
  assert.equal(
    strokePath([{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 1, y: 1 }], frame),
    "M0 0Q50 0 75 100L100 200",
  );
});

test("everything on the picture turns with it, and four turns change nothing", () => {
  const once = rotateEdits(edits, { width: 400, height: 200 });
  assert.equal(once.texts[0].x, 0.5);
  assert.equal(once.texts[0].y, 0.25);
  assert.equal(once.texts[0].scale, 2);
  assert.deepEqual(once.strokes[0].points[0], { x: 1, y: 0 });
  let turned = edits;
  for (const size of [[400, 200], [200, 400], [400, 200], [200, 400]]) {
    turned = rotateEdits(turned, { width: size[0], height: size[1] });
  }
  assert.deepEqual(turned.strokes, edits.strokes);
  assert.deepEqual(turned.texts, [{ ...text, scale: 1 }]);
});

test("cropping keeps what is inside in its place", () => {
  const left = cropEdits(edits, { x: 0, y: 0, width: 0.5, height: 1 });
  assert.equal(left.texts[0].x, 0.5);
  assert.equal(left.texts[0].scale, 2);
  assert.equal(left.strokes[0].width, 0.02);
  const right = cropEdits(edits, { x: 0.6, y: 0, width: 0.4, height: 1 });
  assert.deepEqual(right, { texts: [], strokes: [] });
});

test("the crop never leaves the picture or gets too small", () => {
  assert.deepEqual(dragCrop(WHOLE_PICTURE, "topLeft", 0.25, 0.5), { x: 0.25, y: 0.5, width: 0.75, height: 0.5 });
  assert.deepEqual(dragCrop(WHOLE_PICTURE, "bottomRight", 5, 5), WHOLE_PICTURE);
  assert.ok(dragCrop(WHOLE_PICTURE, "bottomRight", -5, -5).width >= 0.149);
  const half = { x: 0, y: 0, width: 0.5, height: 0.5 };
  assert.deepEqual(dragCrop(half, "middle", 2, 0.25), { ...half, x: 0.5, y: 0.25 });
  assert.deepEqual(cropPixels({ x: 0.5, y: 0, width: 0.5, height: 1 }, { width: 101, height: 50 }), {
    originX: 51,
    originY: 0,
    width: 50,
    height: 50,
  });
});
