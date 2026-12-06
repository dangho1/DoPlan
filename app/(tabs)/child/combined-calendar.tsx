import { CHILD_COLOR_SWATCHES } from "@/constants/ChildColors";
import { useTheme } from "@/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Chip, EmptyState, ScreenHeader } from "../../../components/ui";
import { supabase } from "@/lib/supabase";
import type { DayTimeRange, WeekPattern } from "@/lib/calendar/types";
import { getDayOfWeekMondayIndex, getWeekPatternForDate, parseMinutes } from "@/lib/calendar/utils";

type ChildInfo = {
  id: string;
  name: string;
  color: string | null;
  date_of_birth: string | null;
};

type CalendarEventRow = {
  id: string;
  child_id: string;
  activity_name: string;
  start_time: string;
  end_time: string;
};

type RecurringActivityRow = {
  id: string;
  child_id: string;
  activity_name: string;
  days_of_week: number[];
  start_time: string;
  end_time: string;
  color?: string | null;
};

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

type CustodyScheduleRow = {
  id: string;
  child_id: string;
  days_of_week: number[];
  color: string;
  user_id: string;
  day_time_ranges: Record<number, DayTimeRange>;
  week_pattern: WeekPattern;
};

type GuardianInfo = { id: string; name: string };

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
}

const PARENT_FALLBACK_COLORS = ["#1D3557", "#E76F51", "#2A9D8F", "#6A4C93"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const formatLocalDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getDaysInMonthGrid = (date: Date) => {
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = getDayOfWeekMondayIndex(firstDay);

  const days: (Date | null)[] = [];
  for (let i = 0; i < startOffset; i += 1) days.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) days.push(new Date(year, month, day));
  while (days.length % 7 !== 0) days.push(null);
  return days;
};

const isMissingWeekPatternColumnError = (error: unknown) => {
  if (!error || typeof error !== "object") return false;
  const message = (error as { message?: string }).message || "";
  return message.includes("week_pattern") && message.includes("schema cache");
};

export default function CombinedCalendar({ onBack }: CombinedCalendarProps) {
  const { colors, spacing, radius, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();

  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [children, setChildren] = useState<ChildInfo[]>([]);
  const [hiddenChildIds, setHiddenChildIds] = useState<Set<string>>(() => new Set());
  const [events, setEvents] = useState<CalendarEventRow[]>([]);
  const [recurringActivities, setRecurringActivities] = useState<RecurringActivityRow[]>([]);
  const [custodySchedules, setCustodySchedules] = useState<CustodyScheduleRow[]>([]);
  const [guardians, setGuardians] = useState<GuardianInfo[]>([]);

  const childColorMap = useMemo(() => {
    const map: Record<string, { color: string; name: string }> = {};
    children.forEach((child, index) => {
      map[child.id] = {
        color: child.color || CHILD_COLOR_SWATCHES[index % CHILD_COLOR_SWATCHES.length],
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
        name: guardian.name,
      };
    });
    return map;
  }, [custodySchedules, guardians]);

  const loadData = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user?.id) {
        setChildren([]);
        return;
      }

      const { data: linkData, error: linkError } = await supabase
        .from("user_children")
        .select(`child_id, children (id, name, color, date_of_birth)`)
        .eq("user_id", user.id);

      if (linkError) {
        setChildren([]);
        return;
      }

      const childRows =
        linkData
          ?.map((item) => item.children)
          .filter((child) => child !== null)
          .flat() || [];

      const dedupedChildren = Array.from(
        new Map(childRows.map((child: any) => [child.id, child])).values(),
      ) as ChildInfo[];

      setChildren(dedupedChildren);
      const childIds = dedupedChildren.map((child) => child.id);

      setHiddenChildIds((previous) => {
        const available = new Set(childIds);
        return new Set(Array.from(previous).filter((id) => available.has(id)));
      });

      if (dedupedChildren.length === 0) {
        setEvents([]);
        setRecurringActivities([]);
        setCustodySchedules([]);
        setGuardians([]);
        return;
      }

      const year = currentMonth.getFullYear();
      const month = currentMonth.getMonth();
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0, 23, 59, 59);

      const [eventsRes, recurringRes] = await Promise.all([
        supabase
          .from("calendar_events")
          .select("id, child_id, activity_name, start_time, end_time")
          .in("child_id", childIds)
          .gte("start_time", firstDay.toISOString())
          .lte("start_time", lastDay.toISOString()),
        supabase
          .from("recurring_activities")
          .select("id, child_id, activity_name, days_of_week, start_time, end_time, color")
          .in("child_id", childIds)
          .eq("is_active", true),
      ]);

      setEvents(
        (eventsRes.data || []).filter(
          (event): event is CalendarEventRow =>
            event.child_id !== null && event.activity_name !== null,
        ),
      );
      setRecurringActivities(recurringRes.data || []);

      let { data: custodyData, error: custodyError } = await supabase
        .from("custody_schedules")
        .select("id, child_id, days_of_week, color, user_id, day_time_ranges, week_pattern")
        .in("child_id", childIds);

      if (custodyError && isMissingWeekPatternColumnError(custodyError)) {
        const fallback = await supabase
          .from("custody_schedules")
          .select("id, child_id, days_of_week, color, user_id, day_time_ranges")
          .in("child_id", childIds);
        custodyData = fallback.data as typeof custodyData;
        custodyError = fallback.error;
      }

      setCustodySchedules(
        custodyError
          ? []
          : (custodyData || []).map((schedule) => ({
              ...schedule,
              day_time_ranges:
                schedule.day_time_ranges &&
                typeof schedule.day_time_ranges === "object" &&
                !Array.isArray(schedule.day_time_ranges)
                  ? (schedule.day_time_ranges as unknown as Record<number, DayTimeRange>)
                  : {},
              week_pattern: (schedule.week_pattern === "odd" || schedule.week_pattern === "even"
                ? schedule.week_pattern
                : "all") as WeekPattern,
            })),
      );

      const { data: userChildrenData } = await supabase
        .from("user_children")
        .select("user_id")
        .in("child_id", childIds);

      const guardianIds = Array.from(
        new Set((userChildrenData || []).map((row) => row.user_id)),
      );

      if (guardianIds.length === 0) {
        setGuardians([]);
        return;
      }

      const { data: profilesData } = await supabase
        .from("user_profiles")
        .select("user_id, email, display_name, first_name, last_name")
        .in("user_id", guardianIds);

      setGuardians(
        (profilesData || []).map((profile) => {
          let name =
            profile.display_name ||
            [profile.first_name, profile.last_name].filter(Boolean).join(" ") ||
            profile.email ||
            "Guardian";
          if (profile.user_id === user.id) name = `${name} (you)`;
          return { id: profile.user_id, name };
        }),
      );
    } finally {
      setLoading(false);
    }
  }, [currentMonth]);

  // Fetch on mount and whenever the tab regains focus, so a child added from
  // the Home tab shows up here without the user having to tap "Today"
  // (which used to be the only way to trigger a refetch). The first load shows
  // the spinner; later focus refreshes are silent to avoid a flash.
  const hasLoadedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      loadData(hasLoadedOnceRef.current);
      hasLoadedOnceRef.current = true;
    }, [loadData]),
  );

  const getCombinedEventsForDate = (date: Date): CombinedEvent[] => {
    const dateKey = formatLocalDateKey(date);
    const dayOfWeek = getDayOfWeekMondayIndex(date);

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
          childName: meta?.name || "Unknown child",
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
          activity.days_of_week.includes(dayOfWeek),
      )
      .map((activity) => {
        const meta = childColorMap[activity.child_id];
        return {
          id: `rec-${activity.id}-${dateKey}`,
          childId: activity.child_id,
          childName: meta?.name || "Unknown child",
          childColor: meta?.color || activity.color || colors.primary,
          title: activity.activity_name,
          startLabel: activity.start_time.slice(0, 5),
          endLabel: activity.end_time.slice(0, 5),
          isRecurring: true,
        };
      });

    return [...regular, ...recurring].sort((a, b) => a.startLabel.localeCompare(b.startLabel));
  };

  const getChildrenWithEventsOnDate = (date: Date) =>
    Array.from(new Set(getCombinedEventsForDate(date).map((event) => event.childId)));

  const getCustodyBarSegmentsForDate = (date: Date): CustodyBarSegment[] => {
    const dayOfWeek = getDayOfWeekMondayIndex(date);
    const weekPattern = getWeekPatternForDate(date);
    const rawSegments: { startMinutes: number; endMinutes: number; userId: string }[] = [];

    custodySchedules.forEach((schedule) => {
      if (!schedule.days_of_week.includes(dayOfWeek)) return;
      const scheduleWeekPattern = schedule.week_pattern || "all";
      if (scheduleWeekPattern !== "all" && scheduleWeekPattern !== weekPattern) return;

      const dayRange = (schedule.day_time_ranges || {})[dayOfWeek];
      if (!dayRange?.start || !dayRange?.end) {
        rawSegments.push({ startMinutes: 0, endMinutes: 24 * 60, userId: schedule.user_id });
        return;
      }

      const startMinutes = parseMinutes(dayRange.start);
      const endMinutes = parseMinutes(dayRange.end);
      if (startMinutes === null || endMinutes === null || startMinutes === endMinutes) {
        rawSegments.push({ startMinutes: 0, endMinutes: 24 * 60, userId: schedule.user_id });
        return;
      }
      if (endMinutes > startMinutes) {
        rawSegments.push({ startMinutes, endMinutes, userId: schedule.user_id });
        return;
      }
      rawSegments.push({ startMinutes: 0, endMinutes, userId: schedule.user_id });
      rawSegments.push({ startMinutes, endMinutes: 24 * 60, userId: schedule.user_id });
    });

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
      color: guardianColorMap[segment.userId]?.color || colors.primary,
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
        name: guardianColorMap[segment.userId]?.name || "Guardian",
        color: segment.color,
      });
    });
    return result;
  };

  // Children whose birthday (month/day, any year) falls on `date`.
  const getBirthdaysForDate = (date: Date): string[] =>
    children
      .filter((child) => {
        if (!child.date_of_birth) return false;
        const dob = new Date(child.date_of_birth);
        return (
          dob.getMonth() === date.getMonth() && dob.getDate() === date.getDate()
        );
      })
      .map((child) => child.name);

  const days = getDaysInMonthGrid(currentMonth);
  const selectedEvents = getCombinedEventsForDate(selectedDate);
  const selectedCustody = getGuardiansWithCustodyForDate(selectedDate);
  const selectedBirthdays = getBirthdaysForDate(selectedDate);
  const visibleCount = children.length - hiddenChildIds.size;
  const toggleChild = (childId: string) => {
    setHiddenChildIds((previous) => {
      const next = new Set(previous);
      if (next.has(childId)) next.delete(childId);
      else next.add(childId);
      return next;
    });
  };

  const goToMonth = (offset: number) => {
    setCurrentMonth((previous) => new Date(previous.getFullYear(), previous.getMonth() + offset, 1));
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          title="Family calendar"
          subtitle={`${visibleCount} of ${children.length} calendars`}
          showBack={!!onBack}
          onBack={onBack}
          large
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              onPress={() => {
                const today = new Date();
                setCurrentMonth(today);
                setSelectedDate(today);
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor: colors.primarySoft,
              }}
            >
              <AppText variant="caption" tone="primary">
                Today
              </AppText>
            </Pressable>
          }
        />
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : children.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No family calendars yet"
          message="Add a child from the Home tab to see their calendar here."
        />
      ) : (
        <>
          <View style={{ paddingHorizontal: spacing.xl }}>
            <View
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
                  accessibilityLabel="Previous month"
                  onPress={() => goToMonth(-1)}
                  hitSlop={8}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="chevron-back" size={20} color={colors.ink} />
                </Pressable>
                <AppText variant="subhead">
                  {MONTHS[currentMonth.getMonth()]} {currentMonth.getFullYear()}
                </AppText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next month"
                  onPress={() => goToMonth(1)}
                  hitSlop={8}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="chevron-forward" size={20} color={colors.ink} />
                </Pressable>
              </View>

              <View style={{ flexDirection: "row", marginBottom: 4 }}>
                {DAY_NAMES.map((day, index) => (
                  <View key={`${day}-${index}`} style={{ flex: 1, alignItems: "center" }}>
                    <AppText variant="caption" tone="muted">
                      {day}
                    </AppText>
                  </View>
                ))}
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {days.map((day, index) => {
                  if (!day) {
                    return <View key={`empty-${index}`} style={{ width: `${100 / 7}%`, height: 46 }} />;
                  }

                  const dateKey = formatLocalDateKey(day);
                  const isSelected = formatLocalDateKey(selectedDate) === dateKey;
                  const isToday = formatLocalDateKey(new Date()) === dateKey;
                  const childIds = getChildrenWithEventsOnDate(day);
                  const custody = getCustodyBarSegmentsForDate(day);
                  const birthdays = getBirthdaysForDate(day);

                  return (
                    <View key={dateKey} style={{ width: `${100 / 7}%`, height: 46, padding: 2 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={day.toDateString()}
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
                          style={{ color: isSelected ? colors.onPrimary : colors.ink }}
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
            </View>
          </View>

          <ScrollView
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
          </ScrollView>

          <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, flex: 1 }}>
            <AppText variant="subhead">
              {selectedDate.toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </AppText>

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
            ) : (
              <AppText variant="caption" tone="muted" style={{ marginTop: 4 }}>
                No custody set for this day
              </AppText>
            )}

            {selectedBirthdays.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {selectedBirthdays.map((name) => (
                  <View
                    key={name}
                    style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
                  >
                    <AppText variant="caption">🎂</AppText>
                    <AppText variant="caption" tone="secondary">
                      {name}'s birthday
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
              {selectedEvents.length === 0 ? (
                <View style={{ paddingVertical: spacing.xl, alignItems: "center" }}>
                  <AppText variant="callout" tone="secondary">
                    Nothing scheduled
                  </AppText>
                </View>
              ) : (
                selectedEvents.map((event) => (
                  <View
                    key={event.id}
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
                        {event.isRecurring ? " · repeats" : ""}
                      </AppText>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </>
      )}
    </View>
  );
}
