import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, View } from "react-native";
import {
  useMyChildInvites,
  useRespondChildInvite,
} from "@/hooks/queries/useChildInvites";
import { useTheme } from "@/hooks/useTheme";
import { AppText, Button, Card } from "./ui";

/**
 * Co-parent invitations waiting for the signed-in user (DOP-96). Accepting is
 * the only moment access is granted; declining leaves the other family alone.
 */
export function CoParentInvites() {
  const { colors, spacing } = useTheme();
  const { data: invites = [] } = useMyChildInvites();
  const respond = useRespondChildInvite();

  if (invites.length === 0) return null;

  return (
    <View style={{ marginBottom: spacing.xl }}>
      <AppText variant="subhead" style={{ marginBottom: spacing.md }}>
        Shared with you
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
                {invite.inviter_name} invited you
              </AppText>
              <AppText variant="caption" tone="secondary">
                Share {invite.child_name}&apos;s calendar, activities and expenses.
              </AppText>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Button
              label="Decline"
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              disabled={respond.isPending}
              onPress={() =>
                respond.mutate(
                  { inviteId: invite.invite_id, accept: false },
                  {
                    onError: () =>
                      Alert.alert("Couldn't decline", "Please try again."),
                  },
                )
              }
            />
            <Button
              label="Accept"
              size="sm"
              style={{ flex: 1 }}
              loading={respond.isPending}
              onPress={() =>
                respond.mutate(
                  { inviteId: invite.invite_id, accept: true },
                  {
                    onError: () =>
                      Alert.alert("Couldn't accept", "Please try again."),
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
