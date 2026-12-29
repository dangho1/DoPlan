import { waitingDayStyle } from "@/components/calendar/waitingDay";
import { CHILD_COLOR_SWATCHES } from "@/constants/ChildColors";
import { useTheme } from "@/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

export type CalendarSignKind = "line" | "dot" | "dots" | "handover" | "waiting";

/** The marks of the calendar, for where they are explained. */
export function CalendarSign({ kind, color }: { kind: CalendarSignKind; color?: string }) {
  const { colors } = useTheme();
  const mark = color ?? colors.primary;
  if (kind === "line") {
    // Two children, each with a colour, unless it is about one of them.
    return (
      <View style={{ gap: 4 }}>
        {(color ? [color] : CHILD_COLOR_SWATCHES.slice(0, 2)).map((line) => (
          <View key={line} style={{ width: 26, height: 4, borderRadius: 2, backgroundColor: line }} />
        ))}
      </View>
    );
  }
  if (kind === "dot") {
    return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: mark }} />;
  }
  if (kind === "dots") {
    return (
      <View style={{ flexDirection: "row", gap: 5 }}>
        {CHILD_COLOR_SWATCHES.slice(0, 2).map((dot) => (
          <View key={dot} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
        ))}
      </View>
    );
  }
  if (kind === "waiting") {
    return (
      <View
        style={{ width: 24, height: 22, borderRadius: 6, ...waitingDayStyle(colors.warning) }}
      />
    );
  }
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.primary,
      }}
    >
      <Ionicons name="swap-horizontal" size={15} color={colors.onPrimary} />
    </View>
  );
}
