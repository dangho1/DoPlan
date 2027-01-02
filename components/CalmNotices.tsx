import { alertFailed } from "@/lib/alertNotSaved";
import { TipRows } from "@/components/PageTip";
import { AppText, Button, Sheet, TimeField } from "@/components/ui";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/queries/useNotificationPreferences";
import { useMarkTipSeen, useSeenTip } from "@/hooks/queries/useSeenTip";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useWeekNotice } from "@/hooks/useWeekNotice";
import { useLanguage } from "@/lib/i18n";
import React, { useState } from "react";
import { Switch, View } from "react-native";

const USUAL_TIME = "18:00";

/** What others do in one notice a day. Explained the first time it is switched on. */
export function CalmNotices() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: preferences } = useNotificationPreferences(user?.id);
  const update = useUpdateNotificationPreferences(user?.id);
  const { data: seen } = useSeenTip("calm", user?.id);
  const markSeen = useMarkTipSeen("calm", user?.id);
  const [guideOpen, setGuideOpen] = useState(false);
  const week = useWeekNotice();
  // The Sunday notice is one of the reminders. Both at the same time, unless chosen otherwise.
  const weekTime = preferences?.event_alerts_enabled === false ? null : week.time;
  const suggested = weekTime ?? USUAL_TIME;
  const [chosenTime, setChosenTime] = useState<string | null>(null);
  const firstTime = chosenTime ?? suggested;

  const time = preferences?.calm_at?.slice(0, 5) ?? null;

  const save = (next: string | null, onSaved?: () => void) =>
    update.mutate(
      {
        calm_at: next,
        calm_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      {
        onSuccess: onSaved,
        onError: (error) =>
          alertFailed(t("common.saveFailed"), isNotInstalled(error) ? t("changes.notReady") : undefined),
      },
    );

  const toggle = (on: boolean) => {
    if (on && seen === false) setGuideOpen(true);
    else save(on ? suggested : null);
  };

  return (
    <>
      <View style={{ height: 1, backgroundColor: colors.line }} />
      <View style={{ paddingVertical: spacing.md, gap: spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {t("calm.title")}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {t("calm.description")}
            </AppText>
          </View>
          <Switch
            accessibilityLabel={t("calm.title")}
            value={time !== null}
            // Without notices there is nothing to gather.
            disabled={preferences?.push_enabled === false}
            onValueChange={toggle}
            trackColor={{ true: colors.primary, false: colors.lineStrong }}
          />
        </View>
        {time ? <TimeField label={t("calm.time")} value={time} onChange={(next) => save(next)} /> : null}
      </View>

      <Sheet
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
        title={t("calm.title")}
        scroll={false}
        pullToClose
        footer={
          <Button
            label={t("calm.turnOn")}
            loading={update.isPending}
            // Open until it is saved: a message about an error is lost while it closes.
            onPress={() =>
              save(firstTime, () => {
                setGuideOpen(false);
                markSeen.mutate();
              })
            }
          />
        }
      >
        <View style={{ gap: spacing.md }}>
          <TipRows tip="calm" />
          <TimeField
            label={t("calm.time")}
            value={firstTime}
            onChange={setChosenTime}
            hint={firstTime === weekTime ? t("calm.sameAsWeek") : undefined}
          />
        </View>
      </Sheet>
    </>
  );
}
