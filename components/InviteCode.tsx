import { alertFailed } from "@/lib/alertNotSaved";
import type { InviteRole } from "@/hooks/queries/useChildInvites";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import {
  useCreateInviteCode,
  useMyInviteCodes,
  useRevokeInviteCode,
} from "@/hooks/queries/useInviteCodes";
import { useTheme } from "@/hooks/useTheme";
import { codeLink } from "@/lib/appLinks";
import { useLanguage } from "@/lib/i18n";
import { findCode, showCode } from "@/lib/inviteCode";
import React, { useEffect, useRef } from "react";
import { ActivityIndicator, Alert, Pressable, Share, View } from "react-native";
import { AppText, Button } from "./ui";

/** A code to send to someone who need not have an account yet. */
export function InviteCode({
  userId,
  childIds,
  role,
  onSent,
  atOnce = false,
}: {
  userId: string | undefined;
  childIds: string[];
  role: InviteRole;
  onSent?: () => void;
  /** Shows a code without being asked, where inviting is what the page is for. */
  atOnce?: boolean;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const { data: codes } = useMyInviteCodes(userId);
  const create = useCreateInviteCode();
  const revoke = useRevokeInviteCode();
  const open = findCode(codes ?? [], childIds, role);

  // Once for each choice of children: a code that was taken back is not followed
  // by a new one.
  const choice = [role, ...[...childIds].sort()].join();
  const hasMade = useRef(new Set<string>());
  const isOut = !!open;
  // Not waiting for the list: a code that is out already is given again.
  const makes = atOnce && codes !== null && !isOut && childIds.length > 0;
  const { mutate: make } = create;
  useEffect(() => {
    if (isOut) hasMade.current.add(choice);
    if (!makes || hasMade.current.has(choice)) return;
    hasMade.current.add(choice);
    make({ childIds, role });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [makes, isOut, choice]);

  // Nothing of it after a code that was taken back.
  const isComing = makes && (create.isPending || !hasMade.current.has(choice));
  const hasFailed = makes && create.isError;

  const send = async () => {
    try {
      const made = await create.mutateAsync({ childIds, role });
      const { action } = await Share.share({
        message: t(role === "child" ? "invite.codeMessageChild" : "invite.codeMessage", {
          link: codeLink(made.code),
          code: showCode(made.code),
        }),
      });
      if (action === Share.sharedAction) onSent?.();
    } catch (failure) {
      if (isNotInstalled(failure)) {
        await Share.share({ message: t("start.shareMessage") }).catch(() => {});
      } else alertFailed(t("childSettings.inviteFailed"));
    }
  };

  /** For a link that went to the wrong person, who could join the family with it. */
  const askToStop = (code: string) =>
    Alert.alert(t("invite.wrongPerson"), t("invite.wrongPersonBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("invite.stopLink"),
        style: "destructive",
        onPress: () =>
          revoke.mutate(code, {
            onError: () => alertFailed(t("invite.stopFailed")),
          }),
      },
    ]);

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
      {open || isComing || hasFailed ? (
        // The same height all the time, so that nothing moves when the code is there.
        <View
          style={{
            alignItems: "center",
            padding: spacing.md,
            borderRadius: radius.lg,
            backgroundColor: colors.primarySoft,
          }}
        >
          <AppText variant="footnote" weight="600">
            {t("invite.codeLabel")}
          </AppText>
          <View style={{ minHeight: 36, justifyContent: "center" }}>
            {open ? (
              <AppText
                variant="title"
                tone="primary"
                selectable
                accessibilityLabel={open.code.split("").join(" ")}
                style={{ letterSpacing: 3 }}
              >
                {showCode(open.code)}
              </AppText>
            ) : hasFailed ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={spacing.sm}
                onPress={() => make({ childIds, role })}
              >
                <AppText variant="footnote" tone="danger" style={{ textDecorationLine: "underline" }}>
                  {t("invite.codeFailed")}
                </AppText>
              </Pressable>
            ) : (
              <ActivityIndicator color={colors.primary} />
            )}
          </View>
          <AppText variant="caption" tone="secondary" align="center">
            {t("invite.codeWhy")}
          </AppText>
          <Pressable
            accessibilityRole="button"
            disabled={!open || revoke.isPending}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? "auto" : "no-hide-descendants"}
            hitSlop={spacing.md}
            onPress={() => open && askToStop(open.code)}
            style={{ marginTop: spacing.xs, opacity: !open ? 0 : revoke.isPending ? 0.5 : 1 }}
          >
            <AppText variant="caption" tone="primary" style={{ textDecorationLine: "underline" }}>
              {t("invite.wrongPerson")}
            </AppText>
          </Pressable>
        </View>
      ) : null}
      <Button
        label={t(open || isComing ? "invite.sendTheCode" : "invite.sendCode")}
        icon="share-outline"
        loading={create.isPending && !isComing}
        disabled={childIds.length === 0 || isComing}
        onPress={() => void send()}
      />
    </View>
  );
}
