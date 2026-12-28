import { CountBadge } from "@/components/CountBadge";
import { useInboxCount } from "@/hooks/queries/useInbox";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, View } from "react-native";

/** In every page's header: what waits for your answer, answers you got and what is new. */
export function NotificationBell() {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const { toAnswer, newAnswers, newChanges, quietChanges } = useInboxCount();
  const count = toAnswer + newAnswers + newChanges;
  const allChanges = newChanges + quietChanges;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        t("inbox.title"),
        toAnswer > 0 &&
          t(toAnswer === 1 ? "calendar.oneToAnswer" : "calendar.manyToAnswer", {
            count: String(toAnswer),
          }),
        newAnswers > 0 &&
          t(newAnswers === 1 ? "inbox.oneNewAnswer" : "inbox.newAnswers", {
            count: String(newAnswers),
          }),
        allChanges > 0 &&
          t(allChanges === 1 ? "changes.oneNew" : "changes.manyNew", { count: String(allChanges) }),
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={() => router.push("/inbox")}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? colors.surfaceSunken : "transparent",
      })}
    >
      <Ionicons
        name={count > 0 ? "notifications" : "notifications-outline"}
        size={21}
        color={count > 0 ? colors.primary : colors.ink}
      />
      {count > 0 ? (
        <CountBadge count={count} />
      ) : quietChanges > 0 ? (
        // Only what was chosen to be in the list: a quiet dot, no number.
        <View
          style={{
            position: "absolute",
            top: 7,
            right: 8,
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: colors.primary,
          }}
        />
      ) : null}
    </Pressable>
  );
}
