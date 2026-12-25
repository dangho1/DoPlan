import { AppText, Card, Screen, ScreenHeader, Section } from "@/components/ui";
import {
  usePhoneCalendars,
  usePhoneCalendarSettings,
  useSavePhoneCalendarSettings,
} from "@/hooks/queries/usePhoneCalendar";
import { useAskForPhoneCalendar } from "@/hooks/useAskForPhoneCalendar";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import React from "react";
import { ScrollView, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Whether the phone's own calendar shows in DoPlan, and which parts of it. */
export default function PhoneCalendarScreen() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { data: user } = useCurrentUser();
  const { data: settings } = usePhoneCalendarSettings(user?.id);
  const save = useSavePhoneCalendarSettings(user?.id);
  const { ask, isPending } = useAskForPhoneCalendar(user?.id);
  const enabled = settings?.enabled ?? false;
  const { data: calendars } = usePhoneCalendars(enabled);
  const chosen = settings?.calendarIds ?? [];

  const row = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: spacing.md,
    paddingVertical: spacing.md,
  };
  const trackColor = { true: colors.primary, false: colors.lineStrong };

  return (
    <Screen>
      <ScreenHeader title={t("phoneCalendar.title")} showBack backFallback="/(tabs)" />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: insets.bottom + spacing.xxl,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        <Card style={{ marginBottom: spacing.xl }}>
          <View style={row}>
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                {t("phoneCalendar.show")}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {t("phoneCalendar.private")}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={t("phoneCalendar.show")}
              value={enabled}
              disabled={!settings || isPending}
              onValueChange={(value) => (value ? ask() : save.mutate({ enabled: false }))}
              trackColor={trackColor}
            />
          </View>
        </Card>

        {enabled && calendars === null ? (
          <AppText variant="footnote" tone="danger" style={{ paddingHorizontal: spacing.sm }}>
            {t("phoneCalendar.deniedBody")}
          </AppText>
        ) : null}

        {enabled && calendars ? (
          <Section title={t("phoneCalendar.which")} description={t("phoneCalendar.whichHint")}>
            <Card>
              {calendars.length === 0 ? (
                <AppText variant="footnote" tone="muted">
                  {t("phoneCalendar.none")}
                </AppText>
              ) : null}
              {calendars.map((calendar, index) => (
                <View
                  key={calendar.id}
                  style={[
                    row,
                    { borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.line },
                  ]}
                >
                  <View
                    style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: calendar.color }}
                  />
                  <View style={{ flex: 1 }}>
                    <AppText variant="callout">{calendar.title}</AppText>
                    {calendar.account ? (
                      <AppText variant="caption" tone="secondary">
                        {calendar.account}
                      </AppText>
                    ) : null}
                  </View>
                  <Switch
                    accessibilityLabel={calendar.title}
                    value={chosen.includes(calendar.id)}
                    onValueChange={(value) =>
                      save.mutate({
                        calendarIds: value
                          ? [...chosen, calendar.id]
                          : chosen.filter((id) => id !== calendar.id),
                      })
                    }
                    trackColor={trackColor}
                  />
                </View>
              ))}
            </Card>
          </Section>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
