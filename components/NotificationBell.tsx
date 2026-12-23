import { AppText } from "@/components/ui/AppText";
import { useInboxCount } from "@/hooks/queries/useInbox";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, View } from "react-native";

/** In every page's header: how many things wait for your answer. */
export function NotificationBell() {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const count = useInboxCount();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        t("inbox.title"),
        count > 0 &&
          t(count === 1 ? "calendar.oneToAnswer" : "calendar.manyToAnswer", { count: String(count) }),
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
      ) : null}
    </Pressable>
  );
}
