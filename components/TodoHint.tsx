import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Pressable } from "react-native";

const WIDTH = 34;
const HEIGHT = 56;
/** What shows of the tab at rest. */
const REST = 5;

/** It looks out once each time the app is started. */
let lookedOut = false;

/**
 * A small tab at the left edge that tells there is something to pull in. It
 * looks out for a moment and then rests as a thin line. A tap opens the list.
 */
export function TodoHint({ onPress }: { onPress: () => void }) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const [out] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (lookedOut) return;
    let gone = false;
    const move = (toValue: number) =>
      Animated.timing(out, { toValue, duration: 350, useNativeDriver: true });
    const look = Animated.sequence([
      Animated.delay(1200),
      move(1),
      Animated.delay(2200),
      move(0),
    ]);
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (gone || still) return;
      lookedOut = true;
      look.start();
    });
    return () => {
      gone = true;
      look.stop();
    };
  }, [out]);

  return (
    <Animated.View
      style={{
        position: "absolute",
        left: 0,
        top: "50%",
        marginTop: -HEIGHT / 2,
        opacity: out.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
        transform: [
          { translateX: out.interpolate({ inputRange: [0, 1], outputRange: [REST - WIDTH, 0] }) },
        ],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("todo.title")}
        hitSlop={{ right: 12, top: 8, bottom: 8 }}
        onPress={onPress}
        style={{
          width: WIDTH,
          height: HEIGHT,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.primary,
          borderTopRightRadius: 14,
          borderBottomRightRadius: 14,
        }}
      >
        <Ionicons name="checkbox-outline" size={20} color={colors.onPrimary} />
      </Pressable>
    </Animated.View>
  );
}
