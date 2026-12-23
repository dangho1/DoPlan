import { getChildCalendarColor } from "@/constants/ChildColors";
import { ageLabel } from "@/lib/dateUtils";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Avatar, ScreenHeader } from "./ui";
import NextEventCard from "./NextEventCard";

interface MenuOption {
  id: string;
  title: string;
  caption: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}

interface ChildMenuProps {
  child: Child;
  onBack: () => void;
  onCalendar: () => void;
  onEconomics: () => void;
  onSettings: () => void;
  onActivities: () => void;
  onContacts: () => void;
  onCustody: () => void;
  onEdit: () => void;
  /** Left out when there is no other child to copy from. */
  onCopy?: () => void;
}

export default function ChildMenu({
  child,
  onBack,
  onCalendar,
  onEconomics,
  onSettings,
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
  const color = getChildCalendarColor(child.id, child.color);

  const menuOptions: MenuOption[] = [
    {
      id: "calendar",
      title: t("child.calendar"),
      caption: t("child.calendarCaption"),
      icon: "calendar-outline",
      onPress: onCalendar,
    },
    {
      id: "economics",
      title: t("child.expenses"),
      caption: t("child.expensesCaption"),
      icon: "wallet-outline",
      onPress: onEconomics,
    },
    {
      id: "contacts",
      title: t("child.contacts"),
      caption: t("child.contactsCaption"),
      icon: "people-outline",
      onPress: onContacts,
    },
    {
      id: "activities",
      title: t("child.activities"),
      caption: t("child.activitiesCaption"),
      icon: "repeat-outline",
      onPress: onActivities,
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader title={child.name} showBack onBack={onBack} large right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("activities.edit", { name: child.name })}
          onPress={onEdit}
          hitSlop={10}
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.line,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="pencil" size={18} color={colors.ink} />
        </Pressable>
      } />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: tabBarHeight + 24,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.lg,
            padding: spacing.lg,
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.line,
            marginBottom: spacing.lg,
          }}
        >
          <Avatar uri={child.avatar_url} name={child.name} size={64} color={color} />
          <View style={{ flex: 1 }}>
            <AppText variant="subhead">{child.name}</AppText>
            <AppText variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
              {ageLabel(child.date_of_birth)}
            </AppText>
          </View>
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: color,
            }}
          />
        </View>

        <NextEventCard childId={child.id} onPress={onCalendar} />

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
          {menuOptions.map((option) => (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityLabel={`${option.title}. ${option.caption}`}
              onPress={option.onPress}
              style={({ pressed }) => ({
                width: "47.8%",
                flexGrow: 1,
                minHeight: 132,
                padding: spacing.lg,
                borderRadius: radius.lg,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.line,
                opacity: pressed ? 0.9 : 1,
              })}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 12,
                  backgroundColor: colors.primarySoft,
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: spacing.md,
                }}
              >
                <Ionicons name={option.icon} size={20} color={colors.primary} />
              </View>
              <AppText variant="subhead">{option.title}</AppText>
              <AppText variant="caption" tone="secondary" style={{ marginTop: 3 }}>
                {option.caption}
              </AppText>
            </Pressable>
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("child.custodyCaption", { name: child.name })}
          onPress={onCustody}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            marginTop: spacing.md,
            padding: spacing.lg,
            borderRadius: radius.lg,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.line,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: colors.primarySoft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="people-outline" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="subhead">{t("child.custody")}</AppText>
            <AppText variant="caption" tone="secondary" style={{ marginTop: 2 }}>
              {t("child.custodyCaption", { name: child.name })}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
        </Pressable>

        {onCopy ? (
          <Pressable
            accessibilityRole="button"
            onPress={onCopy}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              marginTop: spacing.md,
              padding: spacing.lg,
              borderRadius: radius.lg,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.line,
              opacity: pressed ? 0.9 : 1,
            })}
          >
            <Ionicons name="copy-outline" size={20} color={colors.inkSecondary} />
            <View style={{ flex: 1 }}>
              <AppText variant="subhead">{t("copy.menu")}</AppText>
              <AppText variant="caption" tone="secondary" style={{ marginTop: 2 }}>
                {t("copy.menuCaption")}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={onSettings}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            marginTop: spacing.md,
            padding: spacing.lg,
            borderRadius: radius.lg,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.line,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <Ionicons name="settings-outline" size={20} color={colors.inkSecondary} />
          <View style={{ flex: 1 }}>
            <AppText variant="subhead">{t("child.settings")}</AppText>
            <AppText variant="caption" tone="secondary" style={{ marginTop: 2 }}>
              {t("child.settingsCaption")}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
        </Pressable>
      </ScrollView>
    </View>
  );
}
