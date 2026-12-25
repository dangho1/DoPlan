import assert from "node:assert/strict";
import test from "node:test";
import { photoNumbers, togglePhoto, type PendingMedia } from "../lib/chat/pendingMedia";

const asset = (id: string) => ({ id, uri: `ph://${id}` });

test("pictures are numbered in the order they were picked", () => {
  let media: PendingMedia[] = [{ uri: "file://a.pdf", name: "a.pdf", type: "application/pdf" }];
  media = togglePhoto(togglePhoto(togglePhoto(media, asset("a")), asset("b")), asset("c"));
  assert.deepEqual([...photoNumbers(media)], [["a", 2], ["b", 3], ["c", 4]]);
  media = togglePhoto(media, asset("a"));
  assert.deepEqual([...photoNumbers(media)], [["b", 2], ["c", 3]]);
  assert.equal(media.length, 3);
});
