import {
  ChildCalendarSheets,
  type AddFormKind,
  type ChildCalendarMode,
} from "@/components/calendar/ChildCalendarSheets";
import { PickedDaysBar } from "@/components/calendar/PickedDaysBar";
import { useOpenOutsideEvent } from "@/components/calendar/useDayActions";
import { PackingSheet } from "@/components/calendar/PackingSheet";
import { DayAgenda, type AgendaEvent, type Packing } from "@/components/calendar/DayAgenda";
import { TodoRows } from "@/components/todos/TodoRows";
import { MonthPicker } from "./MonthPicker";
import { AppText, Button, Chip, EmptyState, Field, IconButton, ScreenHeader, Sheet } from "@/components/ui";
import { EMPTY_CALENDAR, useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useWithPhoneEvents } from "@/hooks/queries/usePhoneCalendar";
import { useIsOffline } from "@/lib/network";
import { useWithWaiting } from "@/hooks/queries/useOutbox";
import { useIsKid, useKidChildIds } from "@/hooks/queries/useKids";
import { useTodos } from "@/hooks/queries/useTodos";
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
import { describePacking, itemsOn } from "@/lib/packing";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCalendarDays } from "@/hooks/useCalendarDays";
import { useDayDrag } from "@/hooks/useDayDrag";
import { toggleShownChild } from "@/lib/calendar/severalChildren";
import {
  getRangeDates,
  isInRange,
  rangeBetween,
  type OverrideRange,
} from "@/lib/calendar/overrideRange";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, PanResponder, Pressable, ScrollView, View } from "react-native";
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
  /** Which of the add forms to begin with. */
  form?: AddFormKind;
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
  const isKid = useIsKid(childId);

  const [selectedDate, setSelectedDate] = useState(
    () => parseLocalDateInput(date ?? "") ?? new Date(),
  );
  // The days picked in the month: one by tapping it, several by dragging or by
  // tapping the first and the last. `firstTapped` is the day the next tap makes a range with.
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
    setPickedRange(range);
  };
  const tapDay = (day: string) => {
    // The same day again puts away what came up for it.
    if (pickedRange?.from === day && pickedRange.to === day) {
      clearPickedDays();
      return;
    }
    const first = firstTapped.current;
    const completes = !!first && first !== day;
    firstTapped.current = completes ? null : day;
    pickDays(completes ? rangeBetween(first, day) : { from: day, to: day });
  };

  const offline = useIsOffline();
  const calendar = useFamilyCalendar(user?.id, childId, selectedDate);
  // One child's calendar shows only that child, but its forms offer them all.
  const { data: allChildren } = useChildren(user?.id);
  const kidOf = useKidChildIds();
  const [packing, setPacking] = useState<{
    key: number;
    going: Child[];
    day: string;
    visible: boolean;
  } | null>(null);
  const openOutside = useOpenOutsideEvent();
  const withWaiting = useWithWaiting(calendar.data ?? EMPTY_CALENDAR, childId);
  const data = useWithPhoneEvents(withWaiting, user?.id, selectedDate, !childId);
  const { children } = data;
  const childIds = children.map((child) => child.id);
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

  /** Whether a child changes hands this day, with or without a time set. */
  const hasHandover = ({ custody, handovers }: ReturnType<typeof getCustodyText>) =>
    handovers.length > 0 || custody.some((line) => line.changed);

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
      form?: AddFormKind;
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
      form: options.form,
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
  const openAddForm = (
    day: Date = selectedDate,
    range?: OverrideRange,
    form?: AddFormKind,
  ) =>
    openAction("add", {
      form,
      range,
      // Children picked at the top are picked in the form too.
      child: visibleChildren.length === 1 || !showsAll ? visibleChildren[0] : undefined,
      extraChildIds: showsAll ? [] : visibleChildren.slice(1).map((child) => child.id),
      personal: pickedPersonal && shownChildren.length === 0,
      date: day,
    });

  const [openOnLoadHandled, setOpenOnLoadHandled] = useState(false);
  useEffect(() => {
    if (!openOnLoad || isKid || openOnLoadHandled || children.length !== 1) return;
    setOpenOnLoadHandled(true);
    openAction(openOnLoad, { child: children[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, openOnLoad, openOnLoadHandled]);

  // --- Rendering ------------------------------------------------------------

  /** What the children bring; only guardians change it, and only they are asked to. */
  const packingFor = (ids: string[], day: string): Packing | null => {
    const going = (allChildren ?? []).filter((child) => ids.includes(child.id));
    const mine = going.filter((child) => !kidOf.includes(child.id));
    const text = describePacking(
      going.map((child) => ({ name: child.name.trim(), items: itemsOn(child, day) })),
    );
    if (mine.length === 0) return text ? { text } : null;
    return {
      text,
      onPress: () =>
        setPacking((open) => ({ key: (open?.key ?? 0) + 1, going: mine, day, visible: true })),
    };
  };

  /** A change for one day, filled in with what already differs from the schedule. */
  const changeHandoverFor = (ids: string[], day: Date) => {
    const [first, ...others] = children.filter(
      (child) => ids.includes(child.id) && !kidOf.includes(child.id),
    );
    if (!first) return undefined;
    return () =>
      openAction("override", {
        child: first,
        extraChildIds: others.map((child) => child.id),
        date: day,
      });
  };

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
        packingFor={(ids) => (dateKey < formatLocalDateKey(new Date()) ? null : packingFor(ids, dateKey))}
        changeHandoverFor={(ids) =>
          dateKey < formatLocalDateKey(new Date()) ? undefined : changeHandoverFor(ids, day)
        }
        notes={getNotesForDate(day)}
        onOpenDay={() => selectAction("day", day)}
        onOpenEvent={(event) => {
          if (openOutside(event)) return;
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
        onAdd={() => openAddForm(day)}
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
    const custodyText = getCustodyText(day);
    const isHandover = hasHandover(custodyText);
    const dotChildIds = [
      ...new Set([
        ...getEventsForDate(day).flatMap((event) => event.people.map(({ childId }) => childId)),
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
            isHandover ? t("calendar.handover") : null,
            ...custodyText.custody.map((line) => line.text),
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
            <View pointerEvents="none" style={{ position: "absolute", top: 11, left: 2 }}>
              <AppText style={{ fontSize: 9, lineHeight: 11 }}>🎂</AppText>
            </View>
          ) : null}

          {isHandover ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                // Between the stripes and the number, clear of both.
                right: 1,
                top: 12,
                width: 13,
                height: 13,
                borderRadius: 7,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: isSelected ? colors.onPrimary : colors.primary,
              }}
            >
              <Ionicons
                name="swap-horizontal"
                size={10}
                color={isSelected ? colors.primary : colors.onPrimary}
              />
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
    const anyHandover = cells.some(
      (cell) => cell.isCurrentMonth && hasHandover(getCustodyText(cell.date)),
    );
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
          {childrenWithYou.length > 0 || anyHandover ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                columnGap: spacing.md,
                rowGap: spacing.xs,
                marginTop: spacing.sm,
              }}
            >
              {childrenWithYou.length > 0 ? (
                <AppText variant="caption" tone="secondary">
                  {t("calendar.withYouLegend")}
                </AppText>
              ) : null}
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
              {anyHandover ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <View
                    style={{
                      width: 13,
                      height: 13,
                      borderRadius: 7,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: colors.primary,
                    }}
                  >
                    <Ionicons name="swap-horizontal" size={10} color={colors.onPrimary} />
                  </View>
                  <AppText variant="caption" tone="secondary">
                    {t("calendar.handover")}
                  </AppText>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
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

      {children.length > 0 && pickedRange && !draggingDays ? (
        <PickedDaysBar
          range={pickedRange}
          onChoose={(form) =>
            openAddForm(
              selectedDate,
              pickedRange.from === pickedRange.to ? undefined : pickedRange,
              form,
            )
          }
          onClose={clearPickedDays}
        />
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
              label={t("packing.all")}
              icon="bag-handle-outline"
              variant="secondary"
              onPress={() => {
                setSheetVisible(false);
                router.push("/packing");
              }}
            />
            {isKid ? null : (
              <>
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
            )}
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

      {packing ? (
        <PackingSheet
          key={`packing-${packing.key}`}
          going={packing.going}
          day={packing.day}
          visible={packing.visible}
          onClose={() => setPacking({ ...packing, visible: false })}
          userId={user?.id}
        />
      ) : null}

      {action ? (
        <ChildCalendarSheets
          key={`action-${action.key}`}
          child={action.child}
          childOptions={childId && allChildren?.length ? allChildren : children}
          initialDate={action.date}
          initialRange={action.range}
          initialExtraChildIds={action.extraChildIds}
          personal={action.personal}
          offerPersonal={!childId}
          mode={action.mode}
          initialForm={action.form}
          event={action.event}
        />
      ) : null}
    </View>
  );
}
