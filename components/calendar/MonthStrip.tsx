import { keepSideways } from "@/components/TodoSwipe";
import { AppText } from "@/components/ui";
import { familyCalendarQuery } from "@/hooks/queries/useFamilyCalendar";
import { useDayDrag } from "@/hooks/useDayDrag";
import { useShownDays, type ShownDays } from "@/hooks/useShownDays";
import { useTheme } from "@/hooks/useTheme";
import type { CustodySlot } from "@/lib/calendar/custodyDay";
import { isInRange, type OverrideRange } from "@/lib/calendar/overrideRange";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { formatLocalDateKey, getIsoWeekNumber } from "@/lib/calendar/utils";
import { dayInStrip, dayInWeek, monthOfWeek, WEEK_COUNT, weekOf } from "@/lib/calendar/weekStrip";
import { getHolidayForDate } from "@/lib/holidays";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useQueries } from "@tanstack/react-query";
import React, {
  memo,
  useCallback,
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

const MAX_CUSTODY_LANES = 3;
const ROW_HEIGHT = 56;
/** The rows have a fixed height, so the largest text sizes stop here. */
export const MAX_TEXT_SCALE = 1.2;
/** Enough for the longest month, so a month is always seen whole. */
const ROWS = 6;
export const WEEK_NUMBER_WIDTH = 26;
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

const monthOf = (day: Date) => new Date(day.getFullYear(), day.getMonth(), 1);
/** The month most of what is seen belongs to. */
const monthAt = (offset: number) => monthOfWeek(Math.round(offset / ROW_HEIGHT) + 3);

export type MonthStripHandle = {
  goTo: (day: Date) => void;
  /** Names the month of a day that is already in sight, without moving. */
  name: (day: Date) => void;
};

/**
 * The stripes of one day: one per child, drawn only for the hours that child is
 * with you, in the child's colour. Other guardians' days are left out, which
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

/** All months in one list of weeks that rolls up and down without stops. */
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
  const [firstWeek] = useState(() => weekOf(monthOf(selectedDate)));
  const offset = useRef(firstWeek * ROW_HEIGHT);
  const shown = useRef(monthAt(offset.current).getTime());
  const [settled, setSettled] = useState(shown.current);
  /** The same month as in the title. */
  const [bright, setBright] = useState(shown.current);
  const settling = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (settling.current) clearTimeout(settling.current);
  }, []);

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
    if (month.getTime() === shown.current) return;
    shown.current = month.getTime();
    setBright(shown.current);
    onShowMonth(month);
    if (settling.current) clearTimeout(settling.current);
    settling.current = setTimeout(() => setSettled(shown.current), SETTLE_MS);
  };
  /** Where the list was when a day named the month; it stands until one rolls on. */
  const namedAt = useRef<number | null>(null);

  useImperativeHandle(ref, () => ({
    name: (day) => {
      namedAt.current = offset.current;
      show(monthOf(day));
    },
    goTo: (day) => {
      const to = weekOf(monthOf(day)) * ROW_HEIGHT;
      namedAt.current = null;
      // Already there, so nothing will roll and tell which month it is.
      if (Math.abs(to - offset.current) < 1) show(monthOf(day));
      list.current?.scrollToOffset({
        offset: to,
        animated: Math.abs(to - offset.current) <= ROLL_WEEKS * ROW_HEIGHT,
      });
    },
  }));

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = nativeEvent.contentOffset.y;
    if (namedAt.current !== null && Math.abs(offset.current - namedAt.current) < ROW_HEIGHT) return;
    namedAt.current = null;
    show(monthAt(offset.current));
  };

  const dayDrag = useDayDrag({
    dayAt: (point, width) =>
      dayInStrip(point, { width, rowHeight: ROW_HEIGHT, rows: ROWS, offset: offset.current }),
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
      const month = new Date(bright);
      const hasBright =
        first <= formatLocalDateKey(new Date(month.getFullYear(), month.getMonth() + 1, 0)) &&
        last >= formatLocalDateKey(month);
      const touched = !!pickedRange && pickedRange.from <= last && pickedRange.to >= first;
      return (
        <Week
          week={week}
          userId={userId}
          childId={childId}
          shownChildIds={shownChildIds}
          brightMonth={hasBright ? month.getMonth() : null}
          range={touched ? pickedRange : null}
          selectedKey={!pickedRange && has(selectedKey) ? selectedKey : null}
          todayKey={has(todayKey) ? todayKey : null}
          locale={locale}
          onTapDay={tapDay}
        />
      );
    },
    [bright, childId, locale, pickedRange, selectedKey, shownChildIds, tapDay, todayKey, userId],
  );

  return (
    <View
      ref={dayDrag.ref}
      collapsable={false}
      style={{ height: ROWS * ROW_HEIGHT, overflow: "hidden" }}
      {...dayDrag.panHandlers}
    >
      <OwnScroll value={null}>
        <FlatList
          ref={list}
          data={WEEKS}
          keyExtractor={String}
          renderItem={renderWeek}
          getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
          initialScrollIndex={firstWeek}
          initialNumToRender={ROWS}
          maxToRenderPerBatch={ROWS}
          updateCellsBatchingPeriod={16}
          windowSize={9}
          scrollEnabled={!dragging}
          nestedScrollEnabled
          // Rolls out as usual, but never stops in the middle of a week.
          snapToInterval={ROW_HEIGHT}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          // A tap on the clock would otherwise go to the year 2000.
          scrollsToTop={false}
        />
      </OwnScroll>
    </View>
  );
}

interface WeekProps {
  week: number;
  userId: string | undefined;
  childId?: string;
  shownChildIds: readonly string[];
  /** The month in the title, when any of it is in this week. */
  brightMonth: number | null;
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
  brightMonth,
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
    const dotChildIds = [
      ...new Set([
        ...days.getEventsForDate(day).flatMap((event) => event.people.map((person) => person.childId)),
        ...days
          .getTodosDueOn(dateKey)
          .filter((todo) => todo.status !== "done")
          .map((todo) => todo.child_id ?? PERSONAL_ID),
      ]),
    ];

    return (
      <View
        key={weekday}
        style={{
          flex: 1,
          height: ROW_HEIGHT,
          padding: 1.5,
          // The month in the title stands out from the days around it.
          opacity: day.getMonth() === brightMonth || isSelected || inRange ? 1 : 0.3,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[
            day.toLocaleDateString(locale, { dateStyle: "full" }),
            holiday,
            isHandover ? t("calendar.handover") : null,
            ...custodyText.custody.map((line) => line.text),
          ].filter(Boolean).join(", ")}
          accessibilityState={{ selected: isSelected || inRange }}
          onPress={() => onTapDay(dateKey)}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "flex-end",
            paddingBottom: 4,
            borderRadius: 10,
            backgroundColor: isSelected
              ? colors.primary
              : inRange
                ? `${colors.primary}40`
                : "transparent",
            borderWidth: isToday && !isSelected ? 1.5 : 0,
            borderColor: colors.primary,
            overflow: "hidden",
          }}
        >
          {/* Around the number, so it cannot be read as the end of the week above. */}
          {isSelected || inRange
            ? null
            : lanes
                .flatMap(({ spans }) => spans)
                .filter(
                  (slot, index, all) =>
                    all.findIndex(
                      (other) => other.start <= slot.start && other.end >= slot.end,
                    ) === index,
                )
                .map((slot) => (
                  <View
                    key={`${slot.start}-${slot.end}`}
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      left: `${slot.start / 14.4}%`,
                      width: `${(slot.end - slot.start) / 14.4}%`,
                      backgroundColor: colors.primarySoft,
                    }}
                  />
                ))}
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, gap: 1 }}>
            {lanes.map(({ childId: laneChildId, spans }) => (
              <View key={laneChildId} style={{ height: 4 }}>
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

          {days.getBirthdaysForDate(day).length > 0 ? (
            <View
              pointerEvents="none"
              style={{ position: "absolute", top: 14, left: 1 }}
            >
              <AppText maxFontSizeMultiplier={1} style={{ fontSize: 11, lineHeight: 13 }}>🎂</AppText>
            </View>
          ) : null}

          {isHandover ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                // Between the stripes and the number, clear of both.
                right: 0,
                top: 13,
                width: 14,
                height: 14,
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
            // "1 jan" takes more room than a number.
            variant={isFirst ? "footnote" : "subhead"}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_TEXT_SCALE}
            weight={isSelected || isToday || isFirst ? "700" : "500"}
            style={{
              lineHeight: 22,
              color: isSelected
                ? colors.onPrimary
                : day.getDay() === 0 || holiday
                  ? colors.danger
                  : colors.ink,
            }}
          >
            {isFirst
              ? `1 ${day.toLocaleDateString(locale, { month: "short" }).replace(".", "").slice(0, 3)}`
              : day.getDate()}
          </AppText>

          <View style={{ flexDirection: "row", gap: 2, height: 6, marginTop: 1 }}>
            {dotChildIds.slice(0, 4).map((id) => (
              <View
                key={id}
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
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

  return (
    <View style={{ flexDirection: "row", height: ROW_HEIGHT }}>
      <View style={{ width: WEEK_NUMBER_WIDTH, alignItems: "center", justifyContent: "center" }}>
        <AppText variant="caption" tone="muted" maxFontSizeMultiplier={MAX_TEXT_SCALE}>
          {getIsoWeekNumber(dayInWeek(week, 0))}
        </AppText>
      </View>
      {[0, 1, 2, 3, 4, 5, 6].map(renderDay)}
    </View>
  );
});
