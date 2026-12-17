import React, { useSyncExternalStore } from "react";
import { AccessibilityInfo, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";

const VISIBLE_MS = 2500;

type Toast = { id: number; message: string };

let current: Toast | null = null;
let nextId = 1;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const publish = (toast: Toast | null) => {
  current = toast;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Short confirmation at the top of the screen that goes away by itself. */
export function showToast(message: string) {
  clearTimeout(hideTimer);
  publish({ id: nextId++, message });
  AccessibilityInfo.announceForAccessibility(message);
  hideTimer = setTimeout(() => publish(null), VISIBLE_MS);
}

/**
 * Draws the current toast. The root layout has one; a full-screen Modal covers
 * it, so such a Modal needs its own.
 */
export function ToastHost() {
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useSyncExternalStore(subscribe, () => current);

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: insets.top + spacing.sm,
        left: spacing.xl,
        right: spacing.xl,
        alignItems: "center",
      }}
    >
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={FadeInUp.duration(200)}
          exiting={FadeOutUp.duration(200)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.md,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            shadowColor: "#000",
            shadowOpacity: 0.15,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 4 },
            elevation: 6,
          }}
        >
          <Ionicons name="checkmark-circle" size={20} color={colors.success} />
          <AppText variant="callout" weight="600" style={{ flexShrink: 1 }}>
            {toast.message}
          </AppText>
        </Animated.View>
      ) : null}
    </View>
  );
}
