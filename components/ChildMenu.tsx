import { getChildCalendarColor } from "@/constants/ChildColors";
import { useUpcomingEvents } from "@/hooks/queries/useUpcomingEvents";
import { useIsKid } from "@/hooks/queries/useKids";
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

/** Everything about one child, in boxes small enough not to scroll. */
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
  // With an account of their own, a child sees the family but does not run it.
  const isKid = useIsKid(child.id);

  const boxes: {
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  }[] = [
    ...(isKid
      ? []
      : [{ title: t("child.custody"), icon: "swap-horizontal" as const, onPress: onCustody }]),
    { title: t("child.activities"), icon: "repeat-outline", onPress: onActivities },
    { title: t("child.expenses"), icon: "wallet-outline", onPress: onEconomics },
    { title: t("child.contacts"), icon: "people-outline", onPress: onContacts },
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
          paddingHorizontal: spacing.page,
          paddingBottom: tabBarHeight + 24,
          gap: spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          disabled={isKid}
          accessibilityLabel={
            isKid ? child.name : `${t("child.settings")}. ${t("child.settingsCaption")}`
          }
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
              {[ageLabel(child.date_of_birth), !isKid && t("child.settings")]
                .filter(Boolean)
                .join(" · ")}
            </AppText>
            {isKid ? null : (
              <AppText variant="caption" tone="secondary">
                {t("child.settingsCaption")}
              </AppText>
            )}
          </View>
          {isKid ? null : (
            <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[t("child.calendar"), next].filter(Boolean).join(". ")}
          onPress={onCalendar}
          style={({ pressed }) => ({
            ...card,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            padding: spacing.md,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <BoxIcon name="calendar-outline" />
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {t("child.calendar")}
            </AppText>
            {next ? (
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {next}
              </AppText>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
        </Pressable>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
          {boxes.map((box) => (
            <Pressable
              key={box.title}
              accessibilityRole="button"
              onPress={box.onPress}
              style={({ pressed }) => ({
                ...card,
                // Two on each row, with room for the gap.
                flexBasis: "40%",
                flexGrow: 1,
                gap: spacing.sm,
                padding: spacing.md,
                opacity: pressed ? 0.9 : 1,
              })}
            >
              <BoxIcon name={box.icon} />
              <AppText variant="callout" weight="600">
                {box.title}
              </AppText>
            </Pressable>
          ))}
        </View>

        {onCopy && !isKid ? (
          <Pressable
            accessibilityRole="button"
            onPress={onCopy}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing.sm,
              minHeight: 44,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Ionicons name="copy-outline" size={16} color={colors.primary} />
            <AppText variant="footnote" weight="600" tone="primary">
              {t("copy.menu")}
            </AppText>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

function BoxIcon({ name }: { name: keyof typeof Ionicons.glyphMap }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: 11,
        backgroundColor: colors.primarySoft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={name} size={19} color={colors.primary} />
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
