import { AppText, Card, Section } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { subscribeLink } from "@/lib/calendar/calendarLink";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, Linking, Platform, Pressable, Share, View } from "react-native";

/** Puts DoPlan in Apple's calendar, Google's or Outlook, with the private link. */
export function CalendarLinkRows({
  link,
  onReplace,
  disabled,
}: {
  link: string;
  onReplace: () => void;
  disabled: boolean;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const share = (steps: string) => void Share.share({ message: `${steps}\n\n${link}` });

  const rows: {
    icon: React.ComponentProps<typeof Ionicons>["name"];
    label: string;
    hint: string;
    onPress: () => void;
  }[] = [
    ...(Platform.OS === "ios"
      ? [
          {
            icon: "logo-apple" as const,
            label: t("calendarLink.apple"),
            hint: t("calendarLink.appleHint"),
            onPress: () =>
              void Linking.openURL(subscribeLink(link)).catch(() =>
                Alert.alert(t("phoneCalendar.failed"), t("common.tryAgain")),
              ),
          },
        ]
      : []),
    {
      icon: "logo-google",
      label: t("calendarLink.google"),
      hint: t("calendarLink.computerHint"),
      onPress: () => share(t("calendarLink.googleSteps")),
    },
    {
      icon: "mail-outline",
      label: "Outlook",
      hint: t("calendarLink.computerHint"),
      onPress: () => share(t("calendarLink.outlookSteps")),
    },
    {
      icon: "refresh-outline",
      label: t("calendarLink.replace"),
      hint: t("calendarLink.replaceHint"),
      onPress: () =>
        Alert.alert(t("calendarLink.replace"), t("calendarLink.replaceBody"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("calendarLink.replace"), style: "destructive", onPress: onReplace },
        ]),
    },
  ];

  return (
    <Section title={t("calendarLink.addTo")} description={t("calendarLink.secret")}>
      <Card>
        {rows.map((row, index) => (
          <Pressable
            key={row.label}
            accessibilityRole="button"
            disabled={disabled}
            onPress={row.onPress}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              paddingVertical: spacing.md,
              borderTopWidth: index === 0 ? 0 : 1,
              borderTopColor: colors.line,
              opacity: pressed || disabled ? 0.6 : 1,
            })}
          >
            <Ionicons name={row.icon} size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout">{row.label}</AppText>
              <AppText variant="caption" tone="secondary">
                {row.hint}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
          </Pressable>
        ))}
      </Card>
    </Section>
  );
}
