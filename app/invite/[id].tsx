import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import { ActivityIndicator, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  Screen,
  ScreenHeader,
} from "@/components/ui";
import {
  useMyChildInvites,
  useRespondChildInvite,
} from "@/hooks/queries/useChildInvites";
import { useTheme } from "@/hooks/useTheme";

/**
 * Universal-link landing page for `/invite/<id>` (DOP-118). Accepting here is
 * the same consent step as accepting from Home; the RPC checks that the signed-
 * in account is the invitee.
 */
export default function InviteScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: invites = [], isLoading } = useMyChildInvites();
  const respond = useRespondChildInvite();

  const invite = invites.find((item) => item.invite_id === id);

  const handleRespond = (accept: boolean) => {
    if (!invite) return;
    respond.mutate(
      { inviteId: invite.invite_id, accept },
      {
        onSuccess: () => router.replace("/(tabs)"),
      },
    );
  };

  return (
    <Screen>
      <ScreenHeader title="Invitation" showBack onBack={() => router.back()} />

      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: spacing.xl }}>
        {isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : invite ? (
          <Card>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: colors.primarySoft,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: spacing.md,
              }}
            >
              <Ionicons name="people-outline" size={26} color={colors.primary} />
            </View>
            <AppText variant="headline">
              {invite.inviter_name} invited you
            </AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              Share {invite.child_name}&apos;s calendar, expenses and custody plan.
            </AppText>
            <Button
              label="Accept invitation"
              loading={respond.isPending}
              onPress={() => handleRespond(true)}
              style={{ marginTop: spacing.xl }}
            />
            <Button
              label="Decline"
              variant="ghost"
              disabled={respond.isPending}
              onPress={() => handleRespond(false)}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        ) : (
          <Card>
            <AppText variant="subhead">This invitation isn&apos;t available</AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              It was already answered, cancelled, or belongs to a different
              account. Sign in with the address that received the invite and try
              again.
            </AppText>
            <Button
              label="Go home"
              variant="secondary"
              onPress={() => router.replace("/(tabs)")}
              style={{ marginTop: spacing.lg }}
            />
          </Card>
        )}
      </View>
    </Screen>
  );
}
