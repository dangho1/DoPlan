import * as Haptics from "expo-haptics";
import React, { useRef } from "react";
import { Animated, Easing, type AccessibilityActionEvent } from "react-native";

const HOLD_MS = 900;

/**
 * Something that only happens when it is held for a moment, filling up
 * meanwhile. Spread `pressProps` on a Pressable that hides what is outside it, and
 * draw `fill` first in it. Without `hold` nothing happens.
 */
export function useHold(hold: { label: string; color: string; onHeld: () => void } | undefined) {
  const filled = useRef(new Animated.Value(0)).current;
  if (!hold) return { pressProps: {}, fill: null };

  const fillTo = (toValue: number, duration: number) =>
    Animated.timing(filled, {
      toValue,
      duration,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();

  return {
    pressProps: {
      delayLongPress: HOLD_MS,
      onPressIn: () => fillTo(1, HOLD_MS),
      onPressOut: () => fillTo(0, 150),
      onLongPress: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        hold.onHeld();
      },
      // A screen reader cannot hold, and offers it by name instead.
      accessibilityActions: [{ name: "hold", label: hold.label }],
      onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) => {
        if (nativeEvent.actionName === "hold") hold.onHeld();
      },
    },
    fill: (
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: filled.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
          backgroundColor: hold.color,
          opacity: 0.3,
        }}
      />
    ),
  };
}
