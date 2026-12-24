import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, AppState, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  useMyChildInvites,
  useRespondChildInvite,
} from "@/hooks/queries/useChildInvites";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { AppText, Button, Card } from "./ui";

/**
 * Co-parent invitations waiting for the signed-in user (DOP-96). Accepting is
 * the only moment access is granted; declining leaves the other family alone.
 */
export function CoParentInvites() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { data: invites = [], refetch } = useMyChildInvites();
  const respond = useRespondChildInvite();
  useFocusEffect(React.useCallback(() => {
    void refetch();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => subscription.remove();
  }, [refetch]));

  if (invites.length === 0) return null;

  return (
    <View style={{ marginBottom: spacing.xl }}>
      <AppText variant="subhead" style={{ marginBottom: spacing.md }}>
        {t("home.sharedWithYou")}
      </AppText>
      {invites.map((invite) => (
        <Card key={invite.invite_id} style={{ marginBottom: spacing.sm }}>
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
                {t("home.invited", { name: invite.inviter_name })}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {t(invite.asKid ? "invite.askedAsChild" : "home.invitedBody", { name: invite.child_name })}
              </AppText>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Button
              label={t("messages.decline")}
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              disabled={respond.isPending}
              onPress={() =>
                respond.mutate(
                  { inviteId: invite.invite_id, accept: false },
                  {
                    onError: () =>
                      Alert.alert(t("home.declineFailed"), t("common.tryAgain")),
                  },
                )
              }
            />
            <Button
              label={t("messages.accept")}
              size="sm"
              style={{ flex: 1 }}
              loading={respond.isPending}
              onPress={() =>
                respond.mutate(
                  { inviteId: invite.invite_id, accept: true },
                  {
                    onError: () =>
                      Alert.alert(t("messages.acceptFailed"), t("common.tryAgain")),
                  },
                )
              }
            />
          </View>
        </Card>
      ))}
    </View>
  );
}
