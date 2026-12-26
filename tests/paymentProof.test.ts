import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findPaymentProof, splitByPaid } from "../lib/paymentProof";

const payment = (id: string, status: string) => ({
  id,
  status,
  created_by: "asker",
  to_user_id: "asker",
});
const picture = {
  id: "1",
  sender_id: "a",
  reply_to_id: "request",
  attachment_type: "image/jpeg",
  deleted_at: null as string | null,
};

describe("who has paid", () => {
  test("whoever says so has paid, also before it is confirmed", () => {
    const { paid, unpaid } = splitByPaid([
      payment("a", "requested"),
      payment("b", "pending"),
      payment("c", "confirmed"),
      payment("d", "declined"),
      payment("e", "refused"),
      payment("f", "cancelled"),
    ]);
    assert.deepEqual(paid.map(({ id }) => id), ["b", "c"]);
    assert.deepEqual(unpaid.map(({ id }) => id), ["a", "d", "e", "f"]);
  });
});

describe("the picture of a payment", () => {
  test("is the latest one the payer answered the request with", () => {
    const messages = [picture, { ...picture, id: "2" }];
    assert.equal(findPaymentProof(messages, "request", "a")?.id, "2");
  });

  test("is not someone else's, for another request, deleted or not a picture", () => {
    const messages = [
      { ...picture, sender_id: "b" },
      { ...picture, reply_to_id: "other" },
      { ...picture, deleted_at: "2026-12-25" },
      { ...picture, attachment_type: "audio/m4a" },
      { ...picture, attachment_type: null },
    ];
    assert.equal(findPaymentProof(messages, "request", "a"), null);
  });
});
