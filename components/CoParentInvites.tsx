import { useFocusEffect } from "expo-router";
import React from "react";
import { AppState, View } from "react-native";
import { useMyChildInvites } from "@/hooks/queries/useChildInvites";
import { useJoinedInvites } from "@/hooks/queries/useJoinedInvites";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { groupInvites } from "@/lib/inviteCode";
import { InviteAnswer } from "./InviteAnswer";
import { AppText, Card } from "./ui";

/**
 * Co-parent invitations waiting for the signed-in user (DOP-96). Accepting is
 * the only moment access is granted; declining leaves the other family alone.
 */
export function CoParentInvites() {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { refetch } = useMyChildInvites();
  // The others are in the question about how the children live.
  const { alone: invites } = useJoinedInvites(user?.id);
  useFocusEffect(React.useCallback(() => {
    void refetch({ cancelRefetch: false });
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch({ cancelRefetch: false });
    });
    return () => subscription.remove();
  }, [refetch]));

  if (invites.length === 0) return null;

  return (
    <View style={{ marginBottom: spacing.xl }}>
      <AppText variant="subhead" style={{ marginBottom: spacing.md }}>
        {t("home.sharedWithYou")}
      </AppText>
      {groupInvites(invites).map((group) => (
        <Card key={group[0].invited_by ?? group[0].inviter_name} style={{ marginBottom: spacing.sm }}>
          <InviteAnswer invites={group} />
        </Card>
      ))}
    </View>
  );
}
