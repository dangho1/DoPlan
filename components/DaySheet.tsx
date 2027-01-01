import { FADED } from "@/constants/theme";
import { DayChoices, type AddFormKind } from "@/components/calendar/AddChoices";
import type { AgendaEvent } from "@/components/calendar/DayAgenda";
import { TodoRows } from "@/components/todos/TodoRows";
import type { FamilyChild } from "@/hooks/queries/useFamilyCalendar";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useTodos } from "@/hooks/queries/useTodos";
import { useFamilyDays } from "@/hooks/useFamilyDays";
import { useHoldToCancel } from "@/hooks/useCancelEvent";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { isAllDay } from "@/lib/calendar/eventDays";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText, Sheet, useHold } from "./ui";

/** One day with everything on it; a tap on a row changes that very thing. */
export function DaySheet({
  date,
  userId,
  visible,
  onClose,
  onOpenEvent,
  onChangeCustody,
  onAdd,
  children: forms,
}: {
  date: Date;
  userId: string | undefined;
  visible: boolean;
  onClose: () => void;
  onOpenEvent: (event: AgendaEvent) => void;
  onChangeCustody: (child: FamilyChild) => void;
  onAdd: (kind: AddFormKind) => void;
  /** The forms these open. They are inside, as iOS shows one sheet over another only then. */
  children?: React.ReactNode;
}) {
  const { spacing } = useTheme();
  const { t } = useLanguage();
  const { children, childColorMap, getEventsForDate, getCustodyText, getNotesForDate } =
    useFamilyDays(userId, date);
  const { todos } = useTodos(userId);
  const kidOf = useKidChildIds();
  const { hasCustody, custodyOf } = useHousehold();
  const childrenWithDays = hasCustody ? children.filter((child) => custodyOf(child.id)) : [];
  const holdToCancel = useHoldToCancel();
  const dateKey = formatLocalDateKey(date);
  const dueTodos = todos.filter((todo) => todo.due_date === dateKey);
  const events = getEventsForDate(date);
  const title = date.toLocaleDateString(getLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const heading = (text: string) => (
    <AppText variant="label" tone="secondary" accessibilityRole="header">
      {text}
    </AppText>
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title.charAt(0).toUpperCase() + title.slice(1)}
      subtitle={getNotesForDate(date).join(" · ") || undefined}
      footer={
        <View style={{ gap: spacing.sm }}>
          {heading(t("home.addToDay"))}
          <DayChoices range={{ from: dateKey, to: dateKey }} onChoose={onAdd} />
        </View>
      }
    >
      <View style={{ gap: spacing.sm }}>
        {childrenWithDays.length > 0 ? heading(t("home.whoHasChildren")) : null}
        {childrenWithDays.map((child) => {
          const { custody, handovers, waiting } = getCustodyText(date, [child]);
          const lines = [
            ...custody.map((line) => line.text),
            ...handovers.map((handover) => `${handover.timeLabel} ${handover.text}`),
            ...waiting.map((line) => line.text),
          ];
          return (
            <Row
              key={child.id}
              color={childColorMap[child.id]?.color}
              title={child.name.trim()}
              detail={lines.join("\n") || t("home.noCustody")}
              onPress={kidOf.includes(child.id) ? undefined : () => onChangeCustody(child)}
            />
          );
        })}

        {events.length > 0 ? (
          <View style={{ marginTop: spacing.sm }}>{heading(t("home.events"))}</View>
        ) : null}
        {events.map((event) => (
          <Row
            key={event.id}
            color={event.childColor}
            title={event.title}
            struck={event.isDeclined || event.isCancelled}
            faded={event.isLapsed}
            detail={[
              isAllDay(event) ? t("calendar.allDay") : `${event.startLabel}–${event.endLabel}`,
              event.childName,
              event.isWaiting && t("offline.waitingShort"),
              event.isCancelled && t("calendar.cancelled"),
              event.isDeclined && t("calendar.declined"),
              event.isPending && t("calendar.notApproved"),
              event.isLapsed && t("calendar.lapsed"),
            ]
              .filter(Boolean)
              .join(" · ")}
            hold={holdToCancel(event)}
            onPress={() => onOpenEvent(event)}
          />
        ))}

        {dueTodos.length > 0 ? (
          <>
            <View style={{ marginTop: spacing.sm }}>{heading(t("todo.title"))}</View>
            <TodoRows framed todos={dueTodos} />
          </>
        ) : null}
      </View>
      {forms}
    </Sheet>
  );
}

function Row({
  color,
  title,
  detail,
  struck = false,
  faded = false,
  hold,
  onPress,
}: {
  color?: string;
  title: string;
  detail: string;
  struck?: boolean;
  faded?: boolean;
  hold?: Parameters<typeof useHold>[0];
  /** Left out when there is nothing to change. */
  onPress?: () => void;
}) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const { pressProps, fill } = useHold(hold);
  return (
    <Pressable
      {...pressProps}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t("common.edit")}: ${title}, ${detail}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 48,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        overflow: "hidden",
        opacity: faded ? FADED : pressed ? 0.7 : 1,
      })}
    >
      {fill}
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: color ?? colors.primary,
        }}
      />
      <View style={{ flex: 1 }}>
        <AppText
          variant="callout"
          weight="600"
          numberOfLines={2}
          style={struck ? { textDecorationLine: "line-through" } : undefined}
        >
          {title}
        </AppText>
        <AppText variant="footnote" tone="secondary">
          {detail}
        </AppText>
      </View>
      {onPress ? <Ionicons name="create-outline" size={17} color={colors.primary} /> : null}
    </Pressable>
  );
}
