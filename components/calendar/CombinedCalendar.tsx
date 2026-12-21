import { ActivityApprovals } from "@/components/calendar/ActivityApprovals";
import { ChildCalendarSheets, type ChildCalendarMode } from "@/components/calendar/ChildCalendarSheets";
import {
  DayAgenda,
  type AgendaEvent,
  type CustodyLine,
  type HandoverLine,
} from "@/components/calendar/DayAgenda";
import { MonthPicker } from "./MonthPicker";
import { OverrideRequestCard } from "@/components/calendar/OverrideRequestCard";
import { AppText, Button, Chip, EmptyState, Field, IconButton, ScreenHeader, Segmented, Sheet } from "@/components/ui";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useOverrideRequestActions } from "@/hooks/queries/useCustodyOverrideRequests";
import { EMPTY_CALENDAR, useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useCalendarInbox } from "@/hooks/queries/useCalendarInbox";
import { useFamilySearch } from "@/hooks/queries/useTodayFamily";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import {
  describeCustodyDay,
  getCustodySlots,
  NO_ONE_ID,
  OTHER_PREFIX,
  type CustodySlot,
} from "@/lib/calendar/custodyDay";
import { indexOccurrenceExceptions, resolveOccurrence } from "@/lib/calendar/exceptions";
import {
  activityOccursOnDate,
  formatLocalDateKey,
  getDaysInMonth,
  getIsoWeekNumber,
  getShiftedDate,
  parseLocalDateInput,
  startOfWeek,
} from "@/lib/calendar/utils";
import { parseBirthDate } from "@/lib/dateUtils";
import { getHolidayForDate } from "@/lib/holidays";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, PanResponder, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface CombinedCalendarProps {
  onBack?: () => void;
  childId?: string;
  date?: string;
  /** Opens this for `childId` as soon as the calendar has loaded. */
  openOnLoad?: ChildCalendarMode;
}

type ChildRef = { id: string; name: string };
type CalendarView = "week" | "month";
type CalendarSheet = "menu" | "month" | "search" | "inbox" | { pickChildFor: ChildCalendarMode; date: Date };
type CalendarAction = {
  key: number;
  mode: ChildCalendarMode;
  /** Null when the form asks which child it is for. */
  child: ChildRef | null;
  date: Date;
  event?: AgendaEvent["source"];
};

const PARENT_FALLBACK_COLORS = ["#1D3557", "#E76F51", "#2A9D8F", "#6A4C93"];
/** The calendar reopens in the view this person used last. */
const VIEW_STORAGE_KEY = "doplan-calendar-view";
/**
 * How long a Sheet takes to slide away. iOS drops a modal that is presented
 * while another one is still being dismissed.
 */
const SHEET_DISMISS_MS = 600;
const MAX_CUSTODY_LANES = 3;

const timeLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export default function CombinedCalendar({ onBack, childId, date, openOnLoad }: CombinedCalendarProps) {
  const { colors, spacing, radius } = useTheme();
  const { language, t } = useLanguage();
  const locale = language === "sv" ? "sv-SE" : "en-GB";
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data: user } = useCurrentUser();

  const [view, setView] = useState<CalendarView | null>(null);
  const [selectedDate, setSelectedDate] = useState(
    () => parseLocalDateInput(date ?? "") ?? new Date(),
  );
  const [onlyChildId, setOnlyChildId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<CalendarSheet>("menu");
  const [sheetVisible, setSheetVisible] = useState(false);
  const [action, setAction] = useState<CalendarAction | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    AsyncStorage.getItem(VIEW_STORAGE_KEY)
      .then((stored) => setView(stored === "month" ? "month" : "week"))
      .catch(() => setView("week"));
  }, []);

  const changeView = (next: CalendarView) => {
    followSelected.current = true;
    setView(next);
    void AsyncStorage.setItem(VIEW_STORAGE_KEY, next).catch(() => undefined);
  };

  const weekStart = startOfWeek(selectedDate);
  // A month is loaded with the full weeks around it, so the month of the
  // selected day always contains the whole week being shown.
  const calendar = useFamilyCalendar(user?.id, childId, selectedDate);
  const { children, events, recurringActivities, custodySchedules, guardians, overrides } =
    calendar.data ?? EMPTY_CALENDAR;
  const childIds = children.map((child) => child.id);
  const {
    proposals,
    pendingActivities,
    incomingRequests,
    outgoingRequests,
    toAnswer,
    waitingForOthers,
  } = useCalendarInbox(childIds, user?.id);
  const { decide: decideRequest, cancel: cancelRequest } = useOverrideRequestActions();
  const search = useFamilySearch(
    children.map(({ id, name, color }) => ({ id, name, color })),
    searchTerm,
    false,
  );
  const exceptions = useMemo(
    () => indexOccurrenceExceptions(calendar.data?.exceptions),
    [calendar.data?.exceptions],
  );

  const onlyChild = children.find((child) => child.id === onlyChildId);
  const visibleChildren = onlyChild ? [onlyChild] : children;

  const childColorMap = useMemo(() => {
    const map: Record<string, { color: string; name: string }> = {};
    children.forEach((child) => {
      map[child.id] = {
        color: getChildCalendarColor(child.id, child.color),
        name: child.name.trim(),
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
        // The colour picked in the Profile tab wins over the one saved with the
        // schedule, which is only a copy from when it was made (DOP-179).
        color:
          guardian.color ||
          map[guardian.id]?.color ||
          PARENT_FALLBACK_COLORS[index % PARENT_FALLBACK_COLORS.length],
        name: guardian.name.trim() || t("child.guardian"),
      };
    });
    return map;
  }, [custodySchedules, guardians, t]);

  const { refetch } = calendar;
  useFocusEffect(useCallback(() => {
    void refetch();
  }, [refetch]));

  // --- Events ---------------------------------------------------------------

  const getEventsForDate = (day: Date): AgendaEvent[] => {
    const dateKey = formatLocalDateKey(day);
    const isVisible = (id: string) => !onlyChild || onlyChild.id === id;
    const childMeta = (id: string) => ({
      childId: id,
      childName: childColorMap[id]?.name || t("child.unknown"),
      childColor: childColorMap[id]?.color || colors.primary,
    });

    const oneOff = events
      .filter(
        (event) =>
          isVisible(event.child_id) &&
          formatLocalDateKey(new Date(event.start_time)) === dateKey,
      )
      .map((event): AgendaEvent => ({
        ...childMeta(event.child_id),
        id: event.id,
        title: event.activity_name,
        startLabel: new Date(event.start_time).toTimeString().slice(0, 5),
        endLabel: new Date(event.end_time).toTimeString().slice(0, 5),
        location: event.location,
        isRecurring: false,
        isPending: event.approval_status === "pending",
        isDeclined: event.approval_status === "declined",
        source: {
          ...event,
          location: event.location ?? undefined,
          notes: event.notes ?? undefined,
        },
      }));

    const recurring = recurringActivities
      .filter((activity) => isVisible(activity.child_id) && activityOccursOnDate(activity, day))
      .flatMap((activity): AgendaEvent[] => {
        // A repeating activity cancelled (or changed) for this date only.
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

        const id = `recurring-${activity.id}-${dateKey}`;
        return [
          {
            ...childMeta(activity.child_id),
            id,
            title: occurrence.name,
            startLabel: occurrence.start,
            endLabel: occurrence.end,
            location: activity.location,
            isRecurring: true,
            isPending: activity.approval_status === "pending",
            isDeclined: activity.approval_status === "declined",
            source: {
              id,
              child_id: activity.child_id,
              activity_name: occurrence.name,
              start_time: occurrence.start,
              end_time: occurrence.end,
              isRecurring: true,
              recurringActivityId: activity.id,
              recurrenceDate: dateKey,
            },
          },
        ];
      });

    return [...oneOff, ...recurring].sort((a, b) => a.startLabel.localeCompare(b.startLabel));
  };

  // --- Custody --------------------------------------------------------------

  const slotsFor = (id: string, day: Date) => getCustodySlots(id, day, custodySchedules, overrides);

  const ownerName = (owner: string) => {
    if (owner === user?.id) return t("custody.you");
    if (owner === NO_ONE_ID) return t("custody.noOne");
    if (owner.startsWith(OTHER_PREFIX)) return owner.slice(OTHER_PREFIX.length);
    return guardianColorMap[owner]?.name || t("child.guardian");
  };

  const joinNames = (names: string[]) =>
    names.length < 2
      ? names.join("")
      : t("custody.and", { first: names.slice(0, -1).join(", "), last: names[names.length - 1] });

  const ownerNames = (owners: string[]) =>
    joinNames([...owners].sort((a) => (a === user?.id ? -1 : 1)).map(ownerName));

  /** Children in the same situation share one line, e.g. "Both with you". */
  const getCustodyText = (day: Date): { custody: CustodyLine[]; handovers: HandoverLine[] } => {
    const yesterday = getShiftedDate(day, "prev");
    const groups = new Map<string, { names: string[]; info: NonNullable<ReturnType<typeof describeCustodyDay>> }>();
    const handoverGroups = new Map<string, { names: string[]; minute: number; owners: string[] }>();

    visibleChildren.forEach((child) => {
      const info = describeCustodyDay(slotsFor(child.id, day), slotsFor(child.id, yesterday));
      if (!info) return;
      const { handovers: childHandovers, ...line } = info;
      const key = JSON.stringify(line);
      groups.set(key, { info, names: [...(groups.get(key)?.names ?? []), child.name.trim()] });
      childHandovers.forEach((handover) => {
        const handoverKey = JSON.stringify(handover);
        handoverGroups.set(handoverKey, {
          ...handover,
          names: [...(handoverGroups.get(handoverKey)?.names ?? []), child.name.trim()],
        });
      });
    });

    const total = visibleChildren.length;
    return {
      custody: [...groups].map(([key, { names, info }]) => {
        const who = ownerNames(info.owners);
        const base =
          names.length < total
            ? t("custody.someWith", { names: joinNames(names), who })
            : total === 1
              ? t("custody.with", { who })
              : t(total === 2 ? "custody.bothWith" : "custody.allWith", { who });
        const text =
          info.from !== null && info.until !== null
            ? t("custody.between", { text: base, from: timeLabel(info.from), until: timeLabel(info.until) })
            : info.until !== null
              ? t("custody.until", { text: base, time: timeLabel(info.until) })
              : info.from !== null
                ? t("custody.from", { text: base, time: timeLabel(info.from) })
                : base;
        return {
          key,
          text,
          mine: !!user && info.owners.includes(user.id),
          changed: info.changedOvernight,
        };
      }),
      handovers: [...handoverGroups].map(([key, { names, minute, owners }]) => {
        const text = t("custody.handoverTo", { who: ownerNames(owners) });
        return {
          key,
          timeLabel: timeLabel(minute),
          text: names.length < total ? `${joinNames(names)}: ${text}` : text,
        };
      }),
    };
  };

  /**
   * The stripes of one month cell: one per child, drawn only for the hours that
   * child is with you, in the child's colour. Other guardians' days are left
   * out, which keeps the month readable with several children (DOP-190).
   */
  const getMyCustodyLanes = (day: Date): { childId: string; spans: CustodySlot[] }[] => {
    if (!user) return [];
    return visibleChildren
      .map((child) => ({
        childId: child.id,
        spans: slotsFor(child.id, day).filter((slot) => slot.owners.includes(user.id)),
      }))
      .filter((lane) => lane.spans.length > 0)
      .slice(0, MAX_CUSTODY_LANES);
  };

  // Children whose birthday (month/day, any year) falls on `day`.
  const getBirthdaysForDate = (day: Date): string[] =>
    visibleChildren
      .filter((child) => {
        const dob = parseBirthDate(child.date_of_birth);
        return !!dob && dob.getMonth() === day.getMonth() && dob.getDate() === day.getDate();
      })
      .map((child) => child.name.trim());

  // --- Moving around --------------------------------------------------------

  const weekScroll = useRef<ScrollView | null>(null);
  // The week opens at the selected day. Once the user scrolls, leave it alone.
  const followSelected = useRef(true);
  // Where each day of the shown week sits in the scroll view, so a day of the
  // same week can be scrolled to without waiting for a new layout (DOP-187).
  const dayOffsets = useRef(new Map<string, number>());

  const goToDate = (day: Date) => {
    followSelected.current = true;
    const offset = dayOffsets.current.get(formatLocalDateKey(day));
    const sameWeek = formatLocalDateKey(startOfWeek(day)) === formatLocalDateKey(weekStart);
    // A new week lays its days out again and scrolls from there.
    weekScroll.current?.scrollTo({
      y: sameWeek && offset !== undefined ? offset : 0,
      animated: sameWeek,
    });
    setSelectedDate(day);
  };

  /** Opens a month at its first day, or at today when it is this month. */
  const goToMonth = (month: Date) => {
    const today = new Date();
    const isThisMonth =
      month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
    goToDate(isThisMonth ? today : month);
  };

  const step = (direction: 1 | -1) => {
    const today = new Date();
    if (view === "month") {
      goToMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + direction, 1));
      return;
    }
    const monday = new Date(weekStart);
    monday.setDate(monday.getDate() + 7 * direction);
    const isThisWeek = formatLocalDateKey(startOfWeek(today)) === formatLocalDateKey(monday);
    goToDate(isThisWeek ? today : monday);
  };

  // Taking over the gesture also stops the press on whatever was under the
  // finger, so a swipe never opens an event.
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
      Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy) * 2,
    onPanResponderRelease: (_, { dx }) => {
      if (Math.abs(dx) > 40) step(dx > 0 ? -1 : 1);
    },
  });

  // --- Forms ----------------------------------------------------------------

  const openAction = (
    mode: ChildCalendarMode,
    options: { child?: ChildRef; date?: Date; event?: AgendaEvent["source"] } = {},
  ) =>
    setAction((previous) => ({
      key: (previous?.key ?? 0) + 1,
      mode,
      child: options.child ?? null,
      date: options.date ?? selectedDate,
      event: options.event,
    }));

  const openSheet = (next: CalendarSheet) => {
    setSheet(next);
    setSheetVisible(true);
  };

  const closeSheetThen = (next: () => void) => {
    setSheetVisible(false);
    setTimeout(next, SHEET_DISMISS_MS);
  };

  /** Opens something that concerns one child, asking which one if needed. */
  const selectAction = (mode: ChildCalendarMode, day: Date = selectedDate) => {
    if (visibleChildren.length !== 1) {
      openSheet({ pickChildFor: mode, date: day });
      return;
    }
    const open = () => openAction(mode, { child: visibleChildren[0], date: day });
    if (sheetVisible) closeSheetThen(open);
    else open();
  };

  /** These forms ask for the child themselves when several are shown. */
  const openForm = (mode: "add" | "override", day: Date = selectedDate) =>
    openAction(mode, {
      child: visibleChildren.length === 1 ? visibleChildren[0] : undefined,
      date: day,
    });

  const [openOnLoadHandled, setOpenOnLoadHandled] = useState(false);
  useEffect(() => {
    if (!openOnLoad || openOnLoadHandled || children.length !== 1) return;
    setOpenOnLoadHandled(true);
    openAction(openOnLoad, { child: children[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, openOnLoad, openOnLoadHandled]);

  // --- Waiting for an answer ------------------------------------------------

  const requestActionsBusy = decideRequest.isPending || cancelRequest.isPending;
  const guardianName = (userId: string) => guardianColorMap[userId]?.name;
  const requestFailed = () => Alert.alert(t("custody.requestFailed"));

  // --- Rendering ------------------------------------------------------------

  const renderDay = (day: Date, isWeekRow = false) => {
    const dateKey = formatLocalDateKey(day);
    const isSelected = dateKey === formatLocalDateKey(selectedDate);
    const { custody, handovers } = getCustodyText(day);

    return (
      <DayAgenda
        key={dateKey}
        date={day}
        locale={locale}
        isToday={dateKey === formatLocalDateKey(new Date())}
        showChildNames={visibleChildren.length > 1}
        events={getEventsForDate(day)}
        custody={custody}
        handovers={handovers}
        notes={[
          getHolidayForDate(day),
          ...getBirthdaysForDate(day).map((name) => `🎂 ${t("calendar.birthday", { name })}`),
        ].filter((note) => !!note) as string[]}
        onOpenDay={() => selectAction("day", day)}
        onChangeCustody={() => openForm("override", day)}
        onOpenEvent={(event) =>
          openAction("event", {
            child: { id: event.childId, name: event.childName },
            date: day,
            event: event.source,
          })
        }
        onAdd={() => openForm("add", day)}
        onLayout={
          isWeekRow
            ? ({ nativeEvent }) => {
                dayOffsets.current.set(dateKey, nativeEvent.layout.y);
                if (!isSelected || !followSelected.current) return;
                weekScroll.current?.scrollTo({ y: nativeEvent.layout.y, animated: false });
              }
            : undefined
        }
      />
    );
  };

  const renderWeek = () => (
    <ScrollView
      key="week"
      ref={weekScroll}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: 96 }}
      showsVerticalScrollIndicator={false}
      onScrollBeginDrag={() => { followSelected.current = false; }}
    >
      {Array.from({ length: 7 }, (_, index) => {
        const day = new Date(weekStart);
        day.setDate(day.getDate() + index);
        return renderDay(day, true);
      })}
    </ScrollView>
  );

  const renderMonthCell = (day: Date, isCurrentMonth: boolean) => {
    const dateKey = formatLocalDateKey(day);
    if (!isCurrentMonth) return <View key={dateKey} style={{ flex: 1, height: 48 }} />;

    const isSelected = formatLocalDateKey(selectedDate) === dateKey;
    const isToday = formatLocalDateKey(new Date()) === dateKey;
    const holiday = getHolidayForDate(day);
    const dotChildIds = [...new Set(getEventsForDate(day).map((event) => event.childId))];

    return (
      <View key={dateKey} style={{ flex: 1, height: 48, padding: 2 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[
            day.toLocaleDateString(locale, { dateStyle: "full" }),
            holiday,
            ...getCustodyText(day).custody.map((line) => line.text),
          ].filter(Boolean).join(", ")}
          accessibilityState={{ selected: isSelected }}
          onPress={() => setSelectedDate(day)}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "flex-end",
            paddingBottom: 4,
            borderRadius: 10,
            backgroundColor: isSelected ? colors.primary : "transparent",
            borderWidth: isToday && !isSelected ? 1.5 : 0,
            borderColor: colors.primary,
            overflow: "hidden",
          }}
        >
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, gap: 1 }}>
            {getMyCustodyLanes(day).map(({ childId: laneChildId, spans }) => (
              <View key={laneChildId} style={{ height: 3 }}>
                {spans.map((slot) => (
                  <View
                    key={slot.start}
                    style={{
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      left: `${slot.start / 14.4}%`,
                      width: `${(slot.end - slot.start) / 14.4}%`,
                      backgroundColor: childColorMap[laneChildId]?.color || colors.primary,
                    }}
                  />
                ))}
              </View>
            ))}
          </View>

          {getBirthdaysForDate(day).length > 0 ? (
            <View pointerEvents="none" style={{ position: "absolute", top: 11, right: 2 }}>
              <AppText style={{ fontSize: 9, lineHeight: 11 }}>🎂</AppText>
            </View>
          ) : null}

          <AppText
            variant="caption"
            weight={isSelected || isToday ? "700" : "500"}
            style={{
              color: isSelected
                ? colors.onPrimary
                : day.getDay() === 0 || holiday
                  ? colors.danger
                  : colors.ink,
            }}
          >
            {day.getDate()}
          </AppText>

          <View style={{ flexDirection: "row", gap: 2, height: 5, marginTop: 1 }}>
            {dotChildIds.slice(0, 4).map((id) => (
              <View
                key={id}
                style={{
                  width: 4,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: isSelected
                    ? colors.onPrimary
                    : childColorMap[id]?.color || colors.primary,
                }}
              />
            ))}
          </View>
        </Pressable>
      </View>
    );
  };

  const renderMonth = () => {
    const cells = getDaysInMonth(selectedDate);
    const weeks = Array.from({ length: 6 }, (_, index) => cells.slice(index * 7, index * 7 + 7))
      .filter((week) => week.some((cell) => cell.isCurrentMonth));
    const childrenWithYou = [
      ...new Set(
        cells
          .filter((cell) => cell.isCurrentMonth)
          .flatMap((cell) => getMyCustodyLanes(cell.date).map((lane) => lane.childId)),
      ),
    ];

    return (
      <ScrollView
        key="month"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.line,
            padding: spacing.md,
          }}
        >
          <View style={{ flexDirection: "row", marginBottom: 4 }}>
            <View style={{ width: 26, alignItems: "center" }}>
              <AppText variant="caption" tone="muted">{t("calendar.weekShort")}</AppText>
            </View>
            {cells.slice(0, 7).map(({ date: day }) => (
              <View key={day.getDay()} style={{ flex: 1, alignItems: "center" }}>
                <AppText variant="caption" tone="muted">
                  {day.toLocaleDateString(locale, { weekday: "short" })}
                </AppText>
              </View>
            ))}
          </View>
          {weeks.map((week) => (
            <View key={formatLocalDateKey(week[0].date)} style={{ flexDirection: "row" }}>
              <View style={{ width: 26, alignItems: "center", justifyContent: "center" }}>
                <AppText variant="caption" tone="muted">{getIsoWeekNumber(week[0].date)}</AppText>
              </View>
              {week.map((cell) => renderMonthCell(cell.date, cell.isCurrentMonth))}
            </View>
          ))}
          {childrenWithYou.length > 0 ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: spacing.md,
                marginTop: spacing.sm,
              }}
            >
              <AppText variant="caption" tone="secondary">
                {t("calendar.withYouLegend")}
              </AppText>
              {childrenWithYou.map((id) => (
                <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <View
                    style={{
                      width: 14,
                      height: 3,
                      borderRadius: 2,
                      backgroundColor: childColorMap[id]?.color || colors.primary,
                    }}
                  />
                  <AppText variant="caption" tone="secondary">
                    {childColorMap[id]?.name}
                  </AppText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        {renderDay(selectedDate)}
      </ScrollView>
    );
  };

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const shortDate = (day: Date) => day.toLocaleDateString(locale, { day: "numeric", month: "short" });
  const title =
    view === "month"
      ? selectedDate.toLocaleDateString(locale, { month: "long", year: "numeric" })
      : weekStart.getMonth() === weekEnd.getMonth()
        ? `${weekStart.getDate()}–${weekEnd.getDate()} ${weekEnd.toLocaleDateString(locale, { month: "long" })}`
        : `${shortDate(weekStart)} – ${shortDate(weekEnd)}`;
  const owner = childId && children[0] ? children[0].name : t("calendar.family");

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          title={title.charAt(0).toUpperCase() + title.slice(1)}
          subtitle={
            view === "month"
              ? owner
              : `${owner} · ${t("calendar.week")} ${getIsoWeekNumber(weekStart)}${
                  // The week title has no year, so say so once it is not this one.
                  weekEnd.getFullYear() === new Date().getFullYear() ? "" : `, ${weekEnd.getFullYear()}`
                }`
          }
          onTitlePress={() => openSheet("month")}
          titleHint={t("calendar.chooseMonth")}
          showBack={!!onBack}
          onBack={onBack}
          large={!onBack}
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
                onPress={() => goToDate(new Date())}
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

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.xs,
          paddingHorizontal: spacing.md,
          marginBottom: spacing.md,
        }}
      >
        <IconButton
          icon="chevron-back"
          label={t(view === "month" ? "date.prevMonth" : "calendar.prevWeek")}
          onPress={() => step(-1)}
        />
        <View style={{ flex: 1 }}>
          <Segmented
            compact
            options={[
              { value: "week", label: t("calendar.week") },
              { value: "month", label: t("calendar.month") },
            ]}
            value={view ?? "week"}
            onChange={changeView}
          />
        </View>
        <IconButton
          icon="chevron-forward"
          label={t(view === "month" ? "date.nextMonth" : "calendar.nextWeek")}
          onPress={() => step(1)}
        />
      </View>

      {children.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, marginBottom: spacing.md }}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.sm }}
        >
          <Chip
            label={t("calendar.allChildren")}
            selected={!onlyChild}
            onPress={() => setOnlyChildId(null)}
          />
          {children.map((child) => (
            <Chip
              key={child.id}
              label={child.name}
              selected={onlyChild?.id === child.id}
              color={childColorMap[child.id]?.color}
              onPress={() => setOnlyChildId(onlyChild?.id === child.id ? null : child.id)}
              icon={
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: childColorMap[child.id]?.color || colors.primary,
                  }}
                />
              }
            />
          ))}
        </ScrollView>
      ) : null}

      {toAnswer + waitingForOthers > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => openSheet("inbox")}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            marginHorizontal: spacing.xl,
            marginBottom: spacing.sm,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            minHeight: 40,
            borderRadius: radius.md,
            backgroundColor: toAnswer > 0 ? colors.warningSoft : colors.surfaceSunken,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons
            name={toAnswer > 0 ? "alert-circle" : "time-outline"}
            size={18}
            color={toAnswer > 0 ? colors.warning : colors.inkSecondary}
          />
          <AppText
            variant="footnote"
            weight="600"
            tone={toAnswer > 0 ? "default" : "secondary"}
            style={{ flex: 1 }}
          >
            {toAnswer > 0
              ? t(toAnswer === 1 ? "calendar.oneToAnswer" : "calendar.manyToAnswer", { count: String(toAnswer) })
              : t(waitingForOthers === 1 ? "calendar.oneWaiting" : "calendar.manyWaiting", {
                  count: String(waitingForOthers),
                })}
          </AppText>
          <Ionicons name="chevron-forward" size={16} color={colors.inkTertiary} />
        </Pressable>
      ) : null}

      {calendar.isPending || view === null ? (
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
      ) : children.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={t(childId ? "calendar.loadError" : "calendar.addChildHint")}
        />
      ) : (
        <View style={{ flex: 1 }} {...swipe.panHandlers}>
          {view === "week" ? renderWeek() : renderMonth()}
        </View>
      )}

      {children.length > 0 ? (
        <View style={{ position: "absolute", right: spacing.xl, bottom: spacing.lg }}>
          <Button label={t("calendar.add")} icon="add" onPress={() => openForm("add")} />
        </View>
      ) : null}

      <Sheet
        visible={sheetVisible}
        title={t(
          sheet === "menu"
            ? "tab.calendar"
            : sheet === "month"
              ? "calendar.chooseMonth"
              : sheet === "search"
                ? "calendar.search"
                : sheet === "inbox"
                  ? "calendar.waitingTitle"
                  : "calendar.chooseChild",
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
        ) : sheet === "month" ? (
          <MonthPicker
            key={String(sheetVisible)}
            value={selectedDate}
            locale={locale}
            onPick={(month) => {
              goToMonth(month);
              setSheetVisible(false);
            }}
          />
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
                  // Never land on a day where the filter hides what was found.
                  if (onlyChild?.id !== event.childId) setOnlyChildId(null);
                  goToDate(new Date(event.startTime));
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
        ) : sheet === "inbox" ? (
          <>
            {proposals.map((proposal) => {
              const child = {
                id: proposal.child_id,
                name: childColorMap[proposal.child_id]?.name ?? "",
              };
              return (
                <View
                  key={proposal.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.sm,
                    padding: spacing.md,
                    borderRadius: radius.md,
                    backgroundColor: colors.primarySoft,
                  }}
                >
                  <AppText variant="callout" style={{ flex: 1 }}>
                    {t("calendar.proposalWaiting", { child: child.name })}
                  </AppText>
                  <Button
                    label={t("calendar.review")}
                    size="sm"
                    onPress={() => closeSheetThen(() => openAction("custody", { child }))}
                  />
                </View>
              );
            })}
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
            <ActivityApprovals
              events={pendingActivities.events}
              series={pendingActivities.series}
              childNames={Object.fromEntries(children.map((child) => [child.id, child.name]))}
              maxHeight={null}
            />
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
            {toAnswer + waitingForOthers === 0 ? (
              <AppText variant="callout" tone="secondary">{t("calendar.nothingWaiting")}</AppText>
            ) : null}
          </>
        ) : (
          children.map((child) => (
            <Button
              key={child.id}
              label={child.name}
              variant="secondary"
              onPress={() => closeSheetThen(() => openAction(sheet.pickChildFor, { child, date: sheet.date }))}
            />
          ))
        )}
      </Sheet>

      {action ? (
        <ChildCalendarSheets
          key={action.key}
          child={action.child}
          childOptions={children}
          initialDate={action.date}
          mode={action.mode}
          event={action.event}
        />
      ) : null}
    </View>
  );
}
