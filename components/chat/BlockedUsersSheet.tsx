import { alertFailed } from "@/lib/alertNotSaved";
import React from "react";
import { Alert, View } from "react-native";
import { AppText, Avatar, Button, Sheet } from "@/components/ui";
import { useBlockedUsers, useUnblockUser } from "@/hooks/queries/useModeration";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";

/** The people you have blocked, with a way to undo it. */
export function BlockedUsersSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: blocked = [], isLoading, isError } = useBlockedUsers(userId);
  const unblock = useUnblockUser(userId);

  const confirmUnblock = (id: string, name: string) => {
    Alert.alert(t("block.unblockTitle", { name }), t("block.unblockBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("block.unblock"),
        onPress: () =>
          unblock.mutate(id, {
            onError: () => alertFailed(t("block.unblockFailed")),
          }),
      },
    ]);
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("block.listTitle")}
      subtitle={t("block.listSubtitle")}
    >
      {isError ? (
        <AppText variant="footnote" tone="secondary">
          {t("block.loadFailed")}
        </AppText>
      ) : isLoading ? (
        <AppText variant="footnote" tone="secondary">
          {t("block.loading")}
        </AppText>
      ) : blocked.length === 0 ? (
        <AppText variant="footnote" tone="secondary">
          {t("block.empty")}
        </AppText>
      ) : (
        blocked.map((person) => (
          <View
            key={person.user_id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <Avatar uri={person.avatar_url} name={person.display_name} size={38} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout" numberOfLines={1}>
                {person.display_name}
              </AppText>
              {person.username ? (
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  @{person.username}
                </AppText>
              ) : null}
            </View>
            <Button
              label={t("block.unblock")}
              variant="secondary"
              onPress={() => confirmUnblock(person.user_id, person.display_name)}
            />
          </View>
        ))
      )}
    </Sheet>
  );
}
