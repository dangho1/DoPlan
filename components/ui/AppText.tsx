import React from "react";
import {
  Text,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from "react-native";
import { useTheme } from "@/hooks/useTheme";

type Variant = keyof ReturnType<typeof useTheme>["type"];
type Tone = "default" | "secondary" | "muted" | "primary" | "danger" | "inverse";

interface AppTextProps extends TextProps {
  variant?: Variant;
  tone?: Tone;
  weight?: TextStyle["fontWeight"];
  align?: TextStyle["textAlign"];
  style?: StyleProp<TextStyle>;
}

/**
 * How much text grows with the setting of the phone. The largest is easy to read
 * as it is and would be cut off, and a title stays larger than what is under it.
 */
const MOST_GROWTH: Partial<Record<Variant, number>> = {
  display: 1.2,
  title: 1.2,
  headline: 1.3,
  subhead: 1.6,
};
const MOST_GROWTH_READ = 1.7;

/**
 * Text with the app's type scale and semantic tones. Screens should not pick
 * raw font sizes; use a variant so hierarchy stays consistent everywhere.
 */
export function AppText({
  variant = "body",
  tone = "default",
  weight,
  align,
  style,
  ...rest
}: AppTextProps) {
  const { colors, type } = useTheme();
  const toneColor = {
    default: colors.ink,
    secondary: colors.inkSecondary,
    muted: colors.inkTertiary,
    primary: colors.primary,
    danger: colors.danger,
    inverse: colors.inkInverse,
  }[tone];

  return (
    <Text
      maxFontSizeMultiplier={MOST_GROWTH[variant] ?? MOST_GROWTH_READ}
      {...rest}
      style={[
        type[variant],
        { color: toneColor },
        weight ? { fontWeight: weight } : null,
        align ? { textAlign: align } : null,
        style,
      ]}
    />
  );
}
