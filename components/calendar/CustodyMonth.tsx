import { AppText, IconButton } from "@/components/ui";
import { Ionicons } from "@expo/vector-icons";
import {
  CUSTODY_OVERRIDE_NO_ONE_COLOR,
  CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
} from "@/constants/ParentColors";
import { useCustodyOverrideRequests } from "@/hooks/queries/useCustodyOverrideRequests";
import { useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useTheme } from "@/hooks/useTheme";
import { NO_ONE_ID, OTHER_PREFIX } from "@/lib/calendar/custodyDay";
import { getCustodyShares, getDayParts, type ScheduleRow } from "@/lib/calendar/custodyMonth";
import type { CustodyOverride } from "@/lib/calendar/types";
import {
  formatLocalDateKey,
  getDaysInMonth,
  getIsoWeekNumber,
  parseLocalDateInput,
} from "@/lib/calendar/utils";
import { getHolidayForDate } from "@/lib/holidays";
import { getLocale, useLanguage } from "@/lib/i18n";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import type { WeekGuardian } from "./CustodyWeek";
import { WaitingLegend } from "./CalendarParts";
import { WEEK_NUMBER_WIDTH } from "./MonthStrip";
import { waitingDayStyle } from "./waitingDay";

const NO_OVERRIDES: CustodyOverride[] = [];
const DAY_HEIGHT = 44;
/** Set, not shared out, so days without a box keep the columns in line. */
const DAY_WIDTH = `${100 / 7}%` as const;
const BADGE_SIZE = 13;

/**
 * Who has the child, a month at a time, and how the time is shared. Drawn like
 * the calendar: a line and a light fill in the colour of whoever has the day, and
 * the same mark on handover days. Follows what is being changed in the form.
 */
export function CustodyMonth({
  userId,
  childId = "",
  guardians,
  schedules,
  startsOn,
  onPressDay,
}: {
  userId: string | undefined;
  /** Left out for a child that is not saved yet. */
  childId?: string;
  /** Names as they are shown, with "You" for the person looking. */
  guardians: readonly WeekGuardian[];
  schedules: readonly ScheduleRow[];
  /** When a schedule that goes by turns starts, as YYYY-MM-DD. */
  startsOn?: string;
  onPressDay?: (date: Date, change: CustodyOverride | undefined) => void;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const [month, setMonth] = useState(() => new Date());
  const { data } = useFamilyCalendar(userId, undefined, month);
  const overrides = data?.overrides ?? NO_OVERRIDES;
  const requests = useCustodyOverrideRequests(childId ? [childId] : []).data;
  const isWaiting = (date: Date) =>
    !!requests?.some((request) => request.date.slice(0, 10) === formatLocalDateKey(date));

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
  const anyWaiting = weeks.flat().some((day) => day && isWaiting(day.date));
  const anyHandover = weeks.flat().some((day) => day && day.parts.length > 1);

  const handoverMark = (
    <View
      style={{
        width: BADGE_SIZE,
        height: BADGE_SIZE,
        borderRadius: 7,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.primary,
      }}
    >
      <Ionicons name="swap-horizontal" size={10} color={colors.onPrimary} />
    </View>
  );

  const renderDay = (day: (typeof weeks)[number][number], column: number) => {
    if (!day) return <View key={column} style={{ width: DAY_WIDTH }} />;
    const { date, parts } = day;
    // Always side by side, whoever had the child first to the left.
    const people = [...new Set(parts.flat())].map(personFor);
    const isHandover = parts.length > 1;
    const waits = isWaiting(date);
    const key = formatLocalDateKey(date);
    return (
      <View key={column} style={{ width: DAY_WIDTH, height: DAY_HEIGHT, padding: 2 }}>
        <Pressable
          disabled={!onPressDay}
          accessibilityRole={onPressDay ? "button" : "text"}
          accessibilityLabel={[
            date.toLocaleDateString(getLocale(), {
              weekday: "long",
              day: "numeric",
              month: "long",
            }),
            isHandover ? t("calendar.handover") : null,
            parts.map((part) => part.map((id) => personFor(id).name).join(", ")).join(" → ") ||
              t("custody.noOneScheduled"),
            waits ? t("calendar.waitingTitle") : null,
          ]
            .filter(Boolean)
            .join(", ")}
          accessibilityHint={onPressDay ? t("custody.tapDayToChange") : undefined}
          onPress={() =>
            onPressDay?.(
              date,
              overrides.find((item) => item.child_id === childId && item.date.slice(0, 10) === key),
            )
          }
          style={({ pressed }) => ({
            flex: 1,
            borderRadius: 10,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "flex-end",
            paddingBottom: 6,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              flexDirection: "row",
              borderRadius: 10,
              overflow: "hidden",
              ...(waits ? waitingDayStyle(colors.warning) : null),
            }}
          >
            {people.map(({ color }, part) => (
              <View key={part} style={{ flex: 1, backgroundColor: waits ? undefined : `${color}40` }}>
                <View style={{ height: 3, backgroundColor: color }} />
              </View>
            ))}
          </View>
          {isHandover ? (
            <View pointerEvents="none" style={{ position: "absolute", top: 5, right: 1 }}>
              {handoverMark}
            </View>
          ) : null}
          <AppText
            variant="footnote"
            weight={key === today ? "700" : "500"}
            maxFontSizeMultiplier={1.2}
            style={{
              color: date.getDay() === 0 || getHolidayForDate(date) ? colors.danger : colors.ink,
            }}
          >
            {date.getDate()}
          </AppText>
          {/* On top, so the box stays as wide as the others. */}
          {key === today ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                borderRadius: 10,
                borderWidth: 1.5,
                borderColor: colors.primary,
              }}
            />
          ) : null}
        </Pressable>
      </View>
    );
  };

  return (
    <View
      style={{
        gap: spacing.sm,
        marginBottom: spacing.xl,
        padding: spacing.sm,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label={t("date.prevMonth")} onPress={() => move(-1)} />
        <AppText variant="subhead" align="center" accessibilityRole="header" style={{ flex: 1 }}>
          {title.charAt(0).toUpperCase() + title.slice(1)}
        </AppText>
        <IconButton icon="chevron-forward" label={t("date.nextMonth")} onPress={() => move(1)} />
      </View>

      <View>
        <View style={{ flexDirection: "row", marginBottom: 4 }}>
          <View style={{ width: WEEK_NUMBER_WIDTH, alignItems: "center" }}>
            <AppText variant="caption" tone="muted">
              {t("calendar.weekShort")}
            </AppText>
          </View>
          {Array.from({ length: 7 }, (_, day) => (
            <AppText
              key={day}
              variant="caption"
              tone="muted"
              align="center"
              numberOfLines={1}
              style={{ flex: 1 }}
            >
              {/* 1 January 2024 was a Monday. */}
              {new Date(2024, 0, 1 + day).toLocaleDateString(getLocale(), { weekday: "short" })}
            </AppText>
          ))}
        </View>
        {weeks.map((week, index) => {
          const first = week.find(Boolean);
          return (
            <View key={index} style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ width: WEEK_NUMBER_WIDTH, alignItems: "center" }}>
                <AppText variant="caption" tone="muted">
                  {first ? getIsoWeekNumber(first.date) : null}
                </AppText>
              </View>
              <View style={{ flex: 1, flexDirection: "row" }}>{week.map(renderDay)}</View>
            </View>
          );
        })}
      </View>

      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: spacing.md,
          paddingHorizontal: spacing.sm,
        }}
      >
        {shown.map((id) => {
          const { name, color } = personFor(id);
          const percent = percentOf(id);
          return (
            <View key={id} accessible style={{ flexGrow: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: color }} />
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  {name}
                </AppText>
              </View>
              {percent ? <AppText variant="headline">{`${percent} %`}</AppText> : null}
            </View>
          );
        })}
        {anyHandover ? (
          <View style={{ flexDirection: "row", gap: 5 }}>
            {handoverMark}
            <AppText variant="caption" tone="secondary">
              {t("calendar.handover")}
            </AppText>
          </View>
        ) : null}
        {anyWaiting ? <WaitingLegend /> : null}
      </View>
      {shares.length > 0 || onPressDay ? (
        <AppText variant="caption" tone="secondary" style={{ paddingHorizontal: spacing.sm }}>
          {[shares.length > 0 && t("custody.shareHint"), onPressDay && t("custody.tapDayToChange")]
            .filter(Boolean)
            .join("\n")}
        </AppText>
      ) : null}
    </View>
  );
}
