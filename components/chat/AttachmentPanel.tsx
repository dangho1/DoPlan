import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef } from "react";
import { Animated, Pressable, View } from "react-native";

export type AttachmentChoice = {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  color: string;
  onPress: () => void;
};

/** What can be sent besides text. Takes the place of the keyboard, near the thumb. */
export function AttachmentPanel({ choices }: { choices: AttachmentChoice[] }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: spacing.sm,
        paddingHorizontal: spacing.lg,
        paddingTop: spacing.sm,
        paddingBottom: spacing.xl,
        maxWidth: 760,
        width: "100%",
        alignSelf: "center",
        backgroundColor: colors.canvas,
      }}
    >
      {choices.map((choice, index) => (
        <Tile key={choice.label} choice={choice} delay={index * 50} />
      ))}
    </View>
  );
}

function Tile({ choice, delay }: { choice: AttachmentChoice; delay: number }) {
  const { colors, spacing, radius } = useTheme();
  const shown = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.spring(shown, {
      toValue: 1,
      delay,
      friction: 6,
      tension: 90,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, shown]);

  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: shown,
        transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={choice.label}
        onPress={choice.onPress}
        style={({ pressed }) => ({
          flexGrow: 1,
          alignItems: "center",
          gap: spacing.sm,
          paddingVertical: spacing.lg,
          paddingHorizontal: spacing.xs,
          borderRadius: radius.lg,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.line,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        })}
      >
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: choice.color,
          }}
        >
          <Ionicons name={choice.icon} size={28} color="#FFFFFF" />
        </View>
        <AppText variant="footnote" weight="600" style={{ textAlign: "center" }}>
          {choice.label}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}
