import { getChildCalendarColor } from "@/constants/ChildColors";
import { useUpcomingEvents } from "@/hooks/queries/useUpcomingEvents";
import { useTheme } from "@/hooks/useTheme";
import { ageLabel, toDate } from "@/lib/dateUtils";
import { getLocale, useLanguage } from "@/lib/i18n";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Avatar, ScreenHeader } from "./ui";

interface ChildMenuProps {
  child: Child;
  onBack: () => void;
  onCalendar: () => void;
  onEconomics: () => void;
  onActivities: () => void;
  onContacts: () => void;
  onCustody: () => void;
  onEdit: () => void;
  /** Left out when there is no other child to copy from. */
  onCopy?: () => void;
}

/** Everything about one child, as a list short enough not to scroll. */
export default function ChildMenu({
  child,
  onBack,
  onCalendar,
  onEconomics,
  onActivities,
  onContacts,
  onCustody,
  onEdit,
  onCopy,
}: ChildMenuProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const next = useNextEventText(child.id);

  const rows: {
    title: string;
    caption?: string | null;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  }[] = [
    { title: t("child.calendar"), caption: next, icon: "calendar-outline", onPress: onCalendar },
    { title: t("child.custody"), icon: "swap-horizontal", onPress: onCustody },
    { title: t("child.activities"), icon: "repeat-outline", onPress: onActivities },
    { title: t("child.expenses"), icon: "wallet-outline", onPress: onEconomics },
    { title: t("child.contacts"), icon: "people-outline", onPress: onContacts },
    ...(onCopy
      ? [{ title: t("copy.menu"), icon: "copy-outline" as const, onPress: onCopy }]
      : []),
  ];

  const card = {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader title={child.name} showBack onBack={onBack} large />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: tabBarHeight + 24,
          gap: spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("child.settings")}. ${t("child.settingsCaption")}`}
          onPress={onEdit}
          style={({ pressed }) => ({
            ...card,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            padding: spacing.md,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <Avatar
            uri={child.avatar_url}
            name={child.name}
            size={52}
            color={getChildCalendarColor(child.id, child.color)}
          />
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {[ageLabel(child.date_of_birth), t("child.settings")].filter(Boolean).join(" · ")}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {t("child.settingsCaption")}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
        </Pressable>

        <View style={{ ...card, overflow: "hidden" }}>
          {rows.map((row, index) => (
            <Pressable
              key={row.title}
              accessibilityRole="button"
              accessibilityLabel={[row.title, row.caption].filter(Boolean).join(". ")}
              onPress={row.onPress}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                minHeight: 60,
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.sm,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: colors.line,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ionicons name={row.icon} size={22} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="600">
                  {row.title}
                </AppText>
                {row.caption ? (
                  <AppText variant="caption" tone="secondary" numberOfLines={1}>
                    {row.caption}
                  </AppText>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** "Next up: Football, tomorrow 15:00". Null when there is nothing, or nothing loaded. */
function useNextEventText(childId: string): string | null {
  const { t } = useLanguage();
  const { data } = useUpcomingEvents(childId || undefined);
  const next = data?.[0];
  // The saved copy of the list has dates as text.
  const start = toDate(next?.startTime);
  if (!next || !start) return null;

  const now = new Date();
  const isDay = (offset: number) =>
    start.toDateString() ===
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).toDateString();
  const day = isDay(0)
    ? t("date.today")
    : isDay(1)
      ? t("date.tomorrow")
      : start.toLocaleDateString(getLocale(), { weekday: "short", day: "numeric", month: "short" });
  const time = start.toLocaleTimeString(getLocale(), { hour: "numeric", minute: "2-digit" });
  return `${t("calendar.nextUp")}: ${next.activityName} · ${day.toLocaleLowerCase(getLocale())} ${time}`;
}
