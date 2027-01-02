import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defaultAnswerBy, guestTime, listGuests, summarizeGuests, type GuestAnswer } from "../lib/guests";

const answer = (id: string, coming: boolean, ...guests: GuestAnswer["guests"]): GuestAnswer => ({
  id,
  coming,
  guests,
  created_at: "2027-01-02T10:00:00Z",
});

describe("guests", () => {
  test("answers are wanted some days before, if there is time", () => {
    const now = new Date(2027, 0, 1, 12);
    const at = (day: number) => new Date(2027, 0, day, 13).toISOString();
    assert.equal(defaultAnswerBy(at(16), now), "2027-01-12");
    assert.equal(defaultAnswerBy(at(5), now), "2027-01-04");
    assert.equal(defaultAnswerBy(at(3), now), "2027-01-02");
    assert.equal(defaultAnswerBy(at(2), now), null);
    assert.equal(defaultAnswerBy(at(1), now), null);
  });

  test("counts everybody in an answer, and allergies only of those who come", () => {
    const summary = summarizeGuests([
      answer("1", true, { name: "Oliver", allergy: "Nötter och mjölk" }, { name: "Emma", allergy: "nötter." }),
      answer("2", false, { name: "Lucas", allergy: "ägg" }),
      answer("3", true, { name: "Noah", allergy: "Inga" }, { name: "Alma" }),
    ]);
    assert.deepEqual(summary, {
      coming: 4,
      notComing: 1,
      allergies: [
        { name: "nötter", count: 2 },
        { name: "mjölk", count: 1 },
      ],
    });
  });

  test("lists those who come first", () => {
    const rows = listGuests([
      answer("1", false, { name: "Adam" }),
      answer("2", true, { name: "Oliver" }, { name: "Emma" }),
    ]);
    assert.deepEqual(rows.map(({ name, answerId }) => [name, answerId]), [
      ["Emma", "2"],
      ["Oliver", "2"],
      ["Adam", "1"],
    ]);
  });

  test("says both days when it goes on for several", () => {
    const at = (day: number, hour: number) => new Date(2027, 0, day, hour).toISOString();
    assert.equal(
      guestTime({ start_time: at(16, 13), end_time: at(16, 15) }, "sv-SE"),
      "lördag 16 januari, 13:00–15:00",
    );
    assert.match(guestTime({ start_time: at(16, 13), end_time: at(17, 11) }, "sv-SE"), /lördag.*13:00 – söndag.*11:00/);
  });
});
