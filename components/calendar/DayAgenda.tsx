import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText } from "@/components/ui";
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
  isPending: boolean;
  /** A co-parent declined it; it stays visible, marked (DOP-189). */
  isDeclined?: boolean;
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
  };
};

export type CustodyLine = {
  key: string;
  text: string;
  mine: boolean;
  /** A handover without a time, which `text` says. */
  changed: boolean;
  childIds: string[];
};
export type HandoverLine = { key: string; timeLabel: string; text: string; childIds: string[] };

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
  packingFor: (childIds: string[]) => Packing | null;
  /** Opens a change for this day only, or nothing for who may not make one. */
  changeHandoverFor: (childIds: string[]) => (() => void) | undefined;
  /** Holiday and birthdays. */
  notes: string[];
  onOpenDay: () => void;
  onOpenEvent: (event: AgendaEvent) => void;
  onAdd: () => void;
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
  packingFor,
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
    const details = [
      event.isWaiting && t("offline.waiting"),
      event.isDeclined && t("calendar.declined"),
      event.isPending && t("calendar.notApproved"),
      event.daysLabel,
      event.isRecurring && t("calendar.repeats"),
      event.source.phone_event_id && t("phoneCalendar.title"),
      event.location?.trim(),
    ].filter(Boolean);

    return (
      <Pressable
        key={event.id}
        accessibilityRole="button"
        onPress={() => onOpenEvent(event)}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.md,
          minHeight: 48,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderRadius: radius.md,
          borderWidth: 1,
          borderStyle: event.isPending || event.isDeclined || event.isWaiting ? "dashed" : "solid",
          borderColor: event.isDeclined
            ? colors.danger
            : event.isPending
              ? colors.lineStrong
              : colors.line,
          backgroundColor: event.isDeclined
            ? colors.dangerSoft
            : event.isPending
              ? "transparent"
              : colors.surface,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View style={{ minWidth: 44 }}>
          {isAllDay(event) ? (
            <AppText variant="footnote" tone="secondary">
              {t("calendar.allDay")}
            </AppText>
          ) : (
            <>
              <AppText variant="footnote" weight="600">
                {event.startLabel}
              </AppText>
              <AppText variant="footnote" tone="muted">
                {event.endLabel}
              </AppText>
            </>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <AppText
            variant="body"
            weight="600"
            numberOfLines={2}
            style={event.isDeclined ? { textDecorationLine: "line-through" } : undefined}
          >
            {event.title}
          </AppText>
          {details.length > 0 ? (
            <AppText variant="footnote" tone="secondary" numberOfLines={1}>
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
                variant="footnote"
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

  function renderHandover({
    key,
    timeLabel,
    text,
    childIds,
  }: Omit<HandoverLine, "timeLabel"> & { timeLabel?: string }) {
    const packing = packingFor(childIds);
    const change = changeHandoverFor(childIds);
    const inset = timeLabel ? spacing.md : spacing.sm;
    return (
      <View
        key={key}
        style={{ borderRadius: radius.md, backgroundColor: colors.primarySoft, overflow: "hidden" }}
      >
        <Pressable
          accessible
          accessibilityRole={change ? "button" : undefined}
          accessibilityHint={change ? t("custody.changeResponsibility") : undefined}
          disabled={!change}
          onPress={change}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            minHeight: 40,
            paddingHorizontal: inset,
            paddingVertical: spacing.sm,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          {timeLabel ? (
            <AppText variant="footnote" weight="600" tone="primary" style={{ minWidth: 44 }}>
              {timeLabel}
            </AppText>
          ) : null}
          <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
          <AppText variant="callout" weight="600" tone="primary" style={{ flex: 1 }}>
            {text}
          </AppText>
          {change ? <Ionicons name="create-outline" size={16} color={colors.primary} /> : null}
        </Pressable>
        {packing ? (
          <Pressable
            accessible
            accessibilityRole={packing.onPress ? "button" : undefined}
            disabled={!packing.onPress}
            onPress={packing.onPress}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              minHeight: 40,
              paddingHorizontal: inset,
              paddingVertical: spacing.sm,
              borderTopWidth: 1,
              borderTopColor: colors.line,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            {/* In line with the arrows above. */}
            {timeLabel ? <View style={{ minWidth: 44 }} /> : null}
            <Ionicons name="bag-handle-outline" size={16} color={colors.primary} />
            <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
              {packing.text ? t("packing.bring", { items: packing.text }) : t("packing.add")}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm, paddingVertical: spacing.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${date.toLocaleDateString(locale, { dateStyle: "full" })}. ${t("calendar.openDay")}`}
          onPress={onOpenDay}
          hitSlop={6}
          style={({ pressed }) => ({
            minWidth: 48,
            minHeight: 70,
            paddingHorizontal: 4,
            paddingVertical: spacing.xs,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radius.sm,
            backgroundColor: isToday ? colors.primary : pressed ? colors.surfaceSunken : "transparent",
          })}
        >
          <AppText
            variant="footnote"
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
            variant="footnote"
            tone="secondary"
            style={isToday ? { color: colors.onPrimary } : undefined}
          >
            {date.toLocaleDateString(locale, { month: "short" }).replace(".", "")}
          </AppText>
        </Pressable>

        <View style={{ flex: 1, gap: 2 }}>
          {custody.length > 0 ? (
            <View style={{ gap: 2 }}>
              {custody.map((line) =>
                line.changed ? (
                  renderHandover(line)
                ) : (
                  <AppText
                    key={line.key}
                    variant="callout"
                    weight="600"
                    tone={line.mine ? "primary" : "secondary"}
                  >
                    {line.text}
                  </AppText>
                ),
              )}
            </View>
          ) : null}

          {notes.map((note) => (
            <AppText key={note} variant="callout" tone="danger">
              {note}
            </AppText>
          ))}

          {events.length === 0 && !todos ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t("home.nothingPlanned")}. ${t("calendar.addOrChange")}`}
              onPress={onAdd}
              style={({ pressed }) => ({
                minHeight: 32,
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <AppText variant="callout" tone="muted">
                {t("home.nothingPlanned")}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Below the date and not beside it, so they get the whole width. */}
      {todos}
      {rows.map((row) => row.node)}
    </View>
  );
}
