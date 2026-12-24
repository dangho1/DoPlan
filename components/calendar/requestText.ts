import { formatDateRange } from "@/components/ui";
import type { OverrideRequestGroup } from "@/lib/calendar/custodyRequests";
import { parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale } from "@/lib/i18n";

export const shortDay = (value: string) =>
  parseLocalDateInput(value)?.toLocaleDateString(getLocale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
  }) ?? value;

/**
 * Which days a request is about. Over several days the times belong to the
 * first and the last one, so they are written there; `times` is for one day.
 */
export function describeRequestDays({ range, times }: OverrideRequestGroup) {
  if (range.from === range.to) {
    return { days: shortDay(range.from), times: times ? `${times.start}–${times.end}` : null };
  }
  return {
    days: times
      ? `${shortDay(range.from)} ${times.start} – ${shortDay(range.to)} ${times.end}`
      : formatDateRange(range),
    times: null,
  };
}
