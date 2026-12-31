import { TodoRows } from "@/components/todos/TodoRows";
import { AppText, Button, Sheet } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useShownDays, type ShownDays } from "@/hooks/useShownDays";
import { useTheme } from "@/hooks/useTheme";
import { getRangeDates, rangeBetween, type OverrideRange } from "@/lib/calendar/overrideRange";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { describePacking, itemsOn } from "@/lib/packing";
import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import {
  capitalized,
  ChildFilter,
  daysByMonth,
  DaysOfMonth,
  MonthCard,
  ShownMonth,
  TodayButton,
} from "./CalendarParts";
import { HandoverNotesOn } from "@/components/handover/HandoverNotesOn";
import { DayAgenda } from "./DayAgenda";
import { MonthPicker } from "./MonthPicker";
import type { MonthStripHandle } from "./MonthStrip";

/** Six weeks are read day by day; a longer time is seen in the months. */
const MAX_LISTED_DAYS = 42;

interface CalendarSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  range: OverrideRange;
  /** The days in words, above the button. */
  summary?: string;
  /** Chooses the days. Without it the calendar is only to look at. */
  onChange?: (range: OverrideRange) => void;
}

/**
 * The calendar in a sheet, just like the Calendar tab: who has the children and
 * what happens is seen without leaving the form or the chat.
 */
export function CalendarSheet({
  visible,
  onClose,
  title,
  subtitle,
  range,
  summary,
  onChange,
}: CalendarSheetProps) {
  const { spacing } = useTheme();
  const { t } = useLanguage();
  const { height } = useWindowDimensions();
  // The first day has been tapped, and the next tap is the last one.
  const [firstDay, setFirstDay] = useState<string | null>(null);
  const close = () => {
    setFirstDay(null);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={title}
      subtitle={subtitle ?? t(firstDay ? "date.tapLastDay" : "date.rangeHint")}
      scroll={false}
      contentStyle={{ flexShrink: 1, height, paddingHorizontal: spacing.page }}
      footer={
        onChange ? (
          <View style={{ gap: spacing.sm }}>
            <AppText variant="callout" weight="600" accessibilityLiveRegion="polite">
              {summary}
            </AppText>
            <Button label={t("common.done")} onPress={close} />
          </View>
        ) : undefined
      }
    >
      <Months range={range} firstDay={firstDay} onFirstDay={setFirstDay} onChange={onChange} />
    </Sheet>
  );
}

/** Inside the sheet, so that it starts at the chosen days each time it opens. */
function Months({
  range,
  firstDay,
  onFirstDay,
  onChange,
}: Pick<CalendarSheetProps, "range" | "onChange"> & {
  firstDay: string | null;
  onFirstDay: (day: string | null) => void;
}) {
  const { colors, spacing } = useTheme();
  const { language, t } = useLanguage();
  const locale = language === "sv" ? "sv-SE" : "en-GB";
  const { data: user } = useCurrentUser();
  const { data: allChildren = [] } = useChildren(user?.id);
  // Only looking: another day can be read, but the days asked about stay as they are.
  const [looking, setLooking] = useState(range);
  const picked = onChange ? range : looking;
  const selectedDate = parseLocalDateInput(picked.from) ?? new Date();
  const [shownChildIds, setShownChildIds] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [choosingMonth, setChoosingMonth] = useState(false);
  const strip = useRef<MonthStripHandle>(null);
  const showMonthTitle = useRef<(month: Date) => void>(null);
  const [initialMonth] = useState(selectedDate);
  const shownMonth = useRef(selectedDate);
  const shownDays = useShownDays({ userId: user?.id, month: selectedDate, shownChildIds });
  const { children, visibleChildren, showsPersonal } = shownDays;

  const pick = (days: OverrideRange) => {
    if (onChange) onChange(days);
    else setLooking(days);
    const from = parseLocalDateInput(days.from);
    if (from) strip.current?.name(from);
  };
  const tapDay = (day: string) => {
    if (!onChange) return pick({ from: day, to: day });
    pick(firstDay ? rangeBetween(firstDay, day) : { from: day, to: day });
    onFirstDay(firstDay ? null : day);
  };

  const todayKey = formatLocalDateKey(new Date());
  const renderDay = (
    day: Date,
    { getCustodyText, getEventsForDate, getNotesForDate, getTodosDueOn }: ShownDays,
  ) => {
    const dateKey = formatLocalDateKey(day);
    const { custody, handovers, waiting } = getCustodyText(day);
    const dueTodos = getTodosDueOn(dateKey);
    return (
      <DayAgenda
        key={dateKey}
        date={day}
        locale={locale}
        isToday={dateKey === todayKey}
        showChildNames={visibleChildren.length + (showsPersonal ? 1 : 0) > 1}
        events={getEventsForDate(day)}
        custody={custody}
        handovers={handovers}
        waiting={waiting}
        written={<HandoverNotesOn day={dateKey} of={visibleChildren} />}
        packingFor={(ids) => {
          const text = describePacking(
            allChildren
              .filter((child) => ids.includes(child.id))
              .map((child) => ({ name: child.name.trim(), items: itemsOn(child, dateKey) })),
          );
          return text && dateKey >= todayKey ? { text } : null;
        }}
        changeHandoverFor={() => undefined}
        notes={getNotesForDate(day)}
        todos={
          dueTodos.length > 0 ? (
            <View pointerEvents="none">
              <TodoRows framed todos={dueTodos} />
            </View>
          ) : undefined
        }
      />
    );
  };

  const days = getRangeDates(picked);
  const hidden = days.length - MAX_LISTED_DAYS;

  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: spacing.sm,
          marginBottom: spacing.sm,
        }}
      >
        <ShownMonth ref={showMonthTitle} initial={initialMonth}>
          {(month) => (
            <Pressable
              accessibilityRole="button"
              accessibilityHint={t("calendar.chooseMonth")}
              hitSlop={8}
              onPress={() => setChoosingMonth(true)}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <AppText variant="subhead">
                {capitalized(month.toLocaleDateString(locale, { month: "long", year: "numeric" }))}
              </AppText>
              <Ionicons name="chevron-down" size={16} color={colors.inkSecondary} />
            </Pressable>
          )}
        </ShownMonth>
        <TodayButton onPress={() => strip.current?.goTo(new Date())} />
      </View>

      <ScrollView
        scrollEnabled={!dragging}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: spacing.md }}
        showsVerticalScrollIndicator={false}
      >
        {children.length > 0 ? (
          <ChildFilter
            shownDays={shownDays}
            shownChildIds={shownChildIds}
            onChange={setShownChildIds}
          />
        ) : null}
        <MonthCard
          ref={strip}
          shownDays={shownDays}
          userId={user?.id}
          shownChildIds={shownChildIds}
          selectedDate={selectedDate}
          pickedRange={picked}
          locale={locale}
          dragging={dragging}
          left={spacing.page}
          onTapDay={tapDay}
          onDragStart={() => {
            setDragging(true);
            onFirstDay(null);
          }}
          onDragDays={pick}
          onDragEnd={() => setDragging(false)}
          onShowMonth={(month) => {
            shownMonth.current = month;
            showMonthTitle.current?.(month);
          }}
        />
        {daysByMonth(days.slice(0, MAX_LISTED_DAYS)).map((inMonth) => (
          <DaysOfMonth
            key={`${inMonth[0].getFullYear()}-${inMonth[0].getMonth()}`}
            userId={user?.id}
            month={inMonth[0]}
            shownChildIds={shownChildIds}
          >
            {(month) => inMonth.map((day) => renderDay(day, month))}
          </DaysOfMonth>
        ))}
        {hidden > 0 ? (
          <AppText variant="footnote" tone="secondary">
            {t("date.moreDays", { count: String(hidden) })}
          </AppText>
        ) : null}
      </ScrollView>

      <Sheet
        visible={choosingMonth}
        onClose={() => setChoosingMonth(false)}
        title={t("calendar.chooseMonth")}
      >
        <MonthPicker
          value={shownMonth.current}
          locale={locale}
          onPick={(month) => {
            strip.current?.goTo(month);
            setChoosingMonth(false);
          }}
        />
      </Sheet>
    </>
  );
}
