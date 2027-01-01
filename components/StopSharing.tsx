import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useSaveSchedule } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { leaveDrafts, readHouseholdProposal } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import React, { useState } from "react";
import { Alert } from "react-native";
import { AppText, Button, Sheet, showToast } from "./ui";

/**
 * In the child's settings: asks the other parent to let go of the child, the
 * same question as when choosing to live apart. Only they can say yes to it.
 */
export function StopSharing({ userId, childId }: { userId: string; childId: string }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const { children } = useFamilySchedule(userId);
  const { data: profile } = useUserProfile(userId);
  const ask = useSaveSchedule(userId);
  const [open, setOpen] = useState(false);
  const child = children?.find(({ id }) => id === childId);
  if (!child || child.others.length !== 1) return null;

  const name = child.others[0].name || t("child.guardian");
  if (child.pending && readHouseholdProposal(child.pending, userId) === "leave") {
    return (
      <AppText variant="footnote" tone="secondary">
        {t("household.stopSharingWaits", { name })}
      </AppText>
    );
  }

  const close = () => {
    if (ask.isPending) return;
    ask.reset();
    setOpen(false);
  };
  const send = () =>
    ask.mutate(
      {
        items: [{ child, drafts: leaveDrafts(userId, child.adults) }],
        color: profile?.color || colors.primary,
      },
      {
        onSuccess: (waiting) => {
          setOpen(false);
          if (waiting.length > 0) showToast(t("household.asked", { name }));
          else {
            // They have chosen not to be asked about schedules, so nobody has said yes.
            Alert.alert(
              t("household.stillShared", { children: child.name }),
              t("household.stillSharedBody"),
            );
          }
        },
      },
    );
  const note = offline
    ? t("start.offline")
    : child.isTheirs
      ? t("copy.answerFirst", { name: child.name })
      : ask.isError
        ? t(ask.error instanceof ScheduleChanged ? "talk.changed" : "start.saveFailed")
        : null;

  return (
    <>
      <Button
        label={t("household.stopSharingWith", { name })}
        variant="ghost"
        icon="people-outline"
        onPress={() => setOpen(true)}
      />
      <Sheet
        visible={open}
        onClose={close}
        title={t("household.stopSharingTitle", { child: child.name })}
        footer={
          <Button
            label={t("calendar.sendProposal")}
            size="lg"
            loading={ask.isPending}
            disabled={offline || child.isTheirs || ask.isPending}
            onPress={send}
          />
        }
      >
        <AppText variant="callout">
          {t("household.stopSharingHint", { name, children: child.name })}
        </AppText>
        {child.pending ? (
          <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
            {t("household.stopSharingReplaces")}
          </AppText>
        ) : null}
        {note ? (
          <AppText
            variant="footnote"
            tone={ask.isError && !offline ? "danger" : "secondary"}
            style={{ marginTop: spacing.sm }}
          >
            {note}
          </AppText>
        ) : null}
      </Sheet>
    </>
  );
}
