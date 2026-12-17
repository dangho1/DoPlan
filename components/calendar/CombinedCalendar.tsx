import { ActivityApprovals } from "@/components/calendar/ActivityApprovals";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useTheme } from "@/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, Chip, EmptyState, Field, IconButton, ScreenHeader, Sheet } from "@/components/ui";
import { useRouter } from "expo-router";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  useCustodyOverrideRequests,
  useOverrideRequestActions,
} from "@/hooks/queries/useCustodyOverrideRequests";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useFamilySearch } from "@/hooks/queries/useTodayFamily";
import { ChildCalendarSheets, type ChildCalendarMode } from "@/components/calendar/ChildCalendarSheets";
import { OverrideRequestCard } from "@/components/calendar/OverrideRequestCard";
import {
  applyOverrideToSpans,
  getOverrideAssignee,
  getOverrideSpans,
  requestsAwaitingMe,
  requestsSentByMe,
  type OwnedSpan,
} from "@/lib/calendar/custodyRequests";
import {
  CUSTODY_OVERRIDE_NO_ONE_COLOR,
  CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
} from "@/constants/ParentColors";
import { EMPTY_CALENDAR, useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useLanguage } from "@/lib/i18n";
import { getHolidayForDate } from "@/lib/holidays";
import { parseBirthDate } from "@/lib/dateUtils";
import { indexOccurrenceExceptions, resolveOccurrence } from "@/lib/calendar/exceptions";
import { activityOccursOnDate, formatLocalDateKey, getDayOfWeekMondayIndex, getDaysInMonth, getIsoWeekNumber, getWeekPatternForDate, parseLocalDateInput, parseMinutes } from "@/lib/calendar/utils";

type CombinedEvent = {
  id: string;
  childId: string;
  childName: string;
  title: string;
  startLabel: string;
  endLabel: string;
  childColor: string;
  isRecurring?: boolean;
};

type CustodyBarSegment = {
  id: string;
  userId: string;
  leftPercent: number;
  widthPercent: number;
  color: string;
  rowIndex: number;
};

interface CombinedCalendarProps {
  onBack?: () => void;
  childId?: string;
  date?: string;
  /** Opens this for `childId` as soon as the calendar has loaded. */
  openOnLoad?: ChildCalendarMode;
}

const PARENT_FALLBACK_COLORS = ["#1D3557", "#E76F51", "#2A9D8F", "#6A4C93"];
/**
 * How long a Sheet takes to slide away. iOS drops a modal that is presented
 * while another one is still being dismissed.
 */
const SHEET_DISMISS_MS = 600;

type CalendarSheet = "menu" | "search" | { pickChildFor: ChildCalendarMode };
type CalendarAction = { key: number; mode: ChildCalendarMode; child: { id: string; name: string }; date: Date };

export default function CombinedCalendar({ onBack, childId, date, openOnLoad }: CombinedCalendarProps) {
  const { colors, spacing, radius } = useTheme();
  const { language, t } = useLanguage();
  const locale = language === "sv" ? "sv-SE" : "en-GB";
  const dayNames = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "short" }).format(
      new Date(2024, 0, 1 + index),
    ),
  );
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();

  const router = useRouter();
  const { data: user } = useCurrentUser();
  const [initialDate] = useState(() => parseLocalDateInput(date ?? "") ?? new Date());
  const [currentMonth, setCurrentMonth] = useState(initialDate);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [hiddenChildIds, setHiddenChildIds] = useState<Set<string>>(() => new Set());
  const [sheet, setSheet] = useState<CalendarSheet>("menu");
  const [sheetVisible, setSheetVisible] = useState(false);
  const [action, setAction] = useState<CalendarAction | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const calendar = useFamilyCalendar(user?.id, childId, currentMonth);
  const { children, events, recurringActivities, custodySchedules, guardians, overrides } =
    calendar.data ?? EMPTY_CALENDAR;
  const proposalsQuery = useCustodyScheduleProposals(children.map((child) => child.id), user?.id);
  const search = useFamilySearch(
    children.map(({ id, name, color }) => ({ id, name, color })),
    searchTerm,
    false,
  );
  const requestsQuery = useCustodyOverrideRequests(children.map((child) => child.id));
  const { decide: decideRequest, cancel: cancelRequest } = useOverrideRequestActions();
  const exceptions = useMemo(
    () => indexOccurrenceExceptions(calendar.data?.exceptions),
    [calendar.data?.exceptions],
  );

  const childColorMap = useMemo(() => {
    const map: Record<string, { color: string; name: string }> = {};
    children.forEach((child) => {
      map[child.id] = {
        color: getChildCalendarColor(child.id, child.color),
        name: child.name,
      };
    });
    return map;
  }, [children]);

  const guardianColorMap = useMemo(() => {
    const map: Record<string, { color: string; name: string }> = {};
    custodySchedules.forEach((schedule) => {
      if (schedule.color && !map[schedule.user_id]) {
        map[schedule.user_id] = { color: schedule.color, name: "" };
      }
    });
    guardians.forEach((guardian, index) => {
      map[guardian.id] = {
        color: map[guardian.id]?.color || PARENT_FALLBACK_COLORS[index % PARENT_FALLBACK_COLORS.length],
        name: (guardian.name || t("child.guardian")) + (guardian.id === user?.id ? t("childSettings.you") : ""),
      };
    });
    return map;
  }, [custodySchedules, guardians, t, user?.id]);

  const { refetch } = calendar;
  useFocusEffect(useCallback(() => {
    void refetch();
  }, [refetch]));


  const getCombinedEventsForDate = (date: Date): CombinedEvent[] => {
    const dateKey = formatLocalDateKey(date);

    const regular = events
      .filter(
        (event) =>
          !hiddenChildIds.has(event.child_id) &&
          formatLocalDateKey(new Date(event.start_time)) === dateKey,
      )
      .map((event) => {
        const meta = childColorMap[event.child_id];
        return {
          id: event.id,
          childId: event.child_id,
          childName: meta?.name || t("child.unknown"),
          childColor: meta?.color || colors.primary,
          title: event.activity_name,
          startLabel: new Date(event.start_time).toTimeString().slice(0, 5),
          endLabel: new Date(event.end_time).toTimeString().slice(0, 5),
        };
      });

    const recurring = recurringActivities
      .filter(
        (activity) =>
          !hiddenChildIds.has(activity.child_id) &&
          activityOccursOnDate(activity, date),
      )
      .flatMap((activity): CombinedEvent[] => {
        // A weekly activity cancelled (or changed) for this date only.
        const occurrence = resolveOccurrence(
          activity.id,
          dateKey,
          {
            name: activity.activity_name,
            start: activity.start_time.slice(0, 5),
            end: activity.end_time.slice(0, 5),
          },
          exceptions,
        );
        if (!occurrence) return [];

        const meta = childColorMap[activity.child_id];
        return [
          {
            id: `rec-${activity.id}-${dateKey}`,
            childId: activity.child_id,
            childName: meta?.name || t("child.unknown"),
            childColor: meta?.color || activity.color || colors.primary,
            title: occurrence.name,
            startLabel: occurrence.start,
            endLabel: occurrence.end,
            isRecurring: true,
          },
        ];
      });

    return [...regular, ...recurring].sort((a, b) => a.startLabel.localeCompare(b.startLabel));
  };

  const getChildrenWithEventsOnDate = (date: Date) =>
    Array.from(new Set(getCombinedEventsForDate(date).map((event) => event.childId)));

  // Synthetic "owners" for overrides that hand the child to someone who is not
  // a guardian in the app, or to no one.
  const NO_ONE_ID = "override:no-one";
  const OTHER_PREFIX = "override:label:";

  const custodyOwner = (userId: string) => {
    if (userId === NO_ONE_ID) {
      const label = t("custody.noOne");
      return { name: label.charAt(0).toUpperCase() + label.slice(1), color: CUSTODY_OVERRIDE_NO_ONE_COLOR };
    }
    if (userId.startsWith(OTHER_PREFIX)) {
      return { name: userId.slice(OTHER_PREFIX.length), color: CUSTODY_OVERRIDE_THIRD_PARTY_COLOR };
    }
    return {
      name: guardianColorMap[userId]?.name || t("child.guardian"),
      color: guardianColorMap[userId]?.color || colors.primary,
    };
  };

  const getCustodyBarSegmentsForDate = (date: Date): CustodyBarSegment[] => {
    const dateKey = formatLocalDateKey(date);
    const dayOfWeek = getDayOfWeekMondayIndex(date);
    const weekPattern = getWeekPatternForDate(date);
    // Weekly schedule spans per child, so a one-off override can take over
    // just the child it belongs to.
    const spansByChild = new Map<string, OwnedSpan[]>();
    const addSpan = (childId: string, span: OwnedSpan) => {
      spansByChild.set(childId, [...(spansByChild.get(childId) ?? []), span]);
    };

    custodySchedules.forEach((schedule) => {
      if (hiddenChildIds.has(schedule.child_id) || !schedule.days_of_week.includes(dayOfWeek)) return;
      const scheduleWeekPattern = schedule.week_pattern || "all";
      if (scheduleWeekPattern !== "all" && scheduleWeekPattern !== weekPattern) return;

      const add = (startMinutes: number, endMinutes: number) =>
        addSpan(schedule.child_id, { startMinutes, endMinutes, userId: schedule.user_id });

      const dayRange = (schedule.day_time_ranges || {})[dayOfWeek];
      if (!dayRange?.start || !dayRange?.end) {
        add(0, 24 * 60);
        return;
      }

      const startMinutes = parseMinutes(dayRange.start);
      const endMinutes = parseMinutes(dayRange.end);
      if (startMinutes === null || endMinutes === null || startMinutes === endMinutes) {
        add(0, 24 * 60);
        return;
      }
      if (endMinutes > startMinutes) {
        add(startMinutes, endMinutes);
        return;
      }
      add(0, endMinutes);
      add(startMinutes, 24 * 60);
    });

    // Approved one-off changes win inside their window (DOP-139).
    overrides
      .filter((override) => override.date.slice(0, 10) === dateKey && !hiddenChildIds.has(override.child_id))
      .forEach((override) => {
        const assignee = getOverrideAssignee(override, (id) => guardianColorMap[id]?.name);
        const ownerId =
          assignee.kind === "parent"
            ? assignee.userId
            : assignee.kind === "other"
              ? `${OTHER_PREFIX}${assignee.name}`
              : NO_ONE_ID;
        spansByChild.set(
          override.child_id,
          applyOverrideToSpans(spansByChild.get(override.child_id) ?? [], getOverrideSpans(override), ownerId),
        );
      });

    const rawSegments = Array.from(spansByChild.values()).flat();

    const deduped = Array.from(
      new Map(
        rawSegments.map((segment) => [
          `${segment.userId}-${segment.startMinutes}-${segment.endMinutes}`,
          segment,
        ]),
      ).values(),
    );

    return deduped.map((segment, index) => ({
      id: `${segment.userId}-${segment.startMinutes}-${segment.endMinutes}-${index}`,
      userId: segment.userId,
      leftPercent: (segment.startMinutes / (24 * 60)) * 100,
      widthPercent: Math.max(1, ((segment.endMinutes - segment.startMinutes) / (24 * 60)) * 100),
      color: custodyOwner(segment.userId).color,
      rowIndex: index,
    }));
  };

  const getGuardiansWithCustodyForDate = (date: Date) => {
    const seen = new Set<string>();
    const result: { userId: string; name: string; color: string }[] = [];
    getCustodyBarSegmentsForDate(date).forEach((segment) => {
      if (seen.has(segment.userId)) return;
      seen.add(segment.userId);
      result.push({
        userId: segment.userId,
        name: custodyOwner(segment.userId).name,
        color: segment.color,
      });
    });
    return result;
  };

  // Children whose birthday (month/day, any year) falls on `date`.
  const getBirthdaysForDate = (date: Date): string[] =>
    children
      .filter((child) => {
        if (hiddenChildIds.has(child.id)) return false;
        const dob = parseBirthDate(child.date_of_birth);
        if (!dob) return false;
        return (
          dob.getMonth() === date.getMonth() && dob.getDate() === date.getDate()
        );
      })
      .map((child) => child.name);

  const dayCells = getDaysInMonth(currentMonth);
  const weeks = Array.from({ length: 6 }, (_, index) => dayCells.slice(index * 7, index * 7 + 7));
  const selectedEvents = getCombinedEventsForDate(selectedDate);
  const selectedCustody = getGuardiansWithCustodyForDate(selectedDate);
  const selectedBirthdays = getBirthdaysForDate(selectedDate);
  const visibleCount = children.filter((child) => !hiddenChildIds.has(child.id)).length;
  const toggleChild = (childId: string) => {
    setHiddenChildIds((previous) => {
      const next = new Set(previous);
      if (next.has(childId)) next.delete(childId);
      else next.add(childId);
      return next;
    });
  };

  const goToMonth = (offset: number) => {
    const nextMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1);
    setCurrentMonth(nextMonth);
    setSelectedDate(nextMonth);
  };

  const openAction = (mode: ChildCalendarMode, child: { id: string; name: string }) =>
    setAction((previous) => ({
      key: (previous?.key ?? 0) + 1,
      mode,
      child,
      date: selectedDate,
    }));

  const openSheet = (next: CalendarSheet) => {
    setSheet(next);
    setSheetVisible(true);
  };

  const closeSheetThen = (next: () => void) => {
    setSheetVisible(false);
    setTimeout(next, SHEET_DISMISS_MS);
  };

  const selectAction = (mode: ChildCalendarMode) => {
    if (children.length > 1) openSheet({ pickChildFor: mode });
    else if (sheetVisible) closeSheetThen(() => openAction(mode, children[0]));
    else openAction(mode, children[0]);
  };

  const [openOnLoadHandled, setOpenOnLoadHandled] = useState(false);
  useEffect(() => {
    if (!openOnLoad || openOnLoadHandled || children.length !== 1) return;
    setOpenOnLoadHandled(true);
    openAction(openOnLoad, children[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, openOnLoad, openOnLoadHandled]);

  const holiday = getHolidayForDate(selectedDate);

  const pendingRequests = (requestsQuery.data ?? []).filter(
    (request) => !hiddenChildIds.has(request.child_id),
  );
  const incomingRequests = requestsAwaitingMe(pendingRequests, user?.id);
  const outgoingRequests = requestsSentByMe(pendingRequests, user?.id);
  const requestActionsBusy = decideRequest.isPending || cancelRequest.isPending;
  const guardianName = (userId: string) => guardianColorMap[userId]?.name;
  const requestFailed = () => Alert.alert(t("custody.requestFailed"));

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          title={childId && children[0] ? children[0].name : t("calendar.family")}
          subtitle={
            childId
              ? t("tab.calendar")
              : children.length <= 1
                ? t("calendar.countOne", { visible: String(visibleCount) })
                : t("calendar.count", {
                    visible: String(visibleCount),
                    total: String(children.length),
                  })
          }
          showBack={!!onBack}
          onBack={onBack}
          large
          right={
            <>
            {children.length > 0 ? (
              <IconButton
                icon="ellipsis-horizontal"
                label={t("calendar.more")}
                onPress={() => openSheet("menu")}
              />
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("home.today")}
              onPress={() => {
                const today = new Date();
                setCurrentMonth(today);
                setSelectedDate(today);
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                alignSelf: "center",
                backgroundColor: colors.primarySoft,
              }}
            >
              <AppText variant="caption" tone="primary">
                {t("home.today")}
              </AppText>
            </Pressable>
            </>
          }
        />
      </View>

      {calendar.isPending ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : calendar.isError && !calendar.data ? (
        <EmptyState
          icon="alert-circle-outline"
          title={t("calendar.loadError")}
          message={t("calendar.retryHint")}
          actionLabel={t("calendar.retry")}
          onAction={() => void refetch()}
        />
      ) : childId && children.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={t("calendar.loadError")}
        />
      ) : (
        <>
          <View style={{ paddingHorizontal: spacing.xl }}>
            <View
              onTouchStart={(event) => {
                const { pageX, pageY } = event.nativeEvent;
                touchStart.current = { x: pageX, y: pageY };
              }}
              onTouchEnd={(event) => {
                const start = touchStart.current;
                touchStart.current = null;
                if (!start) return;
                const dx = event.nativeEvent.pageX - start.x;
                const dy = event.nativeEvent.pageY - start.y;
                if (childId && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
                  goToMonth(dx > 0 ? -1 : 1);
                } else if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) {
                  goToMonth(dy > 0 ? -1 : 1);
                }
              }}
              onTouchCancel={() => { touchStart.current = null; }}
              style={{
                backgroundColor: colors.surface,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.line,
                padding: spacing.md,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: spacing.sm,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("date.prevMonth")}
                  onPress={() => goToMonth(-1)}
                  hitSlop={8}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="chevron-back" size={20} color={colors.ink} />
                </Pressable>
                <AppText variant="subhead">
                  {currentMonth.toLocaleDateString(locale, { month: "long", year: "numeric" })}
                </AppText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("date.nextMonth")}
                  onPress={() => goToMonth(1)}
                  hitSlop={8}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="chevron-forward" size={20} color={colors.ink} />
                </Pressable>
              </View>

              <View style={{ flexDirection: "row", marginBottom: 4 }}>
                <View style={{ width: 26, alignItems: "center" }}>
                  <AppText variant="caption" tone="muted">{t("calendar.weekShort")}</AppText>
                </View>
                {dayNames.map((day, index) => (
                  <View key={`${day}-${index}`} style={{ flex: 1, alignItems: "center" }}>
                    <AppText variant="caption" tone="muted">
                      {new Date(2026, 0, index + 5).toLocaleDateString(locale, { weekday: "short" })}
                    </AppText>
                  </View>
                ))}
              </View>

              {weeks.map((week) => (
                <View key={formatLocalDateKey(week[0].date)} style={{ flexDirection: "row" }}>
                  <View style={{ width: 26, alignItems: "center", justifyContent: "center" }}>
                    <AppText variant="caption" tone="muted">{getIsoWeekNumber(week[0].date)}</AppText>
                  </View>
                  {week.map(({ date: day, isCurrentMonth }) => {
                    if (!isCurrentMonth) {
                      return <View key={formatLocalDateKey(day)} style={{ flex: 1, height: 46 }} />;
                    }

                  const dateKey = formatLocalDateKey(day);
                  const isSelected = formatLocalDateKey(selectedDate) === dateKey;
                  const isToday = formatLocalDateKey(new Date()) === dateKey;
                  const childIds = getChildrenWithEventsOnDate(day);
                  const custody = getCustodyBarSegmentsForDate(day);
                  const birthdays = getBirthdaysForDate(day);

                  return (
                    <View key={dateKey} style={{ flex: 1, height: 46, padding: 2 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={[
                          day.toLocaleDateString(locale, { dateStyle: "full" }),
                          getHolidayForDate(day),
                        ].filter(Boolean).join(", ")}
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => setSelectedDate(day)}
                        style={{
                          flex: 1,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 10,
                          backgroundColor: isSelected ? colors.primary : "transparent",
                          borderWidth: isToday && !isSelected ? 1.5 : 0,
                          borderColor: colors.primary,
                          overflow: "hidden",
                        }}
                      >
                        {custody.length > 0 ? (
                          <View
                            pointerEvents="none"
                            style={{
                              position: "absolute",
                              top: 0,
                              left: 0,
                              right: 0,
                              height: 3,
                              flexDirection: "row",
                            }}
                          >
                            {custody.slice(0, 4).map((segment) => (
                              <View
                                key={segment.id}
                                style={{
                                  width: `${segment.widthPercent}%`,
                                  marginLeft: segment === custody[0] ? `${segment.leftPercent}%` : undefined,
                                  backgroundColor: segment.color,
                                }}
                              />
                            ))}
                          </View>
                        ) : null}

                        {birthdays.length > 0 ? (
                          <View
                            pointerEvents="none"
                            style={{ position: "absolute", top: 5, right: 3 }}
                          >
                            <AppText style={{ fontSize: 9, lineHeight: 11 }}>🎂</AppText>
                          </View>
                        ) : null}

                        <AppText
                          variant="caption"
                          weight={isSelected || isToday ? "700" : "500"}
                          style={{
                            color: isSelected ? colors.onPrimary
                              : day.getDay() === 0 || getHolidayForDate(day) ? colors.danger : colors.ink,
                          }}
                        >
                          {day.getDate()}
                        </AppText>

                        <View style={{ flexDirection: "row", gap: 2, height: 5, marginTop: 2 }}>
                          {childIds.slice(0, 3).map((childId) => (
                            <View
                              key={`${dateKey}-${childId}`}
                              style={{
                                width: 4,
                                height: 4,
                                borderRadius: 2,
                                backgroundColor: isSelected
                                  ? colors.onPrimary
                                  : childColorMap[childId]?.color || colors.primary,
                              }}
                            />
                          ))}
                        </View>
                      </Pressable>
                    </View>
                  );
                  })}
                </View>
              ))}
            </View>
          </View>

          {!childId && children.length > 0 ? <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0, marginTop: spacing.md }}
            contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.sm }}
          >
            {children.map((child) => {
              const isVisible = !hiddenChildIds.has(child.id);
              return (
                <Chip
                  key={child.id}
                  label={child.name}
                  selected={isVisible}
                  color={childColorMap[child.id]?.color}
                  onPress={() => toggleChild(child.id)}
                  icon={
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: childColorMap[child.id]?.color || colors.primary,
                        opacity: isVisible ? 1 : 0.4,
                      }}
                    />
                  }
                />
              );
            })}
          </ScrollView> : null}

          <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <AppText variant="subhead" style={{ flex: 1 }}>
                {selectedDate.toLocaleDateString(locale, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </AppText>
              {children.length > 0 ? (
                <>
                  <IconButton icon="time-outline" label={t("calendar.openDay")} onPress={() => selectAction("day")} />
                  <IconButton icon="calendar-outline" label={t("calendar.openWeek")} onPress={() => selectAction("week")} />
                  <IconButton icon="add" label={t("calendar.add")} onPress={() => selectAction("add")} />
                </>
              ) : null}
            </View>
            {holiday ? <AppText variant="caption" tone="danger">{holiday}</AppText> : null}

            {selectedCustody.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {selectedCustody.map((guardian) => (
                  <View
                    key={guardian.userId}
                    style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: guardian.color,
                      }}
                    />
                    <AppText variant="caption" tone="secondary">
                      {guardian.name}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : children.length > 0 ? (
              <AppText variant="caption" tone="muted" style={{ marginTop: 4 }}>
                {t("calendar.noCustody")}
              </AppText>
            ) : null}

            {selectedBirthdays.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {selectedBirthdays.map((name) => (
                  <View
                    key={name}
                    style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
                  >
                    <AppText variant="caption">🎂</AppText>
                    <AppText variant="caption" tone="secondary">
                      {t("calendar.birthday", { name })}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}

            <ScrollView
              style={{ flex: 1, marginTop: spacing.md }}
              contentContainerStyle={{ gap: spacing.sm, paddingBottom: tabBarHeight + 24 }}
              showsVerticalScrollIndicator={false}
            >
              {(proposalsQuery.data ?? [])
                .filter((proposal) => !hiddenChildIds.has(proposal.child_id))
                .map((proposal) => {
                  const child = { id: proposal.child_id, name: childColorMap[proposal.child_id]?.name ?? "" };
                  return (
                    <Pressable
                      key={proposal.id}
                      accessibilityRole="button"
                      onPress={() => openAction("custody", child)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing.sm,
                        padding: spacing.md,
                        borderRadius: radius.md,
                        borderWidth: 1,
                        borderColor: colors.primary,
                        backgroundColor: colors.primarySoft,
                      }}
                    >
                      <Ionicons name="clipboard-outline" size={20} color={colors.primary} />
                      <AppText variant="footnote" style={{ flex: 1 }}>
                        {t("calendar.proposalWaiting", { child: child.name })}
                      </AppText>
                      <AppText variant="caption" tone="primary" weight="600">
                        {t("calendar.review")}
                      </AppText>
                    </Pressable>
                  );
                })}
              <ActivityApprovals
                events={events.filter(item => !hiddenChildIds.has(item.child_id))}
                series={recurringActivities.filter(item => !hiddenChildIds.has(item.child_id))}
                childNames={Object.fromEntries(children.map(child => [child.id, child.name]))}
              />
              {incomingRequests.length + outgoingRequests.length > 0 ? (
                <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
                  <AppText variant="footnote" weight="600" tone="secondary">
                    {t("custody.requestsHeading")}
                  </AppText>
                  {incomingRequests.map((request) => (
                    <OverrideRequestCard
                      key={request.id}
                      request={request}
                      mode="incoming"
                      childName={childColorMap[request.child_id]?.name ?? ""}
                      requesterName={(request.requested_by && guardianName(request.requested_by)) || t("child.guardian")}
                      nameOf={guardianName}
                      busy={requestActionsBusy}
                      onApprove={() =>
                        decideRequest.mutate({ id: request.id, decision: "approved" }, { onError: requestFailed })
                      }
                      onDecline={() =>
                        decideRequest.mutate({ id: request.id, decision: "rejected" }, { onError: requestFailed })
                      }
                    />
                  ))}
                  {outgoingRequests.map((request) => (
                    <OverrideRequestCard
                      key={request.id}
                      request={request}
                      mode="outgoing"
                      childName={childColorMap[request.child_id]?.name ?? ""}
                      requesterName=""
                      nameOf={guardianName}
                      busy={requestActionsBusy}
                      onWithdraw={() => cancelRequest.mutate(request.id, { onError: requestFailed })}
                    />
                  ))}
                </View>
              ) : null}
              {selectedEvents.length === 0 ? (
                <View style={{ paddingVertical: spacing.xl, alignItems: "center" }}>
                  <AppText variant="callout" tone="secondary">
                    {children.length === 0 ? t("calendar.addChildHint") : t("home.nothingScheduled")}
                  </AppText>
                </View>
              ) : (
                selectedEvents.map((event) => (
                  <Pressable
                    key={event.id}
                    accessibilityRole="button"
                    onPress={() => openAction("day", { id: event.childId, name: event.childName })}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: spacing.md,
                      backgroundColor: colors.surface,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: colors.line,
                      padding: spacing.md,
                    }}
                  >
                    <View
                      style={{
                        width: 4,
                        alignSelf: "stretch",
                        borderRadius: 2,
                        backgroundColor: event.childColor,
                      }}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
                        <AppText variant="callout" weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>
                          {event.title}
                        </AppText>
                        <AppText
                          variant="caption"
                          weight="600"
                          numberOfLines={1}
                          style={{ color: event.childColor }}
                        >
                          {event.childName}
                        </AppText>
                      </View>
                      <AppText variant="caption" tone="secondary">
                        {event.startLabel}–{event.endLabel}
                        {event.isRecurring ? ` · ${t("calendar.repeats")}` : ""}
                      </AppText>
                    </View>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </>
      )}

      <Sheet
        visible={sheetVisible}
        title={t(
          sheet === "menu" ? "tab.calendar" : sheet === "search" ? "calendar.search" : "calendar.chooseChild",
        )}
        onClose={() => setSheetVisible(false)}
        contentStyle={{ gap: spacing.sm }}
      >
        {sheet === "menu" ? (
          <>
            <Button
              label={t("calendar.search")}
              icon="search-outline"
              variant="secondary"
              onPress={() => {
                setSearchTerm("");
                setSheet("search");
              }}
            />
            <Button
              label={t("calendar.custodyTitle")}
              icon="people-outline"
              variant="secondary"
              onPress={() => selectAction("custody")}
            />
            <Button
              label={t("calendar.import")}
              icon="download-outline"
              variant="secondary"
              onPress={() => selectAction("import")}
            />
          </>
        ) : sheet === "search" ? (
          <>
            <Field
              label=""
              value={searchTerm}
              onChangeText={setSearchTerm}
              placeholder={t("home.searchHint")}
              icon="search-outline"
              autoCapitalize="none"
              autoFocus
              containerStyle={{ marginBottom: 0 }}
            />
            {search.data?.events.map((event) => (
              <Pressable
                key={event.id}
                accessibilityRole="button"
                onPress={() => {
                  const day = new Date(event.startTime);
                  setSelectedDate(day);
                  setCurrentMonth(day);
                  setSheetVisible(false);
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm }}
              >
                <Ionicons name={event.recurring ? "repeat-outline" : "calendar-outline"} size={18} color={colors.primary} />
                <AppText variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                  {event.name}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {event.childName} · {new Date(event.startTime).toLocaleDateString(locale)}
                </AppText>
              </Pressable>
            ))}
            {search.data?.contacts.map((contact) => (
              <Pressable
                key={`contact-${contact.id}`}
                accessibilityRole="button"
                onPress={() => {
                  setSheetVisible(false);
                  router.push({
                    pathname: "/child/contacts",
                    params: { childId: contact.childId, childName: contact.childName },
                  });
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm }}
              >
                <Ionicons name="people-outline" size={18} color={colors.primary} />
                <AppText variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                  {contact.name}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {contact.role}
                </AppText>
              </Pressable>
            ))}
            {search.message ? (
              <AppText variant="footnote" tone="secondary">{t(search.message)}</AppText>
            ) : null}
          </>
        ) : (
          children.map((child) => (
            <Button
              key={child.id}
              label={child.name}
              variant="secondary"
              onPress={() => closeSheetThen(() => openAction(sheet.pickChildFor, child))}
            />
          ))
        )}
      </Sheet>

      {action ? (
        <ChildCalendarSheets
          key={action.key}
          childId={action.child.id}
          childName={action.child.name}
          initialDate={action.date}
          mode={action.mode}
        />
      ) : null}
    </View>
  );
}
