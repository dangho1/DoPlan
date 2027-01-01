import React, { useSyncExternalStore } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";

const VISIBLE_MS = 2500;
/** Long enough to read it and reach the button. */
const WITH_ACTION_MS = 6000;

type ToastAction = { label: string; onPress: () => void };
type Toast = { id: number; message: string; action?: ToastAction; isDone: boolean };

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
export const showToast = (message: string, action?: ToastAction) => show(message, true, action);

/** The same, about something that was not done: without the tick. */
export const showHint = (message: string) => show(message, false);

function show(message: string, isDone: boolean, action?: ToastAction) {
  clearTimeout(hideTimer);
  publish({ id: nextId++, message, action, isDone });
  AccessibilityInfo.announceForAccessibility(message);
  hideTimer = setTimeout(() => publish(null), action ? WITH_ACTION_MS : VISIBLE_MS);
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
      pointerEvents={toast?.action ? "box-none" : "none"}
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
          <Ionicons
            name={toast.isDone ? "checkmark-circle" : "information-circle-outline"}
            size={20}
            color={toast.isDone ? colors.success : colors.inkSecondary}
          />
          <AppText variant="callout" weight="600" style={{ flexShrink: 1 }}>
            {toast.message}
          </AppText>
          {toast.action ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={14}
              onPress={() => {
                clearTimeout(hideTimer);
                publish(null);
                toast.action?.onPress();
              }}
            >
              <AppText variant="callout" weight="600" tone="primary">
                {toast.action.label}
              </AppText>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}
