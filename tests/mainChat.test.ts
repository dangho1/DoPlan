import assert from "node:assert/strict";
import { test } from "node:test";
import { findMainChat, moreGroupsNeedPro, splitChats, type ChatIdentity } from "../lib/chat/mainChat";

const chat = (
  id: string,
  participant_ids: string[],
  title: string | null = null,
  created_at: string | null = "2026-12-01T10:00:00Z",
): ChatIdentity => ({ id, participant_ids, title, created_at });

test("the main chat has two people and no name", () => {
  const chats = [
    chat("topic", ["me", "andy"], "Holidays", "2026-01-01T10:00:00Z"),
    chat("group", ["me", "andy", "daisy"], null, "2026-01-01T10:00:00Z"),
    chat("alone", ["me"], null, "2026-01-01T10:00:00Z"),
    chat("main", ["andy", "me"]),
  ];
  assert.equal(findMainChat(chats, "me", "andy")?.id, "main");
  assert.equal(findMainChat(chats, "me", "daisy"), undefined);
});

test("both people get the same chat when there are several unnamed ones", () => {
  const older = chat("older", ["me", "andy"], null, "2026-02-01T10:00:00Z");
  const newer = chat("newer", ["me", "andy"], " ", "2026-03-01T10:00:00Z");
  const undated = chat("a", ["me", "andy"], null, null);
  assert.equal(findMainChat([newer, undated, older], "me", "andy")?.id, "older");
  assert.equal(findMainChat([older, newer, undated], "andy", "me")?.id, "older");
  const twin = { ...older, id: "aaa" };
  assert.equal(findMainChat([older, twin], "me", "andy")?.id, "aaa");
  assert.equal(findMainChat([twin, older], "andy", "me")?.id, "aaa");
});

test("splits into one main chat per person and the rest, in the same order", () => {
  const chats = [
    chat("topic", ["me", "andy"], "Holidays"),
    chat("daisy", ["me", "daisy"]),
    chat("extra", ["me", "andy"], null, "2026-12-05T10:00:00Z"),
    chat("andy", ["me", "andy"]),
    chat("group", ["me", "andy", "daisy"]),
    chat("alone", ["me"]),
  ];
  const { main, others } = splitChats(chats, "me");
  assert.deepEqual(main.map(({ id }) => id), ["daisy", "andy"]);
  assert.deepEqual(others.map(({ id }) => id), ["topic", "extra", "group", "alone"]);
});

test("a pinned chat is only listed as pinned, and no other chat becomes the main one", () => {
  const chats = [
    chat("extra", ["me", "andy"], null, "2026-12-05T10:00:00Z"),
    chat("andy", ["me", "andy"]),
    chat("daisy", ["me", "daisy"]),
  ];
  const { pinned, main, others } = splitChats(chats, "me", ["andy", "gone"]);
  assert.deepEqual(pinned.map(({ id }) => id), ["andy"]);
  assert.deepEqual(main.map(({ id }) => id), ["daisy"]);
  assert.deepEqual(others.map(({ id }) => id), ["extra"]);
});

test("one group chat of your own is free, a second one is Pro", () => {
  const group = (created_by: string) => ({ participant_ids: ["me", "andy", "daisy"], created_by });
  const pair = { participant_ids: ["me", "andy"], created_by: "me" };
  assert.equal(moreGroupsNeedPro([], "me"), false);
  // Chats between two never count, and nor do groups somebody else started.
  assert.equal(moreGroupsNeedPro([pair, pair, group("andy")], "me"), false);
  assert.equal(moreGroupsNeedPro([pair, group("me")], "me"), true);
});
