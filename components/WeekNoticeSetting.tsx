import { alertNotSaved } from "@/lib/alertNotSaved";
import { AppText, TimeField } from "@/components/ui";
import { useNotificationPreferences } from "@/hooks/queries/useNotificationPreferences";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useSaveWeekNotice, useWeekNotice } from "@/hooks/useWeekNotice";
import { useLanguage } from "@/lib/i18n";
import { WEEK_NOTICE_TIME } from "@/lib/weekAhead";
import React from "react";
import { Switch, View } from "react-native";

/** The week ahead as a notice on Sunday: on or off, and when. */
export function WeekNoticeSetting() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: preferences } = useNotificationPreferences(user?.id);
  const { time } = useWeekNotice();
  const save = useSaveWeekNotice();
  // It is one of the reminders, so without them there is none.
  const reminds = preferences?.event_alerts_enabled !== false;

  // Both at the same time, unless chosen otherwise.
  const calmTime =
    preferences?.push_enabled === false ? null : (preferences?.calm_at?.slice(0, 5) ?? null);

  const change = (next: string | null) =>
    save.mutate(next, {
      onError: () => alertNotSaved(),
    });

  return (
    <>
      <View style={{ height: 1, backgroundColor: colors.line }} />
      <View style={{ paddingVertical: spacing.md, gap: spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {t("week.notice")}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {t("week.noticeHint")}
            </AppText>
          </View>
          <Switch
            accessibilityLabel={t("week.notice")}
            value={reminds && time !== null}
            disabled={!reminds}
            onValueChange={(on) => change(on ? (calmTime ?? WEEK_NOTICE_TIME) : null)}
            trackColor={{ true: colors.primary, false: colors.lineStrong }}
          />
        </View>
        {reminds && time ? (
          <TimeField
            label={t("week.noticeTime")}
            value={time}
            onChange={change}
            hint={time === calmTime ? t("week.sameAsCalm") : undefined}
          />
        ) : null}
      </View>
    </>
  );
}
