import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated } from "react-native";
import { AppText } from "./ui";

/** When the last to-do of today is ticked off. It pops up once, unless motion is turned off. */
export function AllDone() {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let isShown = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (still || !isShown) return;
      scale.setValue(0.85);
      Animated.spring(scale, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
    });
    return () => {
      isShown = false;
    };
  }, [scale]);

  return (
    <Animated.View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        marginVertical: spacing.xs,
        paddingHorizontal: spacing.md,
        minHeight: 40,
        borderRadius: radius.md,
        backgroundColor: colors.primarySoft,
        transform: [{ scale }],
      }}
    >
      <Ionicons name="sparkles" size={18} color={colors.primary} />
      <AppText variant="footnote" weight="600" tone="primary">
        {t("home.allDone")}
      </AppText>
    </Animated.View>
  );
}
