/**
 * What is taken away waits a moment before it is really deleted, so that it can
 * be undone. Nobody else hears about something that was only a slip, and what
 * hangs on it (reminders, answers, receipts) is still there.
 */

/** Until it is gone for good, and also after: a list read a moment ago may still have it. */
const gone = new Set<string>();
const waiting = new Set<() => Promise<void>>();

type Row = { id: string };

/** The rows without those that have been taken away. */
export const notRemoved = <T extends Row>(rows: T[]): T[] =>
  gone.size > 0 && rows.some(({ id }) => gone.has(id))
    ? rows.filter(({ id }) => !gone.has(id))
    : rows;

const isRow = (value: unknown): value is Row =>
  typeof (value as Row | null)?.id === "string";

/** The same for what a list keeps: rows, or an object with lists of rows. */
export function withoutRemoved<T>(data: T): T {
  if (Array.isArray(data)) return (data.every(isRow) ? notRemoved(data) : data) as T;
  if (!data || typeof data !== "object") return data;
  let changed = false;
  const next = Object.fromEntries(
    Object.entries(data).map(([key, value]) => {
      const left = Array.isArray(value) && value.every(isRow) ? notRemoved(value) : value;
      changed ||= left !== value;
      return [key, left];
    }),
  );
  return changed ? (next as T) : data;
}

export const hide = (ids: readonly string[]) => ids.forEach((id) => gone.add(id));
export const show = (ids: readonly string[]) => ids.forEach((id) => gone.delete(id));

/**
 * Hides the rows at once and runs `remove` after `waitMs`. What it gives back
 * stops that, and says whether it was in time.
 */
export function removeLater(
  ids: readonly string[],
  remove: () => Promise<void>,
  waitMs: number,
): () => boolean {
  hide(ids);
  const finish = async () => {
    if (!waiting.delete(finish)) return;
    clearTimeout(timer);
    await remove();
  };
  const timer = setTimeout(() => void finish(), waitMs);
  waiting.add(finish);
  return () => {
    if (!waiting.delete(finish)) return false;
    clearTimeout(timer);
    show(ids);
    return true;
  };
}

/** Deletes what waits now: the app is being left, or somebody signs out. */
export const removeNow = async (): Promise<void> => {
  await Promise.all([...waiting].map((finish) => finish()));
};
