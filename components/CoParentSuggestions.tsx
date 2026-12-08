import { useTheme } from "@/hooks/useTheme";
import {
  useCoParentSuggestions,
  useInviteChildGuardianById,
} from "@/hooks/queries/useChildInvites";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, Pressable, View } from "react-native";
import { AppText, Avatar } from "./ui";

/**
 * Tappable list of people who are obvious co-parent invites: guardians of
 * your other children and people you already know on DoPlan (DOP-161).
 * Picking one invites them by user id — no e-mail needed.
 */
export function CoParentSuggestions({
  userId,
  childId,
  onInvited,
}: {
  userId: string | undefined;
  childId: string | undefined;
  onInvited?: (displayName: string) => void;
}) {
  const { colors, spacing, radius } = useTheme();
  const { data: suggestions = [] } = useCoParentSuggestions(userId);
  const inviteById = useInviteChildGuardianById(childId);

  if (suggestions.length === 0) return null;

  const handlePick = (candidateUserId: string, name: string) => {
    inviteById.mutate(candidateUserId, {
      onSuccess: ({ status, displayName }) => {
        if (status === "invited") {
          onInvited?.(displayName ?? name);
        } else if (status === "already_guardian") {
          Alert.alert("Already shared", `${name} already has access.`);
        } else {
          Alert.alert("Couldn't send the invite", "Please try again.");
        }
      },
      onError: () => Alert.alert("Couldn't send the invite", "Please try again."),
    });
  };

  return (
    <View style={{ marginTop: spacing.md }}>
      <AppText variant="label" tone="secondary" style={{ marginBottom: spacing.sm }}>
        Suggested people
      </AppText>
      {suggestions.map((suggestion) => {
        const busy = inviteById.isPending;
        return (
          <Pressable
            key={suggestion.user_id}
            accessibilityRole="button"
            accessibilityLabel={`Invite ${suggestion.display_name}`}
            disabled={busy || !childId}
            onPress={() =>
              handlePick(suggestion.user_id, suggestion.display_name)
            }
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              padding: spacing.md,
              marginBottom: spacing.sm,
              borderRadius: radius.md,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.line,
              opacity: busy ? 0.6 : pressed ? 0.85 : 1,
            })}
          >
            <Avatar
              uri={suggestion.avatar_url}
              name={suggestion.display_name}
              size={38}
            />
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600" numberOfLines={1}>
                {suggestion.display_name}
                {suggestion.username ? (
                  <AppText variant="caption" tone="secondary">{`  @${suggestion.username}`}</AppText>
                ) : null}
              </AppText>
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {suggestion.reason}
              </AppText>
            </View>
            <Ionicons
              name="person-add-outline"
              size={20}
              color={colors.primary}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
