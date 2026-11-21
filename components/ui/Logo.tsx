import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";

interface LogoMarkProps {
  size?: number;
  /** Background of the rounded tile. Defaults to the brand accent. */
  tone?: "brand" | "ink" | "surface";
  style?: StyleProp<ViewStyle>;
}

/**
 * The DoPlan mark: a calendar tile with a completed check. Drawn with plain
 * views so it stays crisp at any size and never ships a raster placeholder.
 */
export function LogoMark({ size = 44, tone = "brand", style }: LogoMarkProps) {
  const { colors } = useTheme();
  const background =
    tone === "brand" ? colors.primary : tone === "ink" ? colors.ink : colors.surface;
  const foreground =
    tone === "surface" ? colors.primary : tone === "ink" ? colors.inkInverse : colors.onPrimary;

  const checkBar = size * 0.085;

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: background,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      {/* Calendar header */}
      <View
        style={{
          position: "absolute",
          top: size * 0.16,
          width: size * 0.54,
          height: Math.max(2, size * 0.07),
          borderRadius: size,
          backgroundColor: foreground,
          opacity: 0.9,
        }}
      />
      {/* Check mark */}
      <View
        style={{
          width: size * 0.42,
          height: size * 0.22,
          marginTop: size * 0.1,
          transform: [{ rotate: "-45deg" }],
        }}
      >
        <View
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: checkBar,
            height: size * 0.22,
            borderRadius: checkBar,
            backgroundColor: foreground,
          }}
        />
        <View
          style={{
            position: "absolute",
            left: 0,
            bottom: 0,
            width: size * 0.42,
            height: checkBar,
            borderRadius: checkBar,
            backgroundColor: foreground,
          }}
        />
      </View>
    </View>
  );
}

interface LogoProps {
  size?: number;
  showWordmark?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Logo({ size = 44, showWordmark = true, style }: LogoProps) {
  const { spacing } = useTheme();
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: spacing.md }, style]}>
      <LogoMark size={size} />
      {showWordmark ? (
        <AppText variant={size >= 56 ? "title" : "headline"} weight="700">
          DoPlan
        </AppText>
      ) : null}
    </View>
  );
}
