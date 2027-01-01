import { describeNote } from "@/components/handover/HandoverItems";
import { AppText } from "@/components/ui";
import { useHandoverNotes } from "@/hooks/queries/useHandoverNotes";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";

/** What was written at a day's handovers, for looking back in the calendar. */
export function HandoverNotesOn({
  day,
  of,
}: {
  day: string;
  /** The children the calendar shows. */
  of: readonly Pick<Child, "id" | "name">[];
}) {
  const { colors, spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: notes } = useHandoverNotes(user?.id);
  const shown = (notes ?? []).flatMap((note) => {
    const child = note.day === day && of.find(({ id }) => id === note.child_id);
    return child ? [{ id: note.id, text: `${child.name.trim()}: ${describeNote(note)}` }] : [];
  });

  return shown.map(({ id, text }) => (
    <View key={id} style={{ flexDirection: "row", gap: spacing.sm }}>
      <Ionicons name="swap-horizontal" size={14} color={colors.inkSecondary} style={{ marginTop: 2 }} />
      <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  ));
}
