import { AppText, IconButton } from "@/components/ui";
import {
  CUSTODY_OVERRIDE_NO_ONE_COLOR,
  CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
} from "@/constants/ParentColors";
import { useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useTheme } from "@/hooks/useTheme";
import { NO_ONE_ID, OTHER_PREFIX } from "@/lib/calendar/custodyDay";
import { getCustodyShares, getDayParts, type ScheduleRow } from "@/lib/calendar/custodyMonth";
import { readableOn } from "@/lib/calendar/guardianColors";
import type { CustodyOverride } from "@/lib/calendar/types";
import { formatLocalDateKey, getDaysInMonth, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import type { WeekGuardian } from "./CustodyWeek";

const NO_OVERRIDES: CustodyOverride[] = [];
const DAY_HEIGHT = 38;

/**
 * Who has the child, a month at a time, with every day in the colour of whoever
 * has it, and how the time is shared. Follows what is being changed in the form.
 */
export function CustodyMonth({
  userId,
  childId,
  guardians,
  schedules,
  startsOn,
  onPressDay,
}: {
  userId: string | undefined;
  childId: string;
  /** Names as they are shown, with "You" for the person looking. */
  guardians: readonly WeekGuardian[];
  schedules: readonly ScheduleRow[];
  /** When a schedule that goes by turns starts, as YYYY-MM-DD. */
  startsOn?: string;
  onPressDay: (date: Date, change: CustodyOverride | undefined) => void;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const [month, setMonth] = useState(() => new Date());
  const { data } = useFamilyCalendar(userId, undefined, month);
  const overrides = data?.overrides ?? NO_OVERRIDES;

  // Choosing another start shows the month it is in.
  const shownStart = useRef(startsOn);
  useEffect(() => {
    if (shownStart.current === startsOn) return;
    shownStart.current = startsOn;
    const start = startsOn ? parseLocalDateInput(startsOn) : null;
    if (start && start > new Date()) setMonth(start);
  }, [startsOn]);

  const weeks = useMemo(() => {
    const days = getDaysInMonth(month).map(({ date, isCurrentMonth }) =>
      isCurrentMonth
        ? { date, parts: getDayParts(childId, date, schedules, overrides) }
        : null,
    );
    return Array.from({ length: 6 }, (_, week) => days.slice(week * 7, week * 7 + 7)).filter(
      (week) => week.some(Boolean),
    );
  }, [childId, month, overrides, schedules]);

  const shares = useMemo(() => {
    const today = new Date();
    const start = startsOn ? parseLocalDateInput(startsOn) : null;
    return getCustodyShares(schedules, start && start > today ? start : today);
  }, [schedules, startsOn]);

  const personFor = (id: string) => {
    const guardian = guardians.find((item) => item.id === id);
    if (guardian) return guardian;
    if (id.startsWith(OTHER_PREFIX)) {
      return { name: id.slice(OTHER_PREFIX.length), color: CUSTODY_OVERRIDE_THIRD_PARTY_COLOR };
    }
    return {
      name: t(id === NO_ONE_ID ? "custody.noOneResponsible" : "child.guardian"),
      color: CUSTODY_OVERRIDE_NO_ONE_COLOR,
    };
  };

  const percentOf = (id: string) => shares.find((share) => share.id === id)?.percent;
  // The guardians in the schedule, and whoever else has a day this month.
  const shown = [
    ...new Set([
      ...guardians.map(({ id }) => id).filter((id) => percentOf(id)),
      ...weeks.flat().flatMap((day) => day?.parts.flat() ?? []),
    ]),
  ];
  const today = formatLocalDateKey(new Date());
  const title = month.toLocaleDateString(getLocale(), { month: "long", year: "numeric" });
  const move = (months: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + months, 1));

  return (
    <View style={{ gap: spacing.sm, marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton
          icon="chevron-back"
          label={t("date.prevMonth")}
          onPress={() => move(-1)}
        />
        <AppText variant="subhead" align="center" accessibilityRole="header" style={{ flex: 1 }}>
          {title.charAt(0).toUpperCase() + title.slice(1)}
        </AppText>
        <IconButton
          icon="chevron-forward"
          label={t("date.nextMonth")}
          onPress={() => move(1)}
        />
      </View>

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {Array.from({ length: 7 }, (_, day) => (
            <AppText
              key={day}
              variant="caption"
              tone="secondary"
              align="center"
              numberOfLines={1}
              style={{ flex: 1 }}
            >
              {/* 1 January 2024 was a Monday. */}
              {new Date(2024, 0, 1 + day).toLocaleDateString(getLocale(), { weekday: "short" })}
            </AppText>
          ))}
        </View>
        {weeks.map((week, index) => (
          <View key={index} style={{ flexDirection: "row", gap: 4 }}>
            {week.map((day, column) => {
              if (!day) return <View key={column} style={{ flex: 1 }} />;
              const parts = day.parts.map((ids) => ids.map(personFor));
              const people = parts.flat();
              const key = formatLocalDateKey(day.date);
              return (
                <Pressable
                  key={column}
                  accessibilityRole="button"
                  accessibilityLabel={`${day.date.toLocaleDateString(getLocale(), {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}: ${
                    parts.map((part) => part.map(({ name }) => name).join(", ")).join(" → ") ||
                    t("custody.noOneScheduled")
                  }`}
                  accessibilityHint={t("custody.tapDayToChange")}
                  onPress={() =>
                    onPressDay(
                      day.date,
                      overrides.find(
                        (item) => item.child_id === childId && item.date.slice(0, 10) === key,
                      ),
                    )
                  }
                  style={({ pressed }) => ({
                    flex: 1,
                    height: DAY_HEIGHT,
                    borderRadius: radius.sm,
                    overflow: "hidden",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: colors.surfaceSunken,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  {/* Side by side when the child changes hands, on top of each other when shared. */}
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      bottom: 0,
                      left: 0,
                      flexDirection: "row",
                    }}
                  >
                    {parts.map((part, column) => (
                      <View key={column} style={{ flex: 1 }}>
                        {part.map(({ color }, row) => (
                          <View key={row} style={{ flex: 1, backgroundColor: color }} />
                        ))}
                      </View>
                    ))}
                  </View>
                  <View
                    style={
                      people.length > 1
                        ? {
                            minWidth: 24,
                            borderRadius: radius.pill,
                            backgroundColor: colors.surface,
                          }
                        : undefined
                    }
                  >
                    <AppText
                      variant="callout"
                      weight="600"
                      align="center"
                      maxFontSizeMultiplier={1.2}
                      style={{
                        color: people.length === 1 ? readableOn(people[0].color) : colors.ink,
                      }}
                    >
                      {day.date.getDate()}
                    </AppText>
                  </View>
                  {/* On top, so the box stays as wide as the others. */}
                  {key === today ? (
                    <View
                      style={{
                        position: "absolute",
                        top: 0,
                        right: 0,
                        bottom: 0,
                        left: 0,
                        borderRadius: radius.sm,
                        borderWidth: 3,
                        borderColor: colors.ink,
                      }}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <AppText variant="caption" tone="secondary" align="center">
        {[
          weeks.flat().some((day) => day && day.parts.length > 1) && t("custody.handoverColors"),
          t("custody.tapDayToChange"),
        ]
          .filter(Boolean)
          .join("\n")}
      </AppText>

      {shown.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
          {shown.map((id) => {
            const { name, color } = personFor(id);
            const percent = percentOf(id);
            return (
              <View key={id} accessible style={{ flexGrow: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View
                    style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }}
                  />
                  <AppText variant="footnote" tone="secondary" numberOfLines={1}>
                    {name}
                  </AppText>
                </View>
                {percent ? <AppText variant="headline">{`${percent} %`}</AppText> : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {shares.length > 0 ? (
        <AppText variant="caption" tone="secondary">
          {t("custody.shareHint")}
        </AppText>
      ) : null}
    </View>
  );
}
