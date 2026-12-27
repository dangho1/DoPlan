import { AppText, Chip, EmptyState } from "@/components/ui";
import { useShownDays, type ShownDays } from "@/hooks/useShownDays";
import { useTheme } from "@/hooks/useTheme";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { toggleShownChild } from "@/lib/calendar/severalChildren";
import { getDaysInMonth } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import React, { useImperativeHandle, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { getMyCustodyLanes, MonthStrip, WEEK_NUMBER_WIDTH } from "./MonthStrip";
import { waitingDayStyle } from "./waitingDay";

// What the calendar and the choice of days in a form are both made of, so that
// they always look and work the same.

// Narrow, so that the days get the width of the screen.
const MONTH_EDGE = 4;

export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Days after one another, month by month, as each month is loaded on its own. */
export function daysByMonth(days: readonly Date[]): Date[][] {
  const months: Date[][] = [];
  days.forEach((day) => {
    const last = months[months.length - 1];
    if (last?.[0].getMonth() === day.getMonth()) last.push(day);
    else months.push([day]);
  });
  return months;
}

/** The title, on its own so that rolling past months draws nothing else again. */
export function ShownMonth({
  ref,
  initial,
  children,
}: {
  ref: React.Ref<(month: Date) => void>;
  initial: Date;
  children: (month: Date) => React.ReactNode;
}) {
  const [month, setMonth] = useState(initial);
  useImperativeHandle(ref, () => setMonth, []);
  return children(month);
}

/** Days in one month, which is loaded when it is not there yet. */
export function DaysOfMonth({
  children,
  ...options
}: Parameters<typeof useShownDays>[0] & { children: (days: ShownDays) => React.ReactNode }) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const offline = useIsOffline();
  const days = useShownDays(options);
  const { data, isError, refetch } = days.calendar;
  if (data) return children(days);
  if (offline) {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title={t("offline.nothingSaved")}
        message={t("offline.nothingSavedBody")}
      />
    );
  }
  return isError ? (
    <EmptyState
      icon="alert-circle-outline"
      title={t("calendar.loadError")}
      message={t("calendar.retryHint")}
      actionLabel={t("calendar.retry")}
      onAction={() => void refetch()}
    />
  ) : (
    <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
  );
}

/** Back to today, next to the name of the month. */
export function TodayButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("home.today")}
      onPress={onPress}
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
  );
}

/** Whose days are shown: everyone's, or only those picked. */
export function ChildFilter({
  shownDays: { children, childColorMap, showsAll, pickedPersonal },
  childId,
  shownChildIds,
  onChange,
}: {
  shownDays: ShownDays;
  childId?: string;
  shownChildIds: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const childIds = children.map((child) => child.id);
  const toggle = (id: string) =>
    onChange(toggleShownChild([...shownChildIds], id, childId ? childIds : [...childIds, PERSONAL_ID]));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, marginBottom: spacing.md }}
      contentContainerStyle={{ paddingHorizontal: spacing.page, gap: spacing.sm }}
    >
      <Chip
        label={t("calendar.allChildren")}
        selected={showsAll}
        onPress={() => onChange([])}
      />
      {children.map((child) => (
        <Chip
          key={child.id}
          label={child.name}
          selected={shownChildIds.includes(child.id)}
          color={childColorMap[child.id]?.color}
          onPress={() => toggle(child.id)}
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
          onPress={() => toggle(PERSONAL_ID)}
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
  );
}

/** What the days with a dashed edge mean. */
export function WaitingLegend() {
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <View
        style={{ width: 16, height: 14, borderRadius: 4, ...waitingDayStyle(colors.warning) }}
      />
      <AppText variant="caption" tone="secondary">
        {t("calendar.waitingTitle")}
      </AppText>
    </View>
  );
}

type MonthCardProps = Omit<React.ComponentProps<typeof MonthStrip>, "daysFromLeft"> & {
  shownDays: ShownDays;
  /** How far the card is from the left edge of the screen. */
  left: number;
};

/** The months in one list that rolls, with the weekdays above and what the marks mean below. */
export function MonthCard({
  ref,
  shownDays,
  userId,
  childId,
  shownChildIds,
  selectedDate,
  pickedRange,
  locale,
  dragging,
  left,
  onTapDay,
  onDragStart,
  onDragDays,
  onDragEnd,
  onShowMonth,
}: MonthCardProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const { anyWaiting, childColorMap } = shownDays;
  const cells = getDaysInMonth(selectedDate);
  const anyHandover = cells.some(
    (cell) =>
      cell.isCurrentMonth && shownDays.hasHandover(shownDays.getCustodyText(cell.date)),
  );
  const childrenWithYou = [
    ...new Set(
      cells
        .filter((cell) => cell.isCurrentMonth)
        .flatMap((cell) => 
          getMyCustodyLanes(shownDays, userId, cell.date).map((lane) => lane.childId),
        ),
    ),
  ];

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.line,
        paddingVertical: spacing.md,
        paddingHorizontal: MONTH_EDGE,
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
      <MonthStrip
        ref={ref}
        userId={userId}
        childId={childId}
        shownChildIds={shownChildIds}
        selectedDate={selectedDate}
        pickedRange={pickedRange}
        locale={locale}
        dragging={dragging}
        daysFromLeft={left + MONTH_EDGE + WEEK_NUMBER_WIDTH}
        onTapDay={onTapDay}
        onDragStart={onDragStart}
        onDragDays={onDragDays}
        onDragEnd={onDragEnd}
        onShowMonth={onShowMonth}
      />
      {childrenWithYou.length > 0 || anyHandover || anyWaiting ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            columnGap: spacing.md,
            rowGap: spacing.xs,
            marginTop: spacing.sm,
            paddingHorizontal: spacing.sm,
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
          {anyWaiting ? <WaitingLegend /> : null}
        </View>
      ) : null}
    </View>
  );
}
