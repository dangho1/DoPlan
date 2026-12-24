import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { AppText, IconButton } from "@/components/ui";
import { compareSchedules } from "@/lib/calendar/compareSchedules";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import type { DayTimeRanges, WeekPattern } from "@/lib/calendar/types";
import { formatMinutes, getIsoWeekNumber, startOfWeek } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { CustodyWeek, type WeekGuardian } from "./CustodyWeek";

interface ScheduleComparisonProps {
  current: readonly {
    user_id: string;
    days_of_week: number[];
    day_time_ranges?: DayTimeRanges;
    week_pattern?: WeekPattern;
  }[];
  proposal: CustodyDrafts;
  guardians: readonly WeekGuardian[];
  currentUserId?: string;
}

const shiftWeek = (monday: Date, weeks: number) =>
  new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + weeks * 7);

/** The schedule now and as proposed, one week at a time, with the changed days framed. */
export function ScheduleComparison({
  current,
  proposal,
  guardians,
  currentUserId,
}: ScheduleComparisonProps) {
  const { t } = useLanguage();
  const compared = useMemo(() => compareSchedules(current, proposal), [current, proposal]);
  const firstChange = useMemo(() => compared.firstChange(new Date()), [compared]);
  const [weeksLater, setWeeksLater] = useState(0);

  if (!firstChange) {
    return (
      <AppText variant="footnote" tone="secondary">
        {t("custody.compareSame")}
      </AppText>
    );
  }

  const monday = shiftWeek(startOfWeek(firstChange), weeksLater);
  const days = compared.week(monday);
  const people = guardians.map((guardian) => ({
    ...guardian,
    name: guardian.id === currentUserId ? t("custody.youLabel") : guardian.name.trim(),
  }));
  const short = (date: Date) =>
    date.toLocaleDateString(getLocale(), { day: "numeric", month: "short" });
  const times = (minutes: number[]) =>
    minutes.map(formatMinutes).join(", ") || t("calendar.allDay");
  const otherTimes = days.flatMap(({ date, times: change }) =>
    change
      ? `${date.toLocaleDateString(getLocale(), { weekday: "short" })} ${times(change.now)} → ${times(change.proposed)}`
      : [],
  );

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton
          icon="chevron-back"
          label={t("custody.comparePrevious")}
          disabled={weeksLater === 0}
          onPress={() => setWeeksLater((weeks) => weeks - 1)}
        />
        <AppText variant="footnote" weight="600" align="center" style={{ flex: 1 }}>
          {`${t("calendar.week")} ${getIsoWeekNumber(monday)} · ${short(monday)} – ${short(days[6].date)}`}
        </AppText>
        <IconButton
          icon="chevron-forward"
          label={t("custody.compareNext")}
          onPress={() => setWeeksLater((weeks) => weeks + 1)}
        />
      </View>
      <AppText variant="footnote" tone="secondary">
        {t("custody.compareNow")}
      </AppText>
      <CustodyWeek
        monday={monday}
        guardians={people}
        owners={days.map(({ now }) => now)}
        marked={days.map(() => false)}
      />
      <AppText variant="footnote" weight="600">
        {t("custody.compareProposal")}
      </AppText>
      <CustodyWeek
        monday={monday}
        guardians={people}
        owners={days.map(({ proposed }) => proposed)}
        marked={days.map(({ changed }) => changed)}
      />
      {otherTimes.length > 0 ? (
        <AppText variant="footnote">{otherTimes.join("\n")}</AppText>
      ) : null}
      <AppText variant="footnote" tone="secondary">
        {t("custody.compareHint", {
          date: firstChange.toLocaleDateString(getLocale(), {
            weekday: "long",
            day: "numeric",
            month: "long",
          }),
        })}
      </AppText>
    </View>
  );
}
