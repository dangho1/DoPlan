import { FADED } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText, RowGroup, useHold } from "@/components/ui";
import { useHoldToCancel } from "@/hooks/useCancelEvent";
import { useTheme } from "@/hooks/useTheme";
import type { EventPerson } from "@/lib/calendar/eventsTogether";
import { isAllDay } from "@/lib/calendar/eventDays";
import { useLanguage } from "@/lib/i18n";
import { EventPeople } from "./EventPeople";

export type AgendaEvent = {
  id: string;
  childId: string;
  /** Everyone's name, when it is for several. */
  childName: string;
  childColor: string;
  /** Everyone it is for: usually one, more when it was added for several. */
  people: EventPerson[];
  sentAt?: string | null;
  title: string;
  startLabel: string;
  endLabel: string;
  /** From when to when, for an event over several days. */
  daysLabel?: string;
  location?: string | null;
  isRecurring: boolean;
  /** Days off, such as a school holiday. */
  isBreak?: boolean;
  /** Nothing that repeats takes place on them. */
  pausesActivities?: boolean;
  isPending: boolean;
  /** A co-parent declined it; it stays visible, marked (DOP-189). */
  isDeclined?: boolean;
  /** Called off, but still shown so that everyone knows. */
  isCancelled?: boolean;
  /** Never answered, and whoever added it has deleted their account. */
  isLapsed?: boolean;
  /** Added without internet; nobody else sees it yet. */
  isWaiting?: boolean;
  /** What the edit form needs, in the shape it already understands. */
  source: {
    id: string;
    child_id: string;
    activity_name: string;
    start_time: string;
    end_time: string;
    location?: string;
    notes?: string;
    /** In the phone's own calendar, which is where it is changed. */
    phone_event_id?: string;
    isRecurring?: boolean;
    recurringActivityId?: string;
    recurrenceDate?: string;
    /** That day of it is called off. */
    isCancelled?: boolean;
    event_type?: string | null;
  };
};

export type CustodyLine = {
  key: string;
  text: string;
  /** All of the day, without the word handover, which has its arrows. */
  shortText: string;
  mine: boolean;
  /** A handover without a time, which `text` says. */
  changed: boolean;
  childIds: string[];
};
export type HandoverLine = { key: string; timeLabel: string; text: string; childIds: string[] };

/** A change of who has them that nobody has answered yet. */
export type WaitingLine = {
  key: string;
  text: string;
  /** From a whole schedule, so there is one on most days. */
  isSchedule?: boolean;
};

/** What to bring on a handover, and how to change it for who may. */
export type Packing = { text: string | null; onPress?: () => void };

interface DayAgendaProps {
  date: Date;
  locale: string;
  isToday: boolean;
  /** Names on every event are noise when only one child is shown. */
  showChildNames: boolean;
  events: AgendaEvent[];
  custody: CustodyLine[];
  handovers: HandoverLine[];
  waiting: WaitingLine[];
  /** To where it is answered or withdrawn. */
  onOpenWaiting?: () => void;
  packingFor: (childIds: string[]) => Packing | null;
  /** Opens a change for this day only, or nothing for who may not make one. */
  changeHandoverFor: (childIds: string[]) => (() => void) | undefined;
  /** What was written when the children changed hands. */
  written?: React.ReactNode;
  /** Holiday and birthdays. */
  notes: string[];
  /** These are left out where the day is only to be read. */
  onOpenDay?: () => void;
  onOpenEvent?: (event: AgendaEvent) => void;
  onAdd?: () => void;
  /** What has to be done by this day. */
  todos?: React.ReactNode;
}

/** One day as it reads: who has the children, then what happens, in order. */
export function DayAgenda({
  date,
  locale,
  isToday,
  showChildNames,
  events,
  custody,
  handovers,
  waiting,
  onOpenWaiting,
  packingFor,
  written,
  changeHandoverFor,
  notes,
  onOpenDay,
  onOpenEvent,
  onAdd,
  todos,
}: DayAgendaProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();

  const rows = [
    ...events.map((event) => ({
      sort: isAllDay(event) ? "" : event.startLabel,
      node: renderEvent(event),
    })),
    ...handovers.map((handover) => ({
      sort: handover.timeLabel,
      node: renderHandover(handover),
    })),
  ].sort((a, b) => a.sort.localeCompare(b.sort));

  function renderEvent(event: AgendaEvent) {
    return (
      <EventRow
        key={event.id}
        event={event}
        showChildNames={showChildNames}
        onPress={onOpenEvent && (() => onOpenEvent(event))}
      />
    );
  }

  function renderHandover({
    key,
    timeLabel,
    text,
    spoken = text,
    childIds,
  }: Omit<HandoverLine, "timeLabel"> & { timeLabel?: string; spoken?: string }) {
    const packing = packingFor(childIds);
    const change = changeHandoverFor(childIds);
    const inset = timeLabel ? spacing.md : spacing.sm;
    return (
      <View
        key={key}
        style={{ flexDirection: "row", alignItems: "center", backgroundColor: colors.primarySoft }}
      >
        <Pressable
          accessible
          accessibilityLabel={[timeLabel, spoken, packing?.text && t("packing.bring", { items: packing.text })]
            .filter(Boolean)
            .join(". ")}
          accessibilityRole={change ? "button" : undefined}
          accessibilityHint={change ? t("custody.changeResponsibility") : undefined}
          disabled={!change}
          onPress={change}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            minHeight: 44,
            paddingLeft: inset,
            paddingRight: packing?.onPress ? 0 : inset,
            paddingVertical: 6,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          {timeLabel ? (
            <AppText variant="caption" weight="600" tone="primary" style={{ minWidth: 40 }}>
              {timeLabel}
            </AppText>
          ) : null}
          <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="footnote" weight="600" tone="primary">
              {text}
            </AppText>
            {packing?.text ? (
              <AppText variant="caption" tone="secondary" numberOfLines={2}>
                {t("packing.bring", { items: packing.text })}
              </AppText>
            ) : null}
          </View>
          {change ? <Ionicons name="create-outline" size={16} color={colors.primary} /> : null}
        </Pressable>
        {packing?.onPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(packing.text ? "packing.title" : "packing.add")}
            onPress={packing.onPress}
            style={({ pressed }) => ({
              width: 44,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Ionicons
              name={packing.text ? "bag-handle" : "bag-handle-outline"}
              size={18}
              color={colors.primary}
            />
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Pressable
          accessibilityRole={onOpenDay ? "button" : undefined}
          accessibilityLabel={[
            date.toLocaleDateString(locale, { dateStyle: "full" }),
            onOpenDay && t("calendar.openDay"),
          ].filter(Boolean).join(". ")}
          disabled={!onOpenDay}
          onPress={onOpenDay}
          hitSlop={6}
          style={({ pressed }) => ({
            width: 44,
            height: 64,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radius.sm,
            backgroundColor: isToday ? colors.primary : pressed ? colors.surfaceSunken : "transparent",
          })}
        >
          <AppText
            variant="caption"
            tone="secondary"
            style={isToday ? { color: colors.onPrimary } : undefined}
          >
            {date.toLocaleDateString(locale, { weekday: "short" })}
          </AppText>
          <AppText
            variant="subhead"
            style={isToday ? { color: colors.onPrimary } : undefined}
          >
            {date.getDate()}
          </AppText>
          {/* The months above may have been scrolled to another one. */}
          <AppText
            variant="caption"
            tone="secondary"
            style={isToday ? { color: colors.onPrimary } : undefined}
          >
            {date.toLocaleDateString(locale, { month: "short" }).replace(".", "")}
          </AppText>
        </Pressable>

        <View style={{ flex: 1, gap: 2 }}>
          {custody.length > 0 ? (
            <View style={{ gap: 2 }}>
              <RowGroup>
                {custody
                  .filter((line) => line.changed)
                  .map((line) =>
                    renderHandover({ ...line, text: line.shortText, spoken: line.text }),
                  )}
              </RowGroup>
              {custody
                .filter((line) => !line.changed)
                .map((line) => (
                  <AppText
                    key={line.key}
                    variant="footnote"
                    weight="600"
                    tone={line.mine ? "primary" : "secondary"}
                  >
                    {line.shortText}
                  </AppText>
                ))}
            </View>
          ) : null}

          {written}

          {waiting.map((line) => (
            <Pressable
              key={line.key}
              accessibilityRole={onOpenWaiting ? "button" : undefined}
              disabled={!onOpenWaiting}
              onPress={onOpenWaiting}
              hitSlop={{ top: 4, bottom: 4 }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.sm,
                minHeight: 36,
                marginTop: 2,
                paddingHorizontal: spacing.sm,
                borderRadius: radius.sm,
                backgroundColor: colors.warningSoft,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ionicons name="hourglass-outline" size={14} color={colors.warning} />
              <AppText variant="footnote" weight="600" style={{ flex: 1, color: colors.warning }}>
                {line.text}
              </AppText>
            </Pressable>
          ))}

          {notes.map((note) => (
            <AppText key={note} variant="footnote" tone="danger">
              {note}
            </AppText>
          ))}

          {events.length === 0 && !todos ? (
            <Pressable
              accessibilityRole={onAdd ? "button" : undefined}
              accessibilityLabel={[t("home.nothingPlanned"), onAdd && t("calendar.addOrChange")]
                .filter(Boolean)
                .join(". ")}
              disabled={!onAdd}
              onPress={onAdd}
              style={({ pressed }) => ({
                minHeight: 32,
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <AppText variant="footnote" tone="muted">
                {t("home.nothingPlanned")}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Below the date and not beside it, so they get the whole width. */}
      {todos}
      <RowGroup>{rows.map((row) => row.node)}</RowGroup>
    </View>
  );
}

function EventRow({
  event,
  showChildNames,
  onPress,
}: {
  event: AgendaEvent;
  showChildNames: boolean;
  onPress?: () => void;
}) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const holdToCancel = useHoldToCancel();
  const { pressProps, fill } = useHold(onPress && holdToCancel(event));
  const details = [
    event.isWaiting && t("offline.waiting"),
    event.isCancelled && t("calendar.cancelled"),
    event.isDeclined && t("calendar.declined"),
    event.isPending && t("calendar.notApproved"),
    event.isLapsed && t("calendar.lapsed"),
    event.daysLabel,
    event.isRecurring && t("calendar.repeats"),
    event.pausesActivities && t("calendar.activitiesPaused"),
    event.source.phone_event_id && t("phoneCalendar.title"),
    event.location?.trim(),
  ].filter(Boolean);

  return (
    <Pressable
      {...pressProps}
      accessibilityRole={onPress ? "button" : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 48,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        backgroundColor: event.isDeclined || event.isCancelled
          ? colors.dangerSoft
          : event.isPending || event.isWaiting || event.isLapsed
            ? colors.canvas
            : colors.surface,
        overflow: "hidden",
        opacity: event.isLapsed ? FADED : pressed ? 0.7 : 1,
      })}
    >
      {fill}
      <View style={{ minWidth: 40 }}>
        {isAllDay(event) ? (
          <AppText variant="caption" tone="secondary">
            {t("calendar.allDay")}
          </AppText>
        ) : (
          <>
            <AppText variant="caption" weight="600">
              {event.startLabel}
            </AppText>
            <AppText variant="caption" tone="muted">
              {event.endLabel}
            </AppText>
          </>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <AppText
          variant="callout"
          weight="600"
          numberOfLines={2}
          style={event.isDeclined || event.isCancelled ? { textDecorationLine: "line-through" } : undefined}
        >
          {event.title}
        </AppText>
        {details.length > 0 ? (
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {details.join(" · ")}
          </AppText>
        ) : null}
        {event.people.length > 1 ? <EventPeople people={event.people} /> : null}
      </View>
      {event.people.length > 1 ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "35%" }}>
          <View
            style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: event.childColor }}
          />
          {showChildNames ? (
            <AppText
              variant="caption"
              tone="secondary"
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {event.childName}
            </AppText>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}
