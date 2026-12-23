import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  isAlreadySaved,
  isConnectionError,
  newId,
  sendWaiting,
  withoutRow,
  type OutboxItem,
} from "../lib/outbox";

const item = (id: string, more: Partial<OutboxItem> = {}): OutboxItem => ({
  id,
  table: "messages",
  rows: [{ id: `${id}-row` }],
  label: id,
  createdAt: "2026-12-23T10:00:00.000Z",
  ...more,
});
const noInternet = { message: "TypeError: Network request failed", code: "" };

async function run(items: OutboxItem[], answer: (item: OutboxItem) => unknown) {
  const tried: string[] = [];
  const results: Record<string, string> = {};
  await sendWaiting(
    items,
    async (next) => {
      tried.push(next.id);
      const error = answer(next);
      if (error) throw error;
    },
    async (id, result) => {
      results[id] = result;
    },
  );
  return { tried, results };
}

describe("sending what waited for internet", () => {
  test("keeps the order", async () => {
    const { tried, results } = await run([item("a"), item("b")], () => null);
    assert.deepEqual(tried, ["a", "b"]);
    assert.deepEqual(results, { a: "sent", b: "sent" });
  });

  test("stops without losing anything when the internet goes away", async () => {
    const { tried, results } = await run([item("a"), item("b"), item("c")], ({ id }) =>
      id === "b" ? noInternet : null,
    );
    assert.deepEqual(tried, ["a", "b"]);
    assert.deepEqual(results, { a: "sent" });
  });

  test("marks what the server refuses and goes on with the rest", async () => {
    const { results } = await run([item("a"), item("b")], ({ id }) =>
      id === "a" ? { message: "violates row-level security", code: "42501" } : null,
    );
    assert.deepEqual(results, { a: "failed", b: "sent" });
  });

  test("counts a first try that did arrive as sent", async () => {
    const duplicate = {
      code: "23505",
      message: 'duplicate key value violates unique constraint "messages_pkey"',
    };
    assert.deepEqual((await run([item("a")], () => duplicate)).results, { a: "sent" });
    assert.equal(
      isAlreadySaved({ code: "23505", message: 'violates "one_pending_request_per_day"' }),
      false,
    );
  });

  test("leaves out what is sent or refused already", async () => {
    const { tried } = await run([item("a", { sent: true }), item("b", { failed: true })], () => null);
    assert.deepEqual(tried, []);
  });
});

test("tells a lost connection from a refusal", () => {
  assert.equal(isConnectionError(noInternet), true);
  assert.equal(isConnectionError({ message: "JWT expired", code: "PGRST303" }), true);
  assert.equal(isConnectionError(Object.assign(new Error(""), { name: "TimeoutError" })), true);
  assert.equal(isConnectionError({ message: "violates row-level security", code: "42501" }), false);
  assert.equal(isConnectionError(null), false);
});

test("ids are version 4 uuids and differ", () => {
  const ids = Array.from({ length: 200 }, newId);
  assert.equal(new Set(ids).size, 200);
  for (const id of ids) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});

test("one child's row can be taken back from an event for several", () => {
  const several = item("a", { rows: [{ id: "1" }, { id: "2" }] });
  assert.deepEqual(withoutRow([several], "1")[0].rows, [{ id: "2" }]);
  assert.deepEqual(withoutRow([item("a")], "a-row"), []);
  assert.equal(withoutRow([item("a", { sent: true })], "a-row").length, 1);
});
