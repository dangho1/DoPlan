import { keepSideways } from "@/components/TodoSwipe";
import { AppText } from "@/components/ui";
import { familyCalendarQuery } from "@/hooks/queries/useFamilyCalendar";
import { useDayDrag } from "@/hooks/useDayDrag";
import { useShownDays, type ShownDays } from "@/hooks/useShownDays";
import { useTheme } from "@/hooks/useTheme";
import { MINUTES_PER_DAY, type CustodySlot } from "@/lib/calendar/custodyDay";
import { isInRange, type OverrideRange } from "@/lib/calendar/overrideRange";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { formatLocalDateKey, getIsoWeekNumber } from "@/lib/calendar/utils";
import { dayInStrip, dayInWeek, monthOfWeek, WEEK_COUNT, weekOf, weeksToShow } from "@/lib/calendar/weekStrip";
import { isDayOff } from "@/lib/calendar/breaks";
import { getHolidayForDate } from "@/lib/holidays";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useQueries } from "@tanstack/react-query";
import React, {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { waitingDayStyle } from "./waitingDay";

const MAX_CUSTODY_LANES = 3;
const ROW_HEIGHT = 48;
/** Drawn from the start, enough for the longest month. */
const MOST_ROWS = 6;
export const WEEK_NUMBER_WIDTH = 24;
/** Closer than this the list rolls there; further away it is simply there. */
const ROLL_WEEKS = 14;
/** Months passed at speed are not worth loading. */
const SETTLE_MS = 150;

const WEEKS = Array.from({ length: WEEK_COUNT }, (_, week) => week);

// The page around the list scrolls too. The list has a height of its own, so
// the warning about lists inside a scrolling page does not concern it.
const { Provider: OwnScroll } = (
  ScrollView as unknown as { Context: React.Context<unknown> }
).Context;

/** The month in the title, and the last one that stands out like it. */
const BrightMonths = createContext({ from: 0, to: 0 });

const monthOf = (day: Date) => new Date(day.getFullYear(), day.getMonth(), 1);
/** The month most of what is seen belongs to. */
const monthAt = (offset: number) => monthOfWeek(Math.round(offset / ROW_HEIGHT) + 3);

export type MonthStripHandle = {
  goTo: (day: Date) => void;
  /** Names the month of a day that is already in sight, without moving. */
  name: (day: Date) => void;
};

/**
 * The stripes of one day: one per child that is with you for any of it, in the
 * child's colour. Other guardians' days are left out, which
 * keeps the month readable with several children (DOP-190).
 */
export const getMyCustodyLanes = (
  { visibleChildren, slotsFor }: ShownDays,
  userId: string | undefined,
  day: Date,
): { childId: string; spans: CustodySlot[] }[] =>
  !userId
    ? []
    : visibleChildren
        .map((child) => ({
          childId: child.id,
          spans: slotsFor(child.id, day).filter((slot) => slot.owners.includes(userId)),
        }))
        .filter((lane) => lane.spans.length > 0)
        .slice(0, MAX_CUSTODY_LANES);

interface MonthStripProps {
  ref: Ref<MonthStripHandle>;
  userId: string | undefined;
  childId?: string;
  shownChildIds: readonly string[];
  selectedDate: Date;
  pickedRange: OverrideRange | null;
  locale: string;
  dragging: boolean;
  onTapDay: (day: string) => void;
  onDragStart: () => void;
  onDragDays: (range: OverrideRange) => void;
  onDragEnd: () => void;
  /** Another month has been scrolled to. */
  onShowMonth: (month: Date) => void;
  /** Where the days begin, from the left edge of the screen. */
  daysFromLeft: number;
}

/**
 * All months in one list of weeks that rolls up and down without stops. It
 * opens at the week of the day, so that what is ahead is seen and not what was.
 */
export function MonthStrip({
  ref,
  userId,
  childId,
  shownChildIds,
  selectedDate,
  pickedRange,
  locale,
  dragging,
  onTapDay,
  onDragStart,
  onDragDays,
  onDragEnd,
  onShowMonth,
  daysFromLeft,
}: MonthStripProps) {
  const list = useRef<FlatList<number>>(null);
  const [firstWeek] = useState(() => weekOf(selectedDate));
  const offset = useRef(firstWeek * ROW_HEIGHT);
  const shown = useRef(monthOf(selectedDate).getTime());
  const [settled, setSettled] = useState(shown.current);
  /** The same month as in the title. */
  const [bright, setBright] = useState(() => ({
    from: shown.current,
    to: Math.max(shown.current, monthAt(offset.current).getTime()),
  }));
  const settling = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (settling.current) clearTimeout(settling.current);
  }, []);

  // Once it has come to rest, so the page does not move under a finger.
  const rows = weeksToShow(new Date(settled));

  // The month in sight and those next to it; the weeks only read what is there.
  const middle = new Date(settled);
  useQueries({
    queries: [-1, 0, 1].map((step) =>
      familyCalendarQuery(
        userId,
        childId,
        new Date(middle.getFullYear(), middle.getMonth() + step, 1),
      ),
    ),
  });

  const show = (month: Date) => {
    // Late in a month most of what is seen is the next one, which is no less near.
    const from = month.getTime();
    const to = Math.max(from, monthAt(offset.current).getTime());
    setBright((now) => (now.from === from && now.to === to ? now : { from, to }));
    if (from === shown.current) return;
    shown.current = from;
    onShowMonth(month);
    if (settling.current) clearTimeout(settling.current);
    settling.current = setTimeout(() => setSettled(shown.current), SETTLE_MS);
  };
  /**
   * A day that names the month, and where the list is then. It stands from when
   * the list is there until one rolls on.
   */
  const named = useRef<{ at: number; month: Date; isThere: boolean } | null>({
    at: offset.current,
    month: monthOf(selectedDate),
    isThere: true,
  });

  useImperativeHandle(ref, () => ({
    name: (day) => {
      named.current = { at: offset.current, month: monthOf(day), isThere: true };
      show(monthOf(day));
    },
    goTo: (day) => {
      const to = weekOf(day) * ROW_HEIGHT;
      // Already there, so nothing will roll and tell which month it is.
      const isThere = Math.abs(to - offset.current) < 1;
      named.current = { at: to, month: monthOf(day), isThere };
      if (isThere) show(monthOf(day));
      list.current?.scrollToOffset({
        offset: to,
        animated: Math.abs(to - offset.current) <= ROLL_WEEKS * ROW_HEIGHT,
      });
    },
  }));

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = nativeEvent.contentOffset.y;
    const day = named.current;
    if (day && Math.abs(offset.current - day.at) < ROW_HEIGHT) {
      day.isThere = true;
      show(day.month);
      return;
    }
    if (day?.isThere) named.current = null;
    show(monthAt(offset.current));
  };

  const dayDrag = useDayDrag({
    dayAt: (point, width) =>
      dayInStrip(point, { width, rowHeight: ROW_HEIGHT, rows, offset: offset.current }),
    inset: WEEK_NUMBER_WIDTH,
    sidewaysOnly: true,
    // From the edge or the week numbers a swipe brings in the to-do list.
    onTouch: (x) => {
      if (x >= daysFromLeft) keepSideways();
    },
    onStart: onDragStart,
    onDrag: onDragDays,
    onEnd: onDragEnd,
  });

  // The weeks are only drawn again when something in them changes.
  const latestTap = useRef(onTapDay);
  latestTap.current = onTapDay;
  const tapDay = useCallback((day: string) => latestTap.current(day), []);

  const selectedKey = formatLocalDateKey(selectedDate);
  const todayKey = formatLocalDateKey(new Date());

  const renderWeek = useCallback(
    ({ item: week }: { item: number }) => {
      const first = formatLocalDateKey(dayInWeek(week, 0));
      const last = formatLocalDateKey(dayInWeek(week, 6));
      const has = (day: string) => day >= first && day <= last;
      const touched = !!pickedRange && pickedRange.from <= last && pickedRange.to >= first;
      return (
        <Week
          week={week}
          userId={userId}
          childId={childId}
          shownChildIds={shownChildIds}
          range={touched ? pickedRange : null}
          selectedKey={!pickedRange && has(selectedKey) ? selectedKey : null}
          todayKey={has(todayKey) ? todayKey : null}
          locale={locale}
          onTapDay={tapDay}
        />
      );
    },
    [childId, locale, pickedRange, selectedKey, shownChildIds, tapDay, todayKey, userId],
  );

  return (
    <View
      ref={dayDrag.ref}
      collapsable={false}
      style={{ height: rows * ROW_HEIGHT, overflow: "hidden" }}
      {...dayDrag.panHandlers}
    >
      <BrightMonths value={bright}>
        <OwnScroll value={null}>
          <FlatList
            ref={list}
            data={WEEKS}
            keyExtractor={String}
            renderItem={renderWeek}
            getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
            initialScrollIndex={firstWeek}
            initialNumToRender={MOST_ROWS}
            // A few at a time, so a tap gets through while the rest is drawn.
            maxToRenderPerBatch={3}
            updateCellsBatchingPeriod={16}
            windowSize={5}
            scrollEnabled={!dragging}
            nestedScrollEnabled
            // Rolls out as usual, but never stops in the middle of a week.
            snapToInterval={ROW_HEIGHT}
            // Taken over by a finger on the way there.
            onScrollBeginDrag={() => {
              if (named.current && !named.current.isThere) named.current = null;
            }}
            onScroll={onScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            // A tap on the clock would otherwise go to the year 2000.
            scrollsToTop={false}
          />
        </OwnScroll>
      </BrightMonths>
    </View>
  );
}

/**
 * The month in the title stands out from the days around it. Only this is drawn
 * again when another month rolls in, and not everything that is in the days.
 */
function DayBox({
  month,
  marked,
  children,
}: {
  month: number;
  marked: boolean;
  children: React.ReactNode;
}) {
  const { from, to } = useContext(BrightMonths);
  const isBright = marked || (month >= from && month <= to);
  return (
    <View
      style={{ flex: 1, height: ROW_HEIGHT, padding: 2, opacity: isBright ? 1 : 0.3 }}
    >
      {children}
    </View>
  );
}

interface WeekProps {
  week: number;
  userId: string | undefined;
  childId?: string;
  shownChildIds: readonly string[];
  /** The picked days, when any of them is in this week. */
  range: OverrideRange | null;
  selectedKey: string | null;
  todayKey: string | null;
  locale: string;
  onTapDay: (day: string) => void;
}

const Week = memo(function Week({
  week,
  userId,
  childId,
  shownChildIds,
  range,
  selectedKey,
  todayKey,
  locale,
  onTapDay,
}: WeekProps) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  // A month is loaded with the whole weeks it is part of.
  const days = useShownDays({
    userId,
    childId,
    month: monthOfWeek(week),
    shownChildIds,
    load: false,
  });
  const { childColorMap } = days;

  const renderDay = (weekday: number) => {
    const day = dayInWeek(week, weekday);
    const dateKey = formatLocalDateKey(day);
    const inRange = !!range && isInRange(range, dateKey);
    // The first and last day are filled, the days between them shaded.
    const isSelected = range
      ? dateKey === range.from || dateKey === range.to
      : dateKey === selectedKey;
    const isToday = dateKey === todayKey;
    const isFirst = day.getDate() === 1;
    const holiday = getHolidayForDate(day);
    const custodyText = days.getCustodyText(day);
    const isHandover = days.hasHandover(custodyText);
    const lanes = getMyCustodyLanes(days, userId, day);
    // Part of a day has the whole line too, as a short one is hard to see, but no green.
    const hasWholeDay = lanes.some(
      ({ spans }) =>
        spans.reduce((sum, slot) => sum + slot.end - slot.start, 0) >= MINUTES_PER_DAY,
    );
    const isWaiting = custodyText.waiting.length > 0;
    const events = days.getEventsForDate(day);
    const dayOff = isDayOff(events);
    const dotChildIds = [
      ...new Set([
        ...events
          // The red number says that already.
          .filter((event) => !event.isBreak && !event.isCancelled)
          .flatMap((event) => event.people.map((person) => person.childId)),
        ...days
          .getTodosDueOn(dateKey)
          .filter((todo) => todo.status !== "done")
          .map((todo) => todo.child_id ?? PERSONAL_ID),
      ]),
    ];

    return (
      <DayBox key={weekday} month={monthOf(day).getTime()} marked={isSelected || inRange}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[
            day.toLocaleDateString(locale, { dateStyle: "full" }),
            holiday,
            dayOff ? t("calendar.break") : null,
            isHandover ? t("calendar.handover") : null,
            ...custodyText.custody.map((line) => line.text),
            ...custodyText.waiting.map((line) => line.text),
          ].filter(Boolean).join(", ")}
          accessibilityState={{ selected: isSelected || inRange }}
          onPress={() => onTapDay(dateKey)}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "flex-end",
            // The edge takes room, and the numbers stay in line.
            paddingBottom: isWaiting ? 2.5 : 4,
            borderRadius: 10,
            ...(isWaiting ? waitingDayStyle(colors.warning) : { borderWidth: 0 }),
            backgroundColor: isSelected
              ? colors.primary
              : inRange
                ? `${colors.primary}40`
                : isWaiting
                  ? waitingDayStyle(colors.warning).backgroundColor
                  : hasWholeDay
                  ? colors.primarySoft
                  : "transparent",
            ...(isToday && !isSelected
              ? { borderWidth: 1.5, borderStyle: "solid", borderColor: colors.primary }
              : null),
            overflow: "hidden",
          }}
        >
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, gap: 1 }}>
            {lanes.map(({ childId: laneChildId }) => (
              <View
                key={laneChildId}
                style={{
                  height: 3,
                  backgroundColor: childColorMap[laneChildId]?.color || colors.primary,
                }}
              />
            ))}
          </View>

          {days.getBirthdaysForDate(day).length > 0 ? (
            <View
              pointerEvents="none"
              style={{ position: "absolute", top: 11, left: 2 }}
            >
              <AppText maxFontSizeMultiplier={1} style={{ fontSize: 9, lineHeight: 11 }}>🎂</AppText>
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
            numberOfLines={1}
            // The days are as wide as the screen lets them be.
            maxFontSizeMultiplier={isFirst ? 1.15 : 1.4}
            weight={isSelected || isToday || isFirst ? "700" : "500"}
            style={{
              color: isSelected
                ? colors.onPrimary
                : day.getDay() === 0 || holiday || dayOff
                  ? colors.danger
                  : colors.ink,
            }}
          >
            {isFirst
              ? `1 ${day.toLocaleDateString(locale, { month: "short" }).replace(".", "").slice(0, 3)}`
              : day.getDate()}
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
      </DayBox>
    );
  };

  return (
    <View style={{ flexDirection: "row", height: ROW_HEIGHT }}>
      <View style={{ width: WEEK_NUMBER_WIDTH, alignItems: "center", justifyContent: "center" }}>
        <AppText variant="caption" tone="muted" maxFontSizeMultiplier={1.15}>{getIsoWeekNumber(dayInWeek(week, 0))}</AppText>
      </View>
      {[0, 1, 2, 3, 4, 5, 6].map(renderDay)}
    </View>
  );
});
