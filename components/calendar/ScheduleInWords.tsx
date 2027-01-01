import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { OTHER_PREFIX } from "@/lib/calendar/custodyDay";
import { getDraftsHandover, type CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { getScheduleWords, type ScheduleWords } from "@/lib/calendar/scheduleWords";
import { getLocale, useLanguage, type translate } from "@/lib/i18n";
import React from "react";
import { View } from "react-native";
import type { WeekGuardian } from "./CustodyWeek";
import { getHandoverSummary } from "./HandoverEditor";

const TITLES: Record<ScheduleWords["kind"], Parameters<typeof translate>[0]> = {
  weeks: "custody.planAlternating",
  weekNumbers: "custody.planAlternating",
  turns: "custody.planRolling",
  weekdays: "custody.wordsWeekdays",
  always: "custody.wordsAlways",
  ownTimes: "custody.wordsOwnTimes",
};

/** What a schedule amounts to: which kind it is, and who has the children when. */
export function describeSchedule(
  drafts: CustodyDrafts,
  findName: (id: string) => string | undefined,
  currentUserId: string | undefined,
  t: typeof translate,
  today = new Date(),
): { kind: ScheduleWords["kind"]; title: string; body: string } | null {
  const words = getScheduleWords(drafts, today);
  if (!words) return null;

  const nameOf = (id: string) =>
    findName(id) ||
    (id.startsWith(OTHER_PREFIX) ? id.slice(OTHER_PREFIX.length) : t("child.guardian"));
  /** "You" on its own, "with you" in a sentence. */
  const label = (id: string) => (id === currentUserId ? t("custody.youLabel") : nameOf(id));
  const at = (id: string) => (id === currentUserId ? t("custody.you") : nameOf(id));
  const day = (date: Date) =>
    date.toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" });
  // 1 January 2024 was a Monday.
  const weekday = (index: number) =>
    new Date(2024, 0, 1 + index).toLocaleDateString(getLocale(), { weekday: "short" });

  const body = () => {
    switch (words.kind) {
      case "weeks":
        return t("custody.wordsWeeks", {
          first: at(words.first.id),
          firstDate: day(words.first.from),
          second: at(words.second.id),
          secondDate: day(words.second.from),
          day: words.first.from.toLocaleDateString(getLocale(), { weekday: "long" }),
        });
      case "weekNumbers":
        return t("custody.wordsWeekNumbers", { odd: at(words.odd), even: at(words.even) });
      case "turns":
        return t("custody.wordsTurns", {
          date: day(words.from),
          turns: words.turns
            .map(
              ({ guardianId, days }) =>
                `${label(guardianId)} ${t(days === 1 ? "custody.dayCountOne" : "custody.dayCount", {
                  count: String(days),
                })}`,
            )
            .join(", "),
        });
      case "weekdays":
        return words.people
          .map(
            ({ id, runs }) =>
              `${label(id)}: ${runs
                .map(({ from, to }) =>
                  from === to
                    ? weekday(from)
                    : `${weekday(from)}${to === from + 1 ? ", " : "–"}${weekday(to)}`,
                )
                .join(", ")}`,
          )
          .join("\n");
      case "always":
        return t("custody.with", { who: at(words.id) });
      case "ownTimes":
        return t("custody.wordsOwnTimesBody");
    }
  };
  return { kind: words.kind, title: t(TITLES[words.kind]), body: body() };
}

/** A proposed schedule in a sentence or two, so nobody has to work it out from the calendar. */
export function ScheduleInWords({
  drafts,
  guardians,
  currentUserId,
}: {
  drafts: CustodyDrafts;
  guardians: readonly WeekGuardian[];
  currentUserId: string | undefined;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const words = describeSchedule(
    drafts,
    (id) => guardians.find((guardian) => guardian.id === id)?.name.trim(),
    currentUserId,
    t,
  );
  if (!words) return null;
  const handover = getDraftsHandover(drafts);

  return (
    <View style={{ gap: 2, marginBottom: spacing.md }}>
      <AppText variant="callout" weight="600">
        {words.title}
      </AppText>
      <AppText variant="footnote">{words.body}</AppText>
      {words.kind === "always" || (words.kind === "ownTimes" && !handover) ? null : (
        <AppText variant="footnote" tone="secondary">
          {`${t("calendar.handover")}: ${
            handover ? getHandoverSummary(handover) : t("custody.handoverNone")
          }`}
        </AppText>
      )}
    </View>
  );
}
