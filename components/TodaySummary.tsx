import { FADED } from "@/constants/theme";
import { EventPeople } from "@/components/calendar/EventPeople";
import type { AgendaEvent, HandoverLine } from "@/components/calendar/DayAgenda";
import { useDayActions } from "@/components/calendar/useDayActions";
import { AllDone } from "@/components/AllDone";
import { Countdown } from "@/components/Countdown";
import { FirstSteps } from "@/components/FirstSteps";
import { QuickActions } from "@/components/QuickActions";
import { openTodos } from "@/components/TodoSwipe";
import { TodoRows } from "@/components/todos/TodoRows";
import { useChildren } from "@/hooks/queries/useChildren";
import { useTodos } from "@/hooks/queries/useTodos";
import { useFamilyDays } from "@/hooks/useFamilyDays";
import { useHoldToCancel } from "@/hooks/useCancelEvent";
import { useTheme } from "@/hooks/useTheme";
import { isAllDay } from "@/lib/calendar/eventDays";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { todosForDay, todosTogether, type Todo } from "@/lib/todos";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText, Card, useHold } from "./ui";

/** Today, tomorrow and then up to a week from today. */
const DAYS_AHEAD = 7;

type DayActions = Pick<ReturnType<typeof useDayActions>, "openDay" | "openEvent">;

/**
 * “Today across the family” (DOP-117), what to prepare for tomorrow (DOP-184)
 * and the days after that. It shows what the calendar shows for those days, and
 * each to-do on the day it has to be done.
 */
export function TodaySummary({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { sheets, ...actions } = useDayActions(userId);
  const { data: children } = useChildren(userId);
  const { todos, unavailable } = useTodos(userId);
  const today = new Date();
  const dueOn = (date: Date) =>
    todosForDay(todos, formatLocalDateKey(date), formatLocalDateKey(today));
  const days = Array.from(
    { length: DAYS_AHEAD },
    (_, index) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + index),
  );

  return (
    <>
      {children ? <QuickActions onAdd={actions.add} /> : null}
      <DaySummary
        title={t("home.today")}
        date={days[0]}
        userId={userId}
        actions={actions}
        todos={dueOn(days[0])}
        soon={children ? <Countdown userId={userId} items={children} /> : null}
        begin={<FirstSteps userId={userId} onAdd={actions.add} />}
        footer={
          unavailable ? null : (
            <AllTodos
              count={todosTogether(todos.filter(({ status }) => status !== "done")).length}
            />
          )
        }
      />
      <DaySummary
        title={t("date.tomorrow")}
        date={days[1]}
        userId={userId}
        actions={actions}
        todos={dueOn(days[1])}
      />
      <ComingDays dates={days.slice(2)} userId={userId} actions={actions} dueOn={dueOn} />
      {sheets}
    </>
  );
}

const longDate = (date: Date) =>
  date.toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" });

function DaySummary({
  title,
  date,
  userId,
  actions,
  todos,
  soon,
  begin,
  footer,
}: {
  title: string;
  date: Date;
  userId: string | undefined;
  actions: DayActions;
  todos: Todo[];
  /** What there is to look forward to. */
  soon?: React.ReactNode;
  /** What to start with, while there is little here. */
  begin?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { colors, spacing } = useTheme();
  const { hasLoaded, children, childColorMap, getEventsForDate, getCustodyText, getNotesForDate } =
    useFamilyDays(userId, date);
  if (!hasLoaded) return null;

  const isToday = formatLocalDateKey(date) === formatLocalDateKey(new Date());
  const events = getEventsForDate(date);
  const notes = getNotesForDate(date);
  const people = [
    { id: PERSONAL_ID, custody: [], handovers: [], waiting: [] },
    ...children.map((child) => ({ id: child.id, ...getCustodyText(date, [child]) })),
  ]
    .map((person) => ({
      ...person,
      events: events.filter((event) =>
        event.people.some(({ childId }) => childId === person.id),
      ),
    }))
    // Whoever has nothing on is left out, you too, to keep the card short.
    .filter(
      ({ events, custody, handovers, waiting }) =>
        events.length + custody.length + handovers.length + waiting.length > 0,
    );

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: spacing.sm,
        }}
      >
        <AppText variant="subhead">{title}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <AppText variant="caption" tone="secondary">
            {longDate(date)}
          </AppText>
          <ChangeDay date={date} onPress={actions.openDay} />
        </View>
      </View>

      <Notes notes={notes} />
      {soon}

      {people.map((person) => (
        <View
          key={person.id}
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: spacing.md,
            paddingVertical: spacing.sm,
          }}
        >
          <Dot color={childColorMap[person.id]?.color} style={{ marginTop: 6 }} />
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {childColorMap[person.id]?.name}
            </AppText>
            {person.custody.map((line) => (
              <IconLine
                key={line.key}
                icon="home-outline"
                text={line.text}
              />
            ))}
            {person.waiting.map((line) => (
              <IconLine key={line.key} icon="hourglass-outline" text={line.text} />
            ))}
            <DayInOrder
              events={person.events}
              handovers={person.handovers}
              onOpenEvent={(event) => actions.openEvent(date, event)}
            />
          </View>
        </View>
      ))}

      {begin}

      {todos.length > 0 || footer ? (
        <View
          style={{
            marginTop: spacing.sm,
            paddingTop: spacing.sm,
            borderTopWidth: 1,
            borderTopColor: colors.line,
          }}
        >
          <TodoRows todos={todos} underDay={formatLocalDateKey(date)} />
          {isToday && todos.length > 0 && todos.every(({ status }) => status === "done") ? (
            <AllDone />
          ) : null}
          {footer}
        </View>
      ) : null}
    </Card>
  );
}

/** The way to the whole list, with what is due later and what is done. */
function AllTodos({ count }: { count: number }) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={openTodos}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        minHeight: 40,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <AppText variant="footnote" weight="600" tone="primary" style={{ flex: 1 }}>
        {count > 0 ? t("home.allTodos", { count: String(count) }) : t("todo.title")}
      </AppText>
      <Ionicons name="chevron-forward" size={16} color={colors.primary} />
    </Pressable>
  );
}

function ComingDays({
  dates,
  userId,
  actions,
  dueOn,
}: {
  dates: Date[];
  userId: string | undefined;
  actions: DayActions;
  dueOn: (date: Date) => Todo[];
}) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  // The days can fall in two months, and each month is loaded on its own.
  const first = useFamilyDays(userId, dates[0]);
  const last = useFamilyDays(userId, dates[dates.length - 1]);
  const days = dates
    .map((date) => {
      const month = date.getMonth() === dates[0].getMonth() ? first : last;
      const { custody, handovers, waiting } = month.getCustodyText(date);
      return {
        date,
        events: month.getEventsForDate(date),
        notes: month.getNotesForDate(date),
        // Who has the children is news on the day it changes.
        changes: custody.filter((line) => line.changed),
        handovers,
        // A whole schedule is not news on each of its days.
        waiting: waiting.filter((line) => !line.isSchedule),
        todos: dueOn(date),
      };
    })
    .filter(
      (day) =>
        day.events.length +
          day.notes.length +
          day.changes.length +
          day.handovers.length +
          day.waiting.length +
          day.todos.length >
        0,
    );
  if (days.length === 0) return null;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <AppText variant="subhead">{t("home.comingDays")}</AppText>
      {days.map((day, index) => (
        <View
          key={formatLocalDateKey(day.date)}
          style={{
            paddingVertical: spacing.md,
            borderTopWidth: index === 0 ? 0 : 1,
            borderTopColor: colors.line,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <AppText
              variant="callout"
              weight="600"
              style={{ flex: 1, textTransform: "capitalize" }}
            >
              {day.date.toLocaleDateString(getLocale(), { weekday: "long" })}{" "}
              <AppText variant="caption" tone="secondary" style={{ textTransform: "none" }}>
                {day.date.toLocaleDateString(getLocale(), { day: "numeric", month: "long" })}
              </AppText>
            </AppText>
            <ChangeDay date={day.date} onPress={actions.openDay} />
          </View>
          <Notes notes={day.notes} />
          {day.changes.map((line) => (
            <IconLine
              key={line.key}
              icon="swap-horizontal"
              text={line.text}
            />
          ))}
          {day.waiting.map((line) => (
            <IconLine key={line.key} icon="hourglass-outline" text={line.text} />
          ))}
          <DayInOrder
            events={day.events}
            handovers={day.handovers}
            onOpenEvent={(event) => actions.openEvent(day.date, event)}
            showName
          />
          <TodoRows todos={day.todos} underDay={formatLocalDateKey(day.date)} />
        </View>
      ))}
    </Card>
  );
}

/** Small on purpose: every day has one. The touch area is larger than the icon. */
function ChangeDay({ date, onPress }: { date: Date; onPress: (date: Date) => void }) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("home.changeDay", { date: longDate(date) })}
      hitSlop={14}
      onPress={() => onPress(date)}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
    >
      <Ionicons name="create-outline" size={17} color={colors.primary} />
    </Pressable>
  );
}

/** Events and handovers by the clock, all-day events first, like the calendar. */
function DayInOrder({
  events,
  handovers,
  onOpenEvent,
  showName,
}: {
  events: AgendaEvent[];
  handovers: HandoverLine[];
  onOpenEvent: (event: AgendaEvent) => void;
  showName?: boolean;
}) {
  return [
    ...events.map((event) => ({
      sort: isAllDay(event) ? "" : event.startLabel,
      node: (
        <EventLine
          key={event.id}
          event={event}
          onPress={() => onOpenEvent(event)}
          showName={showName}
        />
      ),
    })),
    ...handovers.map((handover) => ({
      sort: handover.timeLabel,
      node: (
        <IconLine
          key={handover.key}
          icon="swap-horizontal"
          text={`${handover.timeLabel} ${handover.text}`}
        />
      ),
    })),
  ]
    .sort((a, b) => a.sort.localeCompare(b.sort))
    .map(({ node }) => node);
}

function Notes({ notes }: { notes: string[] }) {
  return notes.map((note) => (
    <AppText key={note} variant="footnote" tone="danger">
      {note}
    </AppText>
  ));
}

function Dot({ color, style }: { color?: string; style?: object }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        { width: 8, height: 8, borderRadius: 4, backgroundColor: color ?? colors.primary },
        style,
      ]}
    />
  );
}

function IconLine({ icon, text }: { icon: "home-outline" | "swap-horizontal" | "hourglass-outline"; text: string }) {
  const { colors } = useTheme();
  // The same colour as the days that wait in the calendar.
  const color = icon === "hourglass-outline" ? colors.warning : colors.inkSecondary;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Ionicons name={icon} size={13} color={color} />
      <AppText variant="footnote" style={{ flex: 1, color }}>
        {text}
      </AppText>
    </View>
  );
}

function EventLine({
  event,
  onPress,
  showName = false,
}: {
  event: AgendaEvent;
  onPress: () => void;
  showName?: boolean;
}) {
  const { t } = useLanguage();
  const holdToCancel = useHoldToCancel();
  const { pressProps, fill } = useHold(holdToCancel(event));
  const showAll = showName && event.people.length > 1;
  const status = event.isWaiting
    ? t("offline.waitingShort")
    : event.isCancelled
    ? t("calendar.cancelled")
    : event.isDeclined
    ? t("calendar.declined")
    : event.isPending
      ? t("calendar.notApproved")
      : event.isLapsed
        ? t("calendar.lapsed")
        : null;

  return (
    <Pressable
      {...pressProps}
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={{ top: 2, bottom: 2 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: showAll ? "flex-start" : "center",
        gap: 6,
        borderRadius: 4,
        overflow: "hidden",
        opacity: event.isLapsed ? FADED : pressed ? 0.5 : 1,
      })}
    >
      {fill}
      <AppText variant="footnote" tone="secondary">
        {isAllDay(event) ? t("calendar.allDay") : `${event.startLabel}–${event.endLabel}`}
      </AppText>
      <View style={{ flex: 1 }}>
        <AppText
          variant="footnote"
          numberOfLines={1}
          style={event.isDeclined || event.isCancelled ? { textDecorationLine: "line-through" } : undefined}
        >
          {event.title}
        </AppText>
        {showAll ? <EventPeople people={event.people} /> : null}
      </View>
      {status ? (
        <AppText variant="caption" tone={event.isDeclined || event.isCancelled ? "danger" : "muted"}>
          {status}
        </AppText>
      ) : null}
      {showName && !showAll ? (
        <>
          <Dot color={event.childColor} />
          <AppText variant="caption" tone="secondary" numberOfLines={1} style={{ maxWidth: 90 }}>
            {event.childName}
          </AppText>
        </>
      ) : null}
    </Pressable>
  );
}
