import { alertFailed } from "@/lib/alertNotSaved";
import { CalendarLinkRows } from "@/components/CalendarLinkRows";
import { AppText, Card, Screen, ScreenHeader, Section } from "@/components/ui";
import {
  CalendarLinkNotReady,
  useCalendarLink,
  useSetCalendarLink,
} from "@/hooks/queries/useCalendarLink";
import {
  phoneCalendarSupported,
  usePhoneCalendars,
  usePhoneCalendarSettings,
  useSavePhoneCalendarSettings,
} from "@/hooks/queries/usePhoneCalendar";
import { useAskForPhoneCalendar } from "@/hooks/useAskForPhoneCalendar";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import React from "react";
import { Alert, Platform, ScrollView, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Your other calendars in DoPlan, and DoPlan in your other calendars. */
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

  const { data: link, isPending: linkLoading } = useCalendarLink(user?.id);
  const setLink = useSetCalendarLink(user?.id);
  const changeLink = (action: "on" | "new" | "off") =>
    setLink.mutate(action, {
      onError: (error) =>
        error instanceof CalendarLinkNotReady
          ? Alert.alert(t("calendarLink.notReady"), t("calendarLink.notReadyBody"))
          : alertFailed(t("calendarLink.failed")),
    });
  const turnOffLink = () =>
    Alert.alert(t("calendarLink.turnOff"), t("calendarLink.turnOffBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("calendarLink.turnOff"), style: "destructive", onPress: () => changeLink("off") },
    ]);

  const row = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: spacing.md,
    paddingVertical: spacing.md,
  };
  const trackColor = { true: colors.primary, false: colors.lineStrong };

  return (
    <Screen>
      <ScreenHeader title={t("calendarLink.title")} showBack backFallback="/(tabs)" />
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
          {phoneCalendarSupported ? (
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
          ) : null}
          <View
            style={[
              row,
              { borderTopWidth: phoneCalendarSupported ? 1 : 0, borderTopColor: colors.line },
            ]}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                {t("calendarLink.show")}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {t("calendarLink.showHint")}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={t("calendarLink.show")}
              value={!!link}
              disabled={linkLoading || setLink.isPending}
              onValueChange={(value) => (value ? changeLink("on") : turnOffLink())}
              trackColor={trackColor}
            />
          </View>
        </Card>

        {link ? (
          <CalendarLinkRows
            link={link}
            disabled={setLink.isPending}
            onReplace={() => changeLink("new")}
          />
        ) : null}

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
            <AppText
              variant="footnote"
              tone="secondary"
              style={{ paddingHorizontal: spacing.sm, marginTop: spacing.sm }}
            >
              {t(Platform.OS === "ios" ? "calendarLink.addAccount" : "calendarLink.addAccountAndroid")}
            </AppText>
          </Section>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
