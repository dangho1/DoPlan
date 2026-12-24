import { AppText } from "@/components/ui/AppText";
import { useInboxCount } from "@/hooks/queries/useInbox";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, View } from "react-native";

/** In every page's header: what waits for your answer, and answers you got. */
export function NotificationBell() {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const { toAnswer, newAnswers, newChanges } = useInboxCount();
  const count = toAnswer + newAnswers;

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
        newChanges > 0 &&
          t(newChanges === 1 ? "changes.oneNew" : "changes.manyNew", { count: String(newChanges) }),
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
        <View
          style={{
            position: "absolute",
            top: 1,
            right: 0,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: 9,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.danger,
          }}
        >
          <AppText style={{ fontSize: 11, lineHeight: 14, fontWeight: "700", color: "#FFFFFF" }}>
            {count > 99 ? "99+" : count}
          </AppText>
        </View>
      ) : newChanges > 0 ? (
        // Nothing to answer: a quiet dot, no number.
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
