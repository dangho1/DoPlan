import type { InviteRole } from "@/hooks/queries/useChildInvites";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import {
  useCreateInviteCode,
  useMyInviteCodes,
  useRevokeInviteCode,
} from "@/hooks/queries/useInviteCodes";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { findCode, showCode } from "@/lib/inviteCode";
import React from "react";
import { Alert, Share, View } from "react-native";
import { AppText, Button } from "./ui";

/** A code to send to someone who need not have an account yet. */
export function InviteCode({
  userId,
  childIds,
  role,
  onSent,
}: {
  userId: string | undefined;
  childIds: string[];
  role: InviteRole;
  onSent?: () => void;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const { data: codes } = useMyInviteCodes(userId);
  const create = useCreateInviteCode();
  const revoke = useRevokeInviteCode();
  const open = findCode(codes ?? [], childIds, role);

  const until = (date: string) =>
    new Date(date).toLocaleDateString(getLocale(), { day: "numeric", month: "long" });

  const send = async () => {
    try {
      const made = await create.mutateAsync({ childIds, role });
      const { action } = await Share.share({
        message: t("invite.codeMessage", {
          code: showCode(made.code),
          date: until(made.expires_at),
        }),
      });
      if (action === Share.sharedAction) onSent?.();
    } catch (failure) {
      if (isNotInstalled(failure)) {
        await Share.share({ message: t("start.shareMessage") }).catch(() => {});
      } else Alert.alert(t("childSettings.inviteFailed"), t("common.tryAgain"));
    }
  };

  // Without codes, whoever is to be invited needs an account first.
  if (codes === null) {
    return (
      <Button
        label={t("invite.tellAboutApp")}
        icon="share-outline"
        variant="secondary"
        onPress={() => void Share.share({ message: t("start.shareMessage") }).catch(() => {})}
      />
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {open ? (
        <View
          style={{
            alignItems: "center",
            padding: spacing.md,
            borderRadius: radius.lg,
            backgroundColor: colors.primarySoft,
          }}
        >
          <AppText
            variant="title"
            tone="primary"
            selectable
            accessibilityLabel={open.code.split("").join(" ")}
            style={{ letterSpacing: 3 }}
          >
            {showCode(open.code)}
          </AppText>
          <AppText variant="caption" tone="secondary" align="center">
            {t("invite.codeUntil", { date: until(open.expires_at) })}
          </AppText>
        </View>
      ) : null}
      <Button
        label={t(open ? "invite.sendAgain" : "invite.sendCode")}
        icon="share-outline"
        loading={create.isPending}
        disabled={childIds.length === 0}
        onPress={() => void send()}
      />
      {open ? (
        <Button
          label={t("invite.takeBackCode")}
          variant="ghost"
          size="sm"
          loading={revoke.isPending}
          onPress={() =>
            revoke.mutate(open.code, {
              onError: () => Alert.alert(t("childSettings.cancelFailed"), t("common.tryAgain")),
            })
          }
        />
      ) : null}
    </View>
  );
}
