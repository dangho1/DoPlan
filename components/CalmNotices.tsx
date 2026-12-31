import { TipRows } from "@/components/PageTip";
import { AppText, Button, Sheet, TimeField } from "@/components/ui";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useIsKid } from "@/hooks/queries/useKids";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/queries/useNotificationPreferences";
import { useMarkTipSeen, useSeenTip } from "@/hooks/queries/useSeenTip";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import React, { useState } from "react";
import { Alert, Switch, View } from "react-native";

const USUAL_TIME = "18:00";

/**
 * Not for a child's own account, nor for whoever has no children. With nobody
 * to share them with yet it can be chosen all the same, and says when it starts.
 */
export function useCalmNotices() {
  const { data: user } = useCurrentUser();
  const isKid = useIsKid();
  const { data: children = [] } = useChildren(user?.id);
  const { data: guardians } = useChildGuardians(children.map((child) => child.id));
  return {
    isShown: !isKid && children.length > 0,
    isAlone:
      !!guardians &&
      !Object.values(guardians).some((people) =>
        people.some((person) => !person.isKid && person.userId !== user?.id),
      ),
  };
}

/** What the other parent does in one notice a day. Explained the first time it is switched on. */
export function CalmNotices() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: preferences } = useNotificationPreferences(user?.id);
  const update = useUpdateNotificationPreferences(user?.id);
  const { data: seen } = useSeenTip("calm", user?.id);
  const markSeen = useMarkTipSeen("calm", user?.id);
  const { isShown, isAlone } = useCalmNotices();
  const [guideOpen, setGuideOpen] = useState(false);
  const [firstTime, setFirstTime] = useState(USUAL_TIME);

  const time = preferences?.calm_at?.slice(0, 5) ?? null;
  if (!isShown && !time) return null;

  const save = (next: string | null, onSaved?: () => void) =>
    update.mutate(
      {
        calm_at: next,
        calm_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      {
        onSuccess: onSaved,
        onError: (error) =>
          Alert.alert(
            t("common.saveFailed"),
            t(isNotInstalled(error) ? "changes.notReady" : "common.tryAgain"),
          ),
      },
    );

  const toggle = (on: boolean) => {
    if (on && seen === false) setGuideOpen(true);
    else save(on ? USUAL_TIME : null);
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
            {isAlone ? (
              <AppText variant="caption" tone="secondary" style={{ marginTop: spacing.xs }}>
                {t("calm.alone")}
              </AppText>
            ) : null}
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
          <TimeField label={t("calm.time")} value={firstTime} onChange={setFirstTime} />
        </View>
      </Sheet>
    </>
  );
}
