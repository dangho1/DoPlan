import type { OverrideRange } from "@/lib/calendar/overrideRange";
import { getLocale } from "@/lib/i18n";
import { formatDateLong, parseDateInput } from "./DateField";

export const formatDateRange = (range: OverrideRange) => {
  const from = parseDateInput(range.from);
  const to = parseDateInput(range.to);
  if (!from || !to) return "";
  if (range.from === range.to) return formatDateLong(from);
  const short = (date: Date, withYear: boolean) =>
    date.toLocaleDateString(getLocale(), {
      day: "numeric",
      month: "short",
      ...(withYear ? { year: "numeric" } : null),
    });
  return `${short(from, from.getFullYear() !== to.getFullYear())} – ${short(to, true)}`;
};
