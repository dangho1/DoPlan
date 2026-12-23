import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";

export type AgendaEvent = {
  id: string;
  childId: string;
  childName: string;
  childColor: string;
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

export type CustodyLine = { key: string; text: string; mine: boolean; changed: boolean };
export type HandoverLine = { key: string; timeLabel: string; text: string };

interface DayAgendaProps {
  date: Date;
  locale: string;
  isToday: boolean;
  /** Names on every event are noise when only one child is shown. */
  showChildNames: boolean;
  events: AgendaEvent[];
  custody: CustodyLine[];
  handovers: HandoverLine[];
  /** Holiday and birthdays. */
  notes: string[];
  onOpenDay: () => void;
  onChangeCustody: () => void;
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
  notes,
  onOpenDay,
  onChangeCustody,
  onOpenEvent,
  onAdd,
  todos,
}: DayAgendaProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();

  const isAllDay = (event: AgendaEvent) =>
    event.startLabel === "00:00" && event.endLabel === "23:59";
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
            style={event.isDeclined ? { textDecorationLine: "line-through" } : undefined}
          >
            {event.title}
          </AppText>
          {details.length > 0 ? (
            <AppText variant="caption" tone="secondary" numberOfLines={1}>
              {details.join(" · ")}
            </AppText>
          ) : null}
        </View>
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "35%" }}
        >
          <View
            style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: event.childColor }}
          />
          {showChildNames ? (
            <AppText variant="caption" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
              {event.childName}
            </AppText>
          ) : null}
        </View>
      </Pressable>
    );
  }

  function renderHandover(handover: HandoverLine) {
    return (
      <View
        key={handover.key}
        accessible
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          borderRadius: radius.md,
          backgroundColor: colors.primarySoft,
        }}
      >
        <AppText variant="caption" weight="600" tone="primary" style={{ minWidth: 40 }}>
          {handover.timeLabel}
        </AppText>
        <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
        <AppText variant="footnote" weight="600" tone="primary" style={{ flex: 1 }}>
          {handover.text}
        </AppText>
      </View>
    );
  }

  return (
    <View
      style={{ flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${date.toLocaleDateString(locale, { dateStyle: "full" })}. ${t("calendar.openDay")}`}
        onPress={onOpenDay}
        hitSlop={6}
        style={({ pressed }) => ({
          width: 44,
          height: 52,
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
      </Pressable>

      <View style={{ flex: 1, gap: 6 }}>
        {custody.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${custody.map((line) => line.text).join(". ")}. ${t("calendar.changeCustody")}`}
            onPress={onChangeCustody}
            hitSlop={{ top: 6, bottom: 6 }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              minHeight: 28,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View style={{ flex: 1 }}>
              {custody.map((line) => (
                <AppText
                  key={line.key}
                  variant="footnote"
                  weight="600"
                  tone={line.mine ? "primary" : "secondary"}
                >
                  {line.changed ? t("calendar.handoverDay", { text: line.text }) : line.text}
                </AppText>
              ))}
            </View>
            <Ionicons name="create-outline" size={16} color={colors.inkTertiary} />
          </Pressable>
        ) : null}

        {notes.map((note) => (
          <AppText key={note} variant="footnote" tone="danger">
            {note}
          </AppText>
        ))}

        {todos}

        {rows.map((row) => row.node)}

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
            <AppText variant="footnote" tone="muted">
              {t("home.nothingPlanned")}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
