import { waitingDayStyle } from "@/components/calendar/MonthStrip";
import { useTheme } from "@/hooks/useTheme";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

export type CalendarSignKind = "line" | "dot" | "handover" | "waiting";

/** The marks of the calendar, for where they are explained. */
export function CalendarSign({ kind, color }: { kind: CalendarSignKind; color?: string }) {
  const { colors } = useTheme();
  const mark = color ?? colors.primary;
  if (kind === "line") {
    return <View style={{ width: 26, height: 4, borderRadius: 2, backgroundColor: mark }} />;
  }
  if (kind === "dot") {
    return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: mark }} />;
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
