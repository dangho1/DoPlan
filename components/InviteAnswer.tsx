import { useRespondChildInvite, type CoParentInvite } from "@/hooks/queries/useChildInvites";
import { useDoubles } from "@/hooks/useDoubles";
import { useTheme } from "@/hooks/useTheme";
import { allOf } from "@/lib/allOf";
import { fullReasonOf } from "@/lib/guardianLimit";
import { useLanguage } from "@/lib/i18n";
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

  const twice = useDoubles();

  const answer = async (accept: boolean) => {
    setAnswering(accept);
    const doubles =
      accept && !invites[0].asKid
        ? twice.find(invites.map((invite) => invite.child_name))
        : [];
    try {
      await allOf(
        invites.map(({ invite_id }) => respond.mutateAsync({ inviteId: invite_id, accept })),
      );
      onDone?.(accept);
      twice.askSoon(doubles);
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
