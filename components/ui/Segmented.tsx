import React from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
  /** Each as wide as its own label needs, when equal parts are too narrow for the longest. */
  fitLabels?: boolean;
}

/** A quiet segmented control: one raised pill moves inside a sunken track. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  compact = false,
  fitLabels = false,
}: SegmentedProps<T>) {
  const { colors, radius, spacing } = useTheme();

  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: colors.surfaceSunken,
        borderRadius: radius.md,
        padding: 3,
        gap: 2,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => ({
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: fitLabels ? "auto" : 0,
              minHeight: compact ? 32 : 38,
              borderRadius: radius.sm,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: selected ? colors.segmentOn : "transparent",
              opacity: pressed ? 0.75 : 1,
              shadowColor: selected ? "#0E1411" : "transparent",
              shadowOffset: { width: 0, height: 1 },
              shadowOpacity: selected ? 0.08 : 0,
              shadowRadius: 3,
              elevation: selected ? 1 : 0,
            })}
          >
            <AppText
              variant="label"
              tone={selected ? "default" : "secondary"}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={{ paddingHorizontal: spacing.xs }}
            >
              {option.label}
              {typeof option.count === "number" ? ` ${option.count}` : ""}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string;
  icon?: React.ReactNode;
}

export function Chip({ label, selected = false, onPress, color, icon }: ChipProps) {
  const { colors, radius, spacing } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: spacing.md,
        paddingVertical: 7,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? color ?? colors.primary : colors.line,
        backgroundColor: selected ? color ? `${color}1F` : colors.primarySoft : colors.surface,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {icon}
      <AppText variant="caption" maxFontSizeMultiplier={1.5} tone={selected ? "default" : "secondary"}>
        {label}
      </AppText>
    </Pressable>
  );
}
