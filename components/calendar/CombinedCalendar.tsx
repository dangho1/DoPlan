import { ChildCalendarSheets, type ChildCalendarMode } from "@/components/calendar/ChildCalendarSheets";
import { DayAgenda, type AgendaEvent } from "@/components/calendar/DayAgenda";
import { TodoRows } from "@/components/todos/TodoRows";
import { MonthPicker } from "./MonthPicker";
import { AppText, Button, Chip, EmptyState, Field, formatDateRange, IconButton, ScreenHeader, Sheet } from "@/components/ui";
import { EMPTY_CALENDAR, useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useOpenPhoneEvent, useWithPhoneEvents } from "@/hooks/queries/usePhoneCalendar";
import { useIsOffline } from "@/lib/network";
import { askAboutWaitingRow, useWithWaiting } from "@/hooks/queries/useOutbox";
import { useTodos } from "@/hooks/queries/useTodos";
import { useCalendarInbox } from "@/hooks/queries/useCalendarInbox";
import { useFamilySearch } from "@/hooks/queries/useTodayFamily";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import type { CustodySlot } from "@/lib/calendar/custodyDay";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import {
  formatLocalDateKey,
  getDayOfWeekMondayIndex,
  getDaysInMonth,
  getIsoWeekNumber,
  parseLocalDateInput,
} from "@/lib/calendar/utils";
import { getHolidayForDate } from "@/lib/holidays";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCalendarDays } from "@/hooks/useCalendarDays";
import { useDayDrag } from "@/hooks/useDayDrag";
import { toggleShownChild } from "@/lib/calendar/severalChildren";
import {
  countRangeDays,
  getRangeDates,
  isInRange,
  rangeBetween,
  type OverrideRange,
} from "@/lib/calendar/overrideRange";
import React, { useCallback, useEffect, useRef, useState } from "react";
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
type CalendarSheet = "menu" | "month" | "search" | { pickChildFor: ChildCalendarMode; date: Date };
type CalendarAction = {
  key: number;
  mode: ChildCalendarMode;
  /** Null when the form asks which child it is for. */
  child: ChildRef | null;
  date: Date;
  /** Several days picked in the month. */
  range?: OverrideRange;
  /** More children than `child`, already picked. */
  extraChildIds?: string[];
  /** Your own activity, for no child. */
  personal?: boolean;
  event?: AgendaEvent["source"];
};

/**
 * How long a Sheet takes to slide away. iOS drops a modal that is presented
 * while another one is still being dismissed.
 */
const SHEET_DISMISS_MS = 600;
const MAX_CUSTODY_LANES = 3;
const MONTH_ROW_HEIGHT = 48;
const WEEK_NUMBER_WIDTH = 26;

export default function CombinedCalendar({ onBack, childId, date, openOnLoad }: CombinedCalendarProps) {
  const { colors, spacing, radius } = useTheme();
  const { language, t } = useLanguage();
  const locale = language === "sv" ? "sv-SE" : "en-GB";
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data: user } = useCurrentUser();

  const [selectedDate, setSelectedDate] = useState(
    () => parseLocalDateInput(date ?? "") ?? new Date(),
  );
  // Several days picked in the month, by dragging or by tapping the first and
  // the last. `firstTapped` is the day the next tap makes a range with.
  const [pickedRange, setPickedRange] = useState<OverrideRange | null>(null);
  const [draggingDays, setDraggingDays] = useState(false);
  const firstTapped = useRef<string | null>(null);
  /** The children picked at the top; none picked shows them all. */
  const [shownChildIds, setShownChildIds] = useState<string[]>([]);
  const [sheet, setSheet] = useState<CalendarSheet>("menu");
  const [sheetVisible, setSheetVisible] = useState(false);
  const [action, setAction] = useState<CalendarAction | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const clearPickedDays = () => {
    setPickedRange(null);
    firstTapped.current = null;
  };
  const pickDays = (range: OverrideRange) => {
    const from = parseLocalDateInput(range.from);
    if (from) setSelectedDate(from);
    setPickedRange(range.from === range.to ? null : range);
  };
  const tapDay = (day: string) => {
    const first = firstTapped.current;
    const completes = !!first && first !== day;
    firstTapped.current = completes ? null : day;
    pickDays(completes ? rangeBetween(first, day) : { from: day, to: day });
  };

  const offline = useIsOffline();
  const calendar = useFamilyCalendar(user?.id, childId, selectedDate);
  // One child's calendar shows only that child, but its forms offer them all.
  const { data: allChildren } = useChildren(user?.id);
  const openPhoneEvent = useOpenPhoneEvent();
  const withWaiting = useWithWaiting(calendar.data ?? EMPTY_CALENDAR, childId);
  const data = useWithPhoneEvents(withWaiting, user?.id, selectedDate, !childId);
  const { children } = data;
  const childIds = children.map((child) => child.id);
  const { toAnswer, waitingForOthers } = useCalendarInbox(childIds, user?.id);
  const search = useFamilySearch(
    children.map(({ id, name, color }) => ({ id, name, color })),
    searchTerm,
    false,
  );
  const shownChildren = children.filter((child) => shownChildIds.includes(child.id));
  // Your own activities belong to no child, so one child's calendar has none.
  const pickedPersonal = !childId && shownChildIds.includes(PERSONAL_ID);
  const showsAll = shownChildren.length === 0 && !pickedPersonal;
  const visibleChildren = showsAll ? children : shownChildren;
  const showsPersonal = !childId && (showsAll || pickedPersonal);
  const {
    childColorMap,
    slotsFor,
    getEventsForDate,
    getCustodyText,
    getBirthdaysForDate,
    getNotesForDate,
  } = useCalendarDays(data, user?.id, visibleChildren, showsPersonal);

  const { todos } = useTodos(user?.id);
  const getTodosDueOn = (dateKey: string) =>
    todos.filter(
      (todo) =>
        todo.due_date === dateKey &&
        (todo.child_id === null
          ? showsPersonal
          : visibleChildren.some((child) => child.id === todo.child_id)),
    );

  const { refetch } = calendar;
  useFocusEffect(useCallback(() => {
    void refetch();
  }, [refetch]));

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

  // --- Moving around --------------------------------------------------------

  const goToDate = (day: Date) => {
    clearPickedDays();
    setSelectedDate(day);
  };

  /** Opens a month at its first day, or at today when it is this month. */
  const goToMonth = (month: Date) => {
    const today = new Date();
    const isThisMonth =
      month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
    goToDate(isThisMonth ? today : month);
  };

  const step = (direction: 1 | -1) =>
    goToMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + direction, 1));

  // Taking over the gesture also stops the press on whatever was under the
  // finger, so a swipe never opens an event.
  // On the days of the month a drag picks days instead.
  const touchOnDays = useRef(false);
  const swipe = PanResponder.create({
    onStartShouldSetPanResponderCapture: () => {
      // Runs before the days hear of the same touch.
      touchOnDays.current = false;
      return false;
    },
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
      !touchOnDays.current &&
      Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy) * 2,
    onPanResponderRelease: (_, { dx }) => {
      if (Math.abs(dx) > 40) step(dx > 0 ? -1 : 1);
    },
  });

  const monthYear = selectedDate.getFullYear();
  const monthIndex = selectedDate.getMonth();
  const dayDrag = useDayDrag({
    year: monthYear,
    monthIndex,
    leading: getDayOfWeekMondayIndex(new Date(monthYear, monthIndex, 1)),
    dayCount: new Date(monthYear, monthIndex + 1, 0).getDate(),
    rowHeight: MONTH_ROW_HEIGHT,
    inset: WEEK_NUMBER_WIDTH,
    sidewaysOnly: true,
    onTouch: () => {
      touchOnDays.current = true;
    },
    onStart: () => {
      firstTapped.current = null;
      setDraggingDays(true);
    },
    onDrag: pickDays,
    onEnd: () => setDraggingDays(false),
  });

  // --- Forms ----------------------------------------------------------------

  const toggleShown = (id: string) =>
    setShownChildIds((shown) =>
      toggleShownChild(shown, id, childId ? childIds : [...childIds, PERSONAL_ID]),
    );

  const openAction = (
    mode: ChildCalendarMode,
    options: {
      child?: ChildRef;
      date?: Date;
      range?: OverrideRange;
      extraChildIds?: string[];
      personal?: boolean;
      event?: AgendaEvent["source"];
    } = {},
  ) => {
    // The next tap in the month starts over.
    firstTapped.current = null;
    setAction((previous) => ({
      key: (previous?.key ?? 0) + 1,
      mode,
      child: options.child ?? null,
      date: options.date ?? selectedDate,
      range: options.range,
      extraChildIds: options.extraChildIds,
      personal: options.personal,
      event: options.event,
    }));
  };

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
    // An imported calendar may also be your own, so that is always asked.
    if (visibleChildren.length !== 1 || (mode === "import" && !childId)) {
      openSheet({ pickChildFor: mode, date: day });
      return;
    }
    const open = () => openAction(mode, { child: visibleChildren[0], date: day });
    if (sheetVisible) closeSheetThen(open);
    else open();
  };

  /** These forms ask for the child themselves when several are shown. */
  const openForm = (
    mode: "add" | "override",
    day: Date = selectedDate,
    range?: OverrideRange,
  ) =>
    openAction(mode, {
      range,
      // Children picked at the top are picked in the add form too. A change of
      // one day is asked for one child at a time, so there the form asks.
      child:
        visibleChildren.length === 1 || (mode === "add" && !showsAll)
          ? visibleChildren[0]
          : undefined,
      extraChildIds:
        mode === "add" && !showsAll ? visibleChildren.slice(1).map((child) => child.id) : [],
      personal: mode === "add" && pickedPersonal && shownChildren.length === 0,
      date: day,
    });

  const [openOnLoadHandled, setOpenOnLoadHandled] = useState(false);
  useEffect(() => {
    if (!openOnLoad || openOnLoadHandled || children.length !== 1) return;
    setOpenOnLoadHandled(true);
    openAction(openOnLoad, { child: children[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, openOnLoad, openOnLoadHandled]);

  // --- Rendering ------------------------------------------------------------

  const renderDay = (day: Date) => {
    const dateKey = formatLocalDateKey(day);
    const { custody, handovers } = getCustodyText(day);
    const dueTodos = getTodosDueOn(dateKey);

    return (
      <DayAgenda
        key={dateKey}
        date={day}
        locale={locale}
        isToday={dateKey === formatLocalDateKey(new Date())}
        showChildNames={visibleChildren.length + (showsPersonal ? 1 : 0) > 1}
        events={getEventsForDate(day)}
        custody={custody}
        handovers={handovers}
        notes={getNotesForDate(day)}
        onOpenDay={() => selectAction("day", day)}
        onChangeCustody={() => openForm("override", day)}
        onOpenEvent={(event) => {
          if (event.isWaiting) {
            askAboutWaitingRow(event.source.recurringActivityId ?? event.id, event.title);
            return;
          }
          // It is not ours to change, so the phone's calendar shows it.
          if (event.source.phone_event_id) {
            openPhoneEvent(event.source.phone_event_id, event.source.start_time).catch(() =>
              Alert.alert(t("phoneCalendar.failed"), t("common.tryAgain")),
            );
            return;
          }
          openAction("event", {
            child:
              event.childId === PERSONAL_ID
                ? undefined
                : { id: event.childId, name: event.childName },
            personal: event.childId === PERSONAL_ID,
            date: day,
            event: event.source,
          });
        }}
        onAdd={() => openForm("add", day)}
        todos={dueTodos.length > 0 ? <TodoRows framed todos={dueTodos} /> : undefined}
      />
    );
  };

  const renderMonthCell = (day: Date, isCurrentMonth: boolean) => {
    const dateKey = formatLocalDateKey(day);
    if (!isCurrentMonth) return <View key={dateKey} style={{ flex: 1, height: MONTH_ROW_HEIGHT }} />;

    const inRange = !!pickedRange && isInRange(pickedRange, dateKey);
    // The first and last day are filled, the days between them shaded.
    const isSelected = pickedRange
      ? dateKey === pickedRange.from || dateKey === pickedRange.to
      : formatLocalDateKey(selectedDate) === dateKey;
    const isToday = formatLocalDateKey(new Date()) === dateKey;
    const holiday = getHolidayForDate(day);
    const dotChildIds = [
      ...new Set([
        ...getEventsForDate(day).map((event) => event.childId),
        ...getTodosDueOn(dateKey)
          .filter((todo) => todo.status !== "done")
          .map((todo) => todo.child_id ?? PERSONAL_ID),
      ]),
    ];

    return (
      <View key={dateKey} style={{ flex: 1, height: MONTH_ROW_HEIGHT, padding: 2 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[
            day.toLocaleDateString(locale, { dateStyle: "full" }),
            holiday,
            ...getCustodyText(day).custody.map((line) => line.text),
          ].filter(Boolean).join(", ")}
          accessibilityState={{ selected: isSelected || inRange }}
          onPress={() => tapDay(dateKey)}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "flex-end",
            paddingBottom: 4,
            borderRadius: 10,
            backgroundColor: isSelected
              ? colors.primary
              : inRange
                ? colors.primarySoft
                : "transparent",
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
        scrollEnabled={!draggingDays}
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
            <View style={{ width: WEEK_NUMBER_WIDTH, alignItems: "center" }}>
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
          <View ref={dayDrag.ref} collapsable={false} {...dayDrag.panHandlers}>
            {weeks.map((week) => (
              <View key={formatLocalDateKey(week[0].date)} style={{ flexDirection: "row" }}>
                <View style={{ width: WEEK_NUMBER_WIDTH, alignItems: "center", justifyContent: "center" }}>
                  <AppText variant="caption" tone="muted">{getIsoWeekNumber(week[0].date)}</AppText>
                </View>
                {week.map((cell) => renderMonthCell(cell.date, cell.isCurrentMonth))}
              </View>
            ))}
          </View>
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
        {pickedRange ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginTop: spacing.md,
            }}
          >
            <AppText variant="subhead" accessibilityLiveRegion="polite" style={{ flex: 1 }}>
              {formatDateRange(pickedRange)} ·{" "}
              {t("date.dayCount", { count: String(countRangeDays(pickedRange)) })}
            </AppText>
            <IconButton icon="close" label={t("calendar.clearDays")} onPress={clearPickedDays} />
          </View>
        ) : null}
        {(pickedRange ? getRangeDates(pickedRange) : [selectedDate]).map((day) => renderDay(day))}
      </ScrollView>
    );
  };

  const title = selectedDate.toLocaleDateString(locale, { month: "long" });
  const owner = childId && children[0] ? children[0].name : t("calendar.family");

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          title={title.charAt(0).toUpperCase() + title.slice(1)}
          subtitle={`${monthYear} · ${owner}`}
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
          label={t("date.prevMonth")}
          onPress={() => step(-1)}
        />
        <AppText variant="caption" tone="secondary" style={{ flex: 1, textAlign: "center" }}>
          {t("calendar.dragHint")}
        </AppText>
        <IconButton
          icon="chevron-forward"
          label={t("date.nextMonth")}
          onPress={() => step(1)}
        />
      </View>

      {children.length > 1 || (children.length > 0 && !childId) ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, marginBottom: spacing.md }}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.sm }}
        >
          <Chip
            label={t("calendar.allChildren")}
            selected={showsAll}
            onPress={() => setShownChildIds([])}
          />
          {children.map((child) => (
            <Chip
              key={child.id}
              label={child.name}
              selected={shownChildIds.includes(child.id)}
              color={childColorMap[child.id]?.color}
              onPress={() => toggleShown(child.id)}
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
          {childId ? null : (
            <Chip
              label={t("personal.me")}
              selected={pickedPersonal}
              color={childColorMap[PERSONAL_ID]?.color}
              onPress={() => toggleShown(PERSONAL_ID)}
              icon={
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: childColorMap[PERSONAL_ID]?.color || colors.primary,
                  }}
                />
              }
            />
          )}
        </ScrollView>
      ) : null}

      {toAnswer + waitingForOthers > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/inbox")}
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

      {calendar.isPending && offline ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={t("offline.nothingSaved")}
          message={t("offline.nothingSavedBody")}
        />
      ) : calendar.isPending ? (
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
          {renderMonth()}
        </View>
      )}

      {children.length > 0 ? (
        <View style={{ position: "absolute", right: spacing.xl, bottom: spacing.lg }}>
          <Button
            label={t("calendar.addOrChange")}
            icon="add"
            onPress={() => openForm("add", selectedDate, pickedRange ?? undefined)}
          />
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
              label={t("todo.title")}
              icon="checkbox-outline"
              variant="secondary"
              onPress={() => {
                setSheetVisible(false);
                router.push("/todos");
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
                  if (!shownChildIds.includes(event.childId)) setShownChildIds([]);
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
        ) : (
          <>
            {children.map((child) => (
              <Button
                key={child.id}
                label={child.name}
                variant="secondary"
                onPress={() => closeSheetThen(() => openAction(sheet.pickChildFor, { child, date: sheet.date }))}
              />
            ))}
            {sheet.pickChildFor === "import" && !childId ? (
              <>
                <Button
                  label={t("personal.onlyMe")}
                  variant="secondary"
                  onPress={() => closeSheetThen(() => openAction("import", { personal: true, date: sheet.date }))}
                />
                <AppText variant="footnote" tone="secondary">{t("personal.hint")}</AppText>
              </>
            ) : null}
          </>
        )}
      </Sheet>

      {action ? (
        <ChildCalendarSheets
          key={action.key}
          child={action.child}
          childOptions={childId && allChildren?.length ? allChildren : children}
          initialDate={action.date}
          initialRange={action.range}
          initialExtraChildIds={action.extraChildIds}
          personal={action.personal}
          offerPersonal={!childId}
          mode={action.mode}
          event={action.event}
        />
      ) : null}
    </View>
  );
}
