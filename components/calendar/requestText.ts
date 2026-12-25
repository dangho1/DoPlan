import type { OverrideRequestGroup } from "@/lib/calendar/custodyRequests";
import { parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale } from "@/lib/i18n";

export const shortDay = (value: string) =>
  parseLocalDateInput(value)?.toLocaleDateString(getLocale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
  }) ?? value;

const plainDay = (value: string) => {
  const date = parseLocalDateInput(value);
  if (!date) return value;
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(getLocale(), {
    day: "numeric",
    month: "short",
    ...(thisYear ? null : { year: "numeric" }),
  });
};

/** One day with its weekday, or the first and the last. */
export const describeRange = ({ from, to }: { from: string; to: string }) =>
  from === to ? shortDay(from) : `${plainDay(from)} – ${plainDay(to)}`;

/**
 * Which days a request is about. Over several days the times belong to the
 * first and the last one, so they are written there; `times` is for one day.
 */
export function describeRequestDays({ range, times }: Pick<OverrideRequestGroup, "range" | "times">) {
  if (range.from === range.to) {
    return { days: shortDay(range.from), times: times ? `${times.start}–${times.end}` : null };
  }
  return {
    days: times
      ? `${shortDay(range.from)} ${times.start} – ${shortDay(range.to)} ${times.end}`
      : describeRange(range),
    times: null,
  };
}
