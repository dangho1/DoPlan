import {
  useChildGuardians,
  useRespondChildInvite,
  type CoParentInvite,
} from "@/hooks/queries/useChildInvites";
import { useChildren, useDeleteChild } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { fullReasonOf } from "@/lib/guardianLimit";
import { useLanguage } from "@/lib/i18n";
import { findDoubles } from "@/lib/inviteCode";
import { tellInvitedFull } from "@/lib/tellFull";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { AppText, Button } from "./ui";

/** Who invites you to which children, with one yes or no for all of them. */
export function InviteAnswer({
  invites,
  onDone,
}: {
  invites: CoParentInvite[];
  onDone?: (accepted: boolean) => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const respond = useRespondChildInvite();
  const [answering, setAnswering] = useState<boolean | null>(null);
  const all = invites.map((invite) => invite.child_name.trim());
  const names =
    all.length < 2
      ? all.join("")
      : t("custody.and", { first: all.slice(0, -1).join(", "), last: all[all.length - 1] });

  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { data: guardians = {} } = useChildGuardians(children.map(({ id }) => id));
  const deleteChild = useDeleteChild(user?.id);

  /** Asks about one child at a time whether the one you added yourself can go. */
  const askAboutDoubles = ([child, ...rest]: { id: string; name: string }[]) => {
    if (!child) return;
    const name = child.name.trim();
    Alert.alert(t("invite.doubleTitle", { name }), t("invite.doubleBody"), [
      { text: t("invite.keepBoth"), style: "cancel", onPress: () => askAboutDoubles(rest) },
      {
        text: t("invite.removeMine"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteChild.mutateAsync({ childId: child.id, isShared: false });
            askAboutDoubles(rest);
          } catch {
            Alert.alert(t("childSettings.deleteFailed"), t("common.tryAgain"));
          }
        },
      },
    ]);
  };

  const answer = async (accept: boolean) => {
    setAnswering(accept);
    // Looked up before the answer, while the new ones are not among them.
    const doubles =
      accept && !invites[0].asKid
        ? findDoubles(children, invites.map((invite) => invite.child_name), guardians)
        : [];
    try {
      for (const { invite_id } of invites) {
        await respond.mutateAsync({ inviteId: invite_id, accept });
      }
      onDone?.(accept);
      // A dialog on top of a sheet that is sliding away would go with it.
      if (doubles.length > 0) setTimeout(() => askAboutDoubles(doubles), 700);
    } catch (failure) {
      const reason = fullReasonOf(failure);
      if (reason) return tellInvitedFull(reason, () => onDone?.(false));
      // Those that were answered are gone from the list, and the rest can be tried again.
      Alert.alert(t(accept ? "messages.acceptFailed" : "home.declineFailed"), t("common.tryAgain"));
    } finally {
      setAnswering(null);
    }
  };

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: colors.primarySoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="people-outline" size={22} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {t("home.invited", { name: invites[0].inviter_name })}
          </AppText>
          <AppText variant="caption" tone="secondary">
            {t(invites[0].asKid ? "invite.askedAsChild" : "home.invitedBody", { name: names })}
          </AppText>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={t("messages.decline")}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          loading={answering === false}
          disabled={answering !== null}
          onPress={() => void answer(false)}
        />
        <Button
          label={t("messages.accept")}
          size="sm"
          style={{ flex: 1 }}
          loading={answering === true}
          disabled={answering !== null}
          onPress={() => void answer(true)}
        />
      </View>
    </View>
  );
}
