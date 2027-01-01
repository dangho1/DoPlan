import assert from "node:assert/strict";
import { test } from "node:test";
import { chatFilters, listChats } from "../lib/chat/chatList";

const chat = (id: string, people: number, title: string | null = null, unread_count = 0) => ({
  id,
  title,
  participant_ids: Array.from({ length: people }, (_, index) => `p${index}`),
  unread_count,
});
const ids = (chats: { id: string }[]) => chats.map(({ id }) => id);

const chats = [
  chat("topic", 2, "Holidays", 2),
  chat("andy", 2),
  chat("group", 3),
  chat("named group", 3, "Family", 1),
  chat("left", 1),
  chat("blank", 2, " "),
];

test("all chats are one list, with the pinned first and the order kept", () => {
  assert.deepEqual(ids(listChats(chats, "all")), ids(chats));
  assert.deepEqual(ids(listChats(chats, "all", ["left", "andy", "gone"])), [
    "andy",
    "left",
    "topic",
    "group",
    "named group",
    "blank",
  ]);
});

test("each filter shows its own, and pinned chats still come first", () => {
  assert.deepEqual(ids(listChats(chats, "unread", ["named group"])), ["named group", "topic"]);
  assert.deepEqual(ids(listChats(chats, "groups")), ["group", "named group"]);
  assert.deepEqual(ids(listChats(chats, "topics")), ["topic"]);
});

test("groups and topics have a button only when there are any", () => {
  assert.deepEqual(chatFilters(chats), ["all", "unread", "groups", "topics"]);
  assert.deepEqual(chatFilters([chat("andy", 2)]), ["all", "unread"]);
});
