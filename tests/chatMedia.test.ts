import assert from "node:assert/strict";
import { test } from "node:test";
import { groupByMonth, splitChatMedia } from "../lib/chat/media";

test("splits photos from files and leaves voice messages out", () => {
  const items = [
    { id: "a", attachment_type: "image/jpeg" },
    { id: "b", attachment_type: "application/pdf" },
    { id: "c", attachment_type: "audio/mp4" },
    { id: "d", attachment_type: null },
    { id: "e", attachment_type: "image/png" },
  ];
  const { photos, files } = splitChatMedia(items);
  assert.deepEqual(photos.map((item) => item.id), ["a", "e"]);
  assert.deepEqual(files.map((item) => item.id), ["b", "d"]);
});

test("groups by month and keeps the order", () => {
  const items = [
    { id: "a", created_at: "2026-12-20T12:00:00Z" },
    { id: "b", created_at: "2026-12-02T12:00:00Z" },
    { id: "c", created_at: "2025-12-15T12:00:00Z" },
  ];
  assert.deepEqual(
    groupByMonth(items).map((group) => [group.key, group.items.map((item) => item.id)]),
    [
      ["2026-12", ["a", "b"]],
      ["2025-12", ["c"]],
    ],
  );
  assert.deepEqual(groupByMonth([]), []);
});
