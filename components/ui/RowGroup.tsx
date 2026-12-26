import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";

/** Rows in one box with a thin line between them, instead of a box and a gap for each. */
export function RowGroup({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radius } = useTheme();
  const rows = React.Children.toArray(children);
  if (rows.length === 0) return null;

  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.line,
          overflow: "hidden",
        },
        style,
      ]}
    >
      {rows.map((row, index) => (
        <View
          key={React.isValidElement(row) ? row.key : index}
          style={index > 0 && { borderTopWidth: 1, borderTopColor: colors.line }}
        >
          {row}
        </View>
      ))}
    </View>
  );
}
