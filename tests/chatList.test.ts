import assert from "node:assert/strict";
import { test } from "node:test";
import { chatFilters, listChats } from "../lib/chat/chatList";

const chat = (id: string, others: string[], title: string | null = null, unread_count = 0, day = 1) => ({
  id,
  title,
  participant_ids: ["me", ...others],
  created_at: `2026-01-0${day}T10:00:00Z`,
  unread_count,
});
const ids = (chats: { id: string }[]) => chats.map(({ id }) => id);

const chats = [
  chat("topic", ["andy"], "Holidays", 2),
  chat("extra", ["andy"], null, 0, 2),
  chat("andy", ["andy"]),
  chat("group", ["andy", "thai"]),
  chat("named group", ["andy", "thai"], "Family", 1),
  chat("left", []),
  chat("thai", ["thai"], " "),
];

test("all chats are one list, with the pinned first and the order kept", () => {
  assert.deepEqual(ids(listChats(chats, "all", "me")), ids(chats));
  assert.deepEqual(ids(listChats(chats, "all", "me", ["left", "andy", "gone"])).slice(0, 3), [
    "andy",
    "left",
    "topic",
  ]);
  assert.deepEqual(ids(listChats(chats, "unread", "me", ["named group"])), ["named group", "topic"]);
});

test("there is one main chat with each person, and the rest are chats", () => {
  assert.deepEqual(ids(listChats(chats, "main", "me")), ["andy", "thai"]);
  assert.deepEqual(ids(listChats(chats, "others", "me")), [
    "topic",
    "extra",
    "group",
    "named group",
    "left",
  ]);
});

test("they have buttons only when there is something to tell apart", () => {
  assert.deepEqual(chatFilters(chats, "me"), ["all", "unread", "main", "others"]);
  assert.deepEqual(chatFilters([chat("andy", ["andy"])], "me"), ["all", "unread"]);
});
