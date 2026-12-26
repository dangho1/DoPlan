import { DayChoices, type AddFormKind } from "@/components/calendar/AddChoices";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import React from "react";
import { View } from "react-native";

/** What people come for most often, so that nobody has to know where it is. */
export function QuickActions({ onAdd }: { onAdd: (form: AddFormKind) => void }) {
  const { spacing } = useTheme();
  const today = formatLocalDateKey(new Date());
  return (
    <View style={{ marginBottom: spacing.md }}>
      <DayChoices range={{ from: today, to: today }} leaveOut="cost" onChoose={onAdd} />
    </View>
  );
}
