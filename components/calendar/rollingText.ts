import type { RollingPlan } from "@/lib/calendar/rollingPlan";
import { parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, translate } from "@/lib/i18n";

/** "Rolling from 4 January: You 2 days, Erik 3 days" */
export const describeRolling = (plan: RollingPlan, nameOf: (id: string) => string) => {
  const date =
    parseLocalDateInput(plan.start)?.toLocaleDateString(getLocale(), {
      day: "numeric",
      month: "long",
    }) ?? plan.start;
  const turns = plan.turns
    .map(
      ({ guardianId, days }) =>
        `${nameOf(guardianId)} ${translate(days === 1 ? "custody.dayCountOne" : "custody.dayCount", { count: String(days) })}`,
    )
    .join(", ");
  return translate("custody.rollingFrom", {
    plan: translate(plan.kind === "weeks" ? "custody.planAlternating" : "custody.planRolling"),
    date,
    turns,
  });
};
