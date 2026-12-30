import { Ionicons } from "@expo/vector-icons";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  Screen,
  ScreenHeader,
} from "@/components/ui";
import {
  useIsInviteFull,
  useMyChildInvites,
  useRespondChildInvite,
} from "@/hooks/queries/useChildInvites";
import { useTheme } from "@/hooks/useTheme";
import { isFullError } from "@/lib/guardianLimit";
import { useLanguage } from "@/lib/i18n";
import { codeFromLink } from "@/lib/inviteCode";
import { tellFull } from "@/lib/tellFull";

/**
 * Universal-link landing page for `/invite/<id>` (DOP-118). Accepting here is
 * the same consent step as accepting from Home; the RPC checks that the signed-
 * in account is the invitee.
 */
export default function InviteScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: invites = [], isLoading } = useMyChildInvites();
  const respond = useRespondChildInvite();

  const invite = invites.find((item) => item.invite_id === id);
  const { data: full } = useIsInviteFull(id, !isLoading && !invite);

  // A link with a code is opened on top of whatever is there, see `LinkedInvite`.
  if (id && codeFromLink(`/invite/${id}`)) return <Redirect href="/(tabs)" />;

  const handleRespond = (accept: boolean) => {
    if (!invite) return;
    respond.mutate(
      { inviteId: invite.invite_id, accept },
      {
        onSuccess: () => router.replace("/(tabs)"),
        onError: (failure) => {
          if (isFullError(failure)) tellFull(() => router.replace("/(tabs)"));
          else Alert.alert(t(accept ? "messages.acceptFailed" : "home.declineFailed"), t("common.tryAgain"));
        },
      },
    );
  };

  return (
    <Screen>
      <ScreenHeader title={t("invite.title")} showBack onBack={() => router.back()} />

      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: spacing.lg }}>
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
              {t("home.invited", { name: invite.inviter_name })}
            </AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              {t("invite.body", { name: invite.child_name })}
            </AppText>
            <Button
              label={t("invite.accept")}
              loading={respond.isPending}
              onPress={() => handleRespond(true)}
              style={{ marginTop: spacing.xl }}
            />
            <Button
              label={t("messages.decline")}
              variant="ghost"
              disabled={respond.isPending}
              onPress={() => handleRespond(false)}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        ) : (
          <Card>
            <AppText variant="subhead">{t(full ? "invite.fullTitle" : "invite.unavailable")}</AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              {t(full ? "invite.full" : "invite.unavailableBody")}
            </AppText>
            <Button
              label={t("common.goHome")}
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
