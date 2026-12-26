import { AppText } from "@/components/ui/AppText";
import { useOutbox } from "@/hooks/queries/useOutbox";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable } from "react-native";

/** Under every page's header: no internet, and what waits to be sent. */
export function OfflineBar() {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const router = useRouter();
  const offline = useIsOffline();
  const items = useOutbox();
  const failed = items.filter((item) => item.failed).length;
  const waiting = items.filter((item) => !item.failed && !item.sent).length;
  if (!offline && failed + waiting === 0) return null;

  const count = (number: number, one: Parameters<typeof t>[0], many: Parameters<typeof t>[0]) =>
    t(number === 1 ? one : many, { count: `${number}` });
  const text =
    failed > 0
      ? count(failed, "offline.oneFailed", "offline.manyFailed")
      : offline
        ? waiting > 0
          ? count(waiting, "offline.oneWaiting", "offline.manyWaiting")
          : t("offline.now")
        : t("offline.sending");
  const canOpen = failed + waiting > 0;

  return (
    <Pressable
      accessibilityRole={canOpen ? "button" : "text"}
      accessibilityLabel={text}
      accessibilityLiveRegion="polite"
      disabled={!canOpen}
      onPress={() => router.push("/outbox")}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        marginHorizontal: spacing.page,
        marginBottom: spacing.md,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: radius.md,
        backgroundColor: failed > 0 ? colors.dangerSoft : colors.warningSoft,
      }}
    >
      <Ionicons
        name={failed > 0 ? "alert-circle-outline" : offline ? "cloud-offline-outline" : "sync"}
        size={18}
        color={failed > 0 ? colors.danger : colors.warning}
      />
      <AppText variant="footnote" style={{ flex: 1 }}>
        {text}
      </AppText>
      {canOpen ? <Ionicons name="chevron-forward" size={16} color={colors.inkSecondary} /> : null}
    </Pressable>
  );
}
