import assert from "node:assert/strict";
import test from "node:test";
import { afterDeleting } from "../lib/chat/deletedMessage";

const NOW = "2026-12-25T10:00:00.000Z";
type Extra = { deleted_at?: string | null; pinned_at?: string | null };
const message = (id: string, extra: Extra = {}) => ({
  id,
  content: "Hej",
  attachment_url: "a/b.jpg",
  attachment_type: "image/jpeg",
  attachment_name: "b.jpg",
  payment_id: null,
  reply_to_id: "x",
  reactions: { me: "👍" },
  ...extra,
});

test("a deleted message stays, but says nothing more", () => {
  const [first, second] = afterDeleting(
    [message("1", { deleted_at: null, pinned_at: NOW }), message("2", { deleted_at: null })],
    "1",
    NOW,
  );
  assert.equal(first.deleted_at, NOW);
  assert.equal(first.content, "");
  assert.equal(first.attachment_url, null);
  assert.equal(first.pinned_at, null);
  assert.deepEqual(first.reactions, {});
  assert.equal(second.content, "Hej");
});

test("without support in the database it disappears", () => {
  assert.deepEqual(afterDeleting([message("1"), message("2")], "1", NOW).map(({ id }) => id), ["2"]);
});
