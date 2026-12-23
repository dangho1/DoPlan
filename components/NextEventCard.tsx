import { useUpcomingEvents, type UpcomingEventItem } from "@/hooks/queries/useUpcomingEvents";
import { useTheme } from "@/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { AppText, Card } from "./ui";
import { toDate } from "@/lib/dateUtils";
import { getLocale, translate } from "@/lib/i18n";

interface NextEventCardProps {
  childId: string | undefined;
  onPress: () => void;
}

interface RelativeDayInfo {
  label: string;
  isToday: boolean;
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

function getRelativeDayInfo(date: Date, now: Date): RelativeDayInfo {
  const diffDays = Math.round(
    (startOfDay(date).getTime() - startOfDay(now).getTime()) / 86400000,
  );

  if (diffDays <= 0) return { label: translate("date.today"), isToday: true };
  if (diffDays === 1) return { label: translate("date.tomorrow"), isToday: false };
  if (diffDays <= 6)
    return {
      label: translate("date.inDays", { count: `${diffDays}` }),
      isToday: false,
    };

  return {
    label: date.toLocaleDateString(getLocale(), {
      weekday: "short",
      month: "short",
      day: "numeric",
    }),
    isToday: false,
  };
}

const formatTime = (date: Date) =>
  date.toLocaleTimeString(getLocale(), { hour: "numeric", minute: "2-digit" });

export default function NextEventCard({ childId, onPress }: NextEventCardProps) {
  const { colors, spacing, radius } = useTheme();
  const { data: upcomingEvents, isLoading, isError } = useUpcomingEvents(childId);

  if (!childId) return null;

  if (isLoading) {
    return (
      <Card style={{ alignItems: "center", paddingVertical: spacing.xxl }}>
        <ActivityIndicator color={colors.primary} />
      </Card>
    );
  }

  if (isError) {
    return (
      <Card style={{ alignItems: "center", paddingVertical: spacing.xxl }}>
        <AppText variant="footnote" tone="secondary">
          {translate("event.loadFailed")}
        </AppText>
      </Card>
    );
  }

  // Without internet and never loaded: say nothing rather than "nothing planned".
  if (!upcomingEvents) return null;

  // The persisted query cache restores Dates as ISO strings (see toDate).
  const events: UpcomingEventItem[] = upcomingEvents.map((event) => ({
    ...event,
    startTime: toDate(event.startTime) ?? new Date(),
    endTime: toDate(event.endTime) ?? new Date(),
  }));
  const nextEvent: UpcomingEventItem | undefined = events[0];
  const rest = events.slice(1);

  if (!nextEvent) {
    return (
      <Card onPress={onPress} style={{ marginBottom: spacing.lg }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: colors.surfaceSunken,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="calendar-outline" size={20} color={colors.inkTertiary} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {translate("event.noneUpcoming")}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {translate("event.openCalendarHint")}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
        </View>
      </Card>
    );
  }

  const now = new Date();
  const dayInfo = getRelativeDayInfo(nextEvent.startTime, now);

  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Card onPress={onPress}>
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.sm }}>
          <AppText variant="caption" tone="secondary" style={{ flex: 1 }}>
            {translate("calendar.nextUp")}
          </AppText>
          <Ionicons name="chevron-forward" size={16} color={colors.inkTertiary} />
        </View>

        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.md }}>
          <View
            style={{
              backgroundColor: dayInfo.isToday ? colors.primarySoft : colors.surfaceSunken,
              borderRadius: radius.sm,
              paddingHorizontal: 10,
              paddingVertical: 6,
              minWidth: 72,
              alignItems: "center",
            }}
          >
            <AppText
              variant="caption"
              tone={dayInfo.isToday ? "primary" : "secondary"}
              weight="700"
            >
              {dayInfo.label}
            </AppText>
          </View>

          <View style={{ flex: 1 }}>
            <AppText variant="subhead" numberOfLines={1}>
              {nextEvent.activityName}
            </AppText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 }}>
              <Ionicons
                name={nextEvent.isRecurring ? "repeat-outline" : "time-outline"}
                size={14}
                color={colors.inkSecondary}
              />
              <AppText variant="footnote" tone="secondary">
                {formatTime(nextEvent.startTime)} – {formatTime(nextEvent.endTime)}
              </AppText>
            </View>
            {nextEvent.location ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
                <Ionicons name="location-outline" size={14} color={colors.inkSecondary} />
                <AppText variant="footnote" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
                  {nextEvent.location}
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
      </Card>

      {rest.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm, paddingTop: spacing.sm }}
        >
          {rest.map((item) => {
            const info = getRelativeDayInfo(item.startTime, now);
            return (
              <Card
                key={item.id}
                onPress={onPress}
                style={{ width: 150, padding: spacing.md }}
              >
                <AppText
                  variant="caption"
                  tone={info.isToday ? "primary" : "muted"}
                  weight="600"
                >
                  {info.label}
                </AppText>
                <AppText variant="footnote" weight="600" numberOfLines={1} style={{ marginTop: 2 }}>
                  {item.activityName}
                </AppText>
                <AppText variant="caption" tone="secondary" style={{ marginTop: 2 }}>
                  {formatTime(item.startTime)}
                </AppText>
              </Card>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}
