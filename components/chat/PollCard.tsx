import { alertFailed } from "@/lib/alertNotSaved";
import { AppText, Button } from "@/components/ui";
import { useClosePoll, useVote } from "@/hooks/queries/usePolls";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { countVotes, toggleChoice, type Poll } from "@/lib/polls";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, Pressable, View } from "react-native";

/** A poll inside a chat. A tap votes, and everyone sees who voted for what. */
export function PollCard({
  poll,
  conversationId,
  userId,
  nameOf,
  onLongPress,
}: {
  poll: Poll;
  conversationId: string | undefined;
  userId: string | undefined;
  nameOf: (userId: string) => string;
  /** The choices cover most of the message, so holding one is holding the message. */
  onLongPress: () => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const vote = useVote(conversationId, userId);
  const closePoll = useClosePoll(conversationId);
  const { rows, voters } = countVotes(poll);
  const closed = !!poll.closed_at;
  const mine = poll.poll_votes.find((item) => item.user_id === userId)?.choices ?? [];

  const failed = () => alertFailed(t("poll.notSaved"));
  const online = () => {
    if (!isOffline()) return true;
    Alert.alert(t("offline.needsInternet"), t("care.needsInternet"));
    return false;
  };
  const choose = (choice: number) => {
    if (!online()) return;
    vote.mutate(
      { id: poll.id, choices: toggleChoice(mine, choice, poll.multiple) },
      {
        onSuccess: (result) => {
          if (result !== "saved") Alert.alert(t("poll.notSaved"), t("poll.over"));
        },
        onError: failed,
      },
    );
  };
  const askToClose = () =>
    Alert.alert(t("poll.closeTitle"), t("poll.closeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("poll.close"),
        onPress: () => {
          if (online()) closePoll.mutate(poll.id, { onError: failed });
        },
      },
    ]);

  return (
    <View style={{ gap: spacing.sm, width: 250 }}>
      <View>
        <AppText variant="subhead">{poll.question}</AppText>
        <AppText variant="caption" tone="secondary">
          {[
            closed ? t("poll.closed") : poll.multiple ? t("poll.severalOk") : null,
            voters === 0
              ? t("poll.nobody")
              : voters === 1
                ? t("poll.oneVoter")
                : t("poll.voters", { count: String(voters) }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </AppText>
      </View>
      {rows.map(({ label, choice, userIds, share, leads }) => {
        const chosen = mine.includes(choice);
        const names = userIds.map((id) => (id === userId ? t("chat.you") : nameOf(id))).join(", ");
        return (
          <Pressable
            key={choice}
            accessibilityRole={poll.multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: chosen, disabled: closed }}
            accessibilityLabel={`${label}, ${userIds.length}${names ? `: ${names}` : ""}`}
            disabled={closed}
            delayLongPress={280}
            onLongPress={onLongPress}
            onPress={() => choose(choice)}
            style={({ pressed }) => ({
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: chosen ? colors.primary : colors.line,
              overflow: "hidden",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            {/* How many of those who voted, as a colour behind the text. */}
            <View
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: `${share * 100}%`,
                backgroundColor: colors.primarySoft,
              }}
            />
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.sm,
                minHeight: 44,
                paddingHorizontal: spacing.sm,
                paddingVertical: 6,
              }}
            >
              {closed && !chosen ? null : (
                <Ionicons
                  name={chosen ? "checkmark-circle" : "ellipse-outline"}
                  size={20}
                  color={chosen ? colors.primary : colors.inkTertiary}
                />
              )}
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight={closed && leads ? "700" : "400"}>
                  {label}
                </AppText>
                {names ? (
                  <AppText variant="caption" tone="secondary" numberOfLines={2}>
                    {names}
                  </AppText>
                ) : null}
              </View>
              {userIds.length > 0 ? (
                <AppText variant="footnote" weight="600">
                  {String(userIds.length)}
                </AppText>
              ) : null}
            </View>
          </Pressable>
        );
      })}
      {!closed && poll.created_by === userId ? (
        <Button
          label={t("poll.close")}
          size="sm"
          variant="ghost"
          disabled={closePoll.isPending}
          onPress={askToClose}
        />
      ) : null}
    </View>
  );
}
