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
  // With the camera and photos there are eight, and still no more than two rows.
  const perRow = choices.length > 6 ? 4 : 3;
  const rows = Array.from({ length: Math.ceil(choices.length / perRow) }, (_, index) =>
    choices.slice(index * perRow, (index + 1) * perRow),
  );
  return (
    <View
      style={{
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
      {rows.map((row) => (
        <View key={row[0].label} style={{ flexDirection: "row", gap: spacing.sm }}>
          {row.map((choice) => (
            <Tile key={choice.label} choice={choice} delay={choices.indexOf(choice) * 40} />
          ))}
          {/* So that a last row of two is not wider than the others. */}
          {rows.length > 1 && row.length < perRow
            ? Array.from({ length: perRow - row.length }, (_, index) => (
                <View key={index} style={{ flex: 1 }} />
              ))
            : null}
        </View>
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
          paddingVertical: spacing.md,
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
            width: 48,
            height: 48,
            borderRadius: 24,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: choice.color,
          }}
        >
          <Ionicons name={choice.icon} size={24} color="#FFFFFF" />
        </View>
        <AppText variant="footnote" weight="600" style={{ textAlign: "center" }}>
          {choice.label}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}
