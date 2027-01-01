/** Guests to an event who answer on a web page (supabase/event_guests.sql). */
export type Guest = { name: string; allergy?: string };
export type GuestAnswer = { id: string; coming: boolean; guests: Guest[]; created_at: string };

const pad = (value: number) => `${value}`.padStart(2, "0");
const keyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Some days before, so that there is time to shop. Null when it is too soon for that. */
export function defaultAnswerBy(start: string, now = new Date()): string | null {
  const today = keyOf(now);
  for (const before of [4, 1]) {
    const day = new Date(start);
    day.setDate(day.getDate() - before);
    if (keyOf(day) > today) return keyOf(day);
  }
  return null;
}

/** What people write when there is nothing to write. */
const NOTHING = new Set(["nej", "inga", "inget", "ingen", "nix", "no", "none", "nothing", "-", "n/a"]);

/** How many are coming, and what not to serve: "nuts 2". */
export function summarizeGuests(answers: readonly GuestAnswer[]) {
  const coming = answers.filter((answer) => answer.coming).flatMap(({ guests }) => guests);
  const notComing = answers.filter((answer) => !answer.coming).flatMap(({ guests }) => guests);
  const counts = new Map<string, number>();
  for (const { allergy } of coming) {
    const parts = (allergy ?? "")
      .toLowerCase()
      .split(/[,;/&+]|\s(?:och|and)\s/)
      .map((part) => part.trim().replace(/[.!]+$/, ""))
      .filter((part) => part && !NOTHING.has(part));
    for (const part of new Set(parts)) counts.set(part, (counts.get(part) ?? 0) + 1);
  }
  return {
    coming: coming.length,
    notComing: notComing.length,
    allergies: [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count })),
  };
}

/** One row for each guest, those who come first and by name. */
export const listGuests = (answers: readonly GuestAnswer[]) =>
  answers
    .flatMap(({ id, coming, guests }) =>
      guests.map((guest, index) => ({ ...guest, key: `${id}-${index}`, answerId: id, coming })),
    )
    .sort((a, b) => Number(b.coming) - Number(a.coming) || a.name.localeCompare(b.name));

/** "Saturday 16 January, 13:00–15:00", or both days when it goes on for several. */
export function guestTime(event: { start_time: string; end_time: string }, locale: string) {
  const [start, end] = [new Date(event.start_time), new Date(event.end_time)];
  const day = (date: Date) =>
    date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const time = (date: Date) => date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return keyOf(start) === keyOf(end)
    ? `${day(start)}, ${time(start)}–${time(end)}`
    : `${day(start)} ${time(start)} – ${day(end)} ${time(end)}`;
}
