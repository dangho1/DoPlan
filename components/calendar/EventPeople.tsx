import { AppText, Chip } from "@/components/ui";
import { spacing } from "@/constants/theme";
import type { EventPerson } from "@/lib/calendar/eventsTogether";
import { useLanguage } from "@/lib/i18n";
import React from "react";
import { View } from "react-native";

/** Everyone an event is for, each with their colour. */
export function EventPeople({ people }: { people: EventPerson[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 10 }}>
      {people.map((person) => (
        <View key={person.rowId} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: person.color }} />
          <AppText variant="footnote" tone="secondary">
            {person.name}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** Whose event to change or delete. Everyone's, unless someone is left out. */
export function WhoToChange({
  people,
  leftOut,
  onChange,
}: {
  people: Pick<EventPerson, "rowId" | "name">[];
  leftOut: string[];
  onChange: (leftOut: string[]) => void;
}) {
  const { t } = useLanguage();
  if (people.length < 2) return null;

  const toggle = (rowId: string) => {
    const next = leftOut.includes(rowId)
      ? leftOut.filter((id) => id !== rowId)
      : [...leftOut, rowId];
    // There has to be someone to change it for.
    if (people.some((person) => !next.includes(person.rowId))) onChange(next);
  };

  return (
    <View style={{ gap: spacing.sm, marginBottom: spacing.md }}>
      <AppText variant="label" tone="secondary">
        {t("calendar.changeFor")}
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {people.map(({ rowId, name }) => (
          <Chip
            key={rowId}
            label={name}
            selected={!leftOut.includes(rowId)}
            onPress={() => toggle(rowId)}
          />
        ))}
      </View>
    </View>
  );
}
