import React from "react";
import { Pressable, View } from "react-native";
import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";

export type WeekGuardian = {
  id: string;
  name: string;
  /** For the narrow boxes, when the name is too long to be read there. */
  short?: string;
  color: string;
};

interface CustodyWeekProps {
  monday: Date;
  /** Who has the child each day, Monday first, in the order they come up. */
  owners: readonly (readonly string[])[];
  /** Names as they are shown, with "You" for the person looking. */
  guardians: readonly WeekGuardian[];
  /** Days to put a frame around. */
  marked?: readonly boolean[];
  onPressDay?: (day: number) => void;
}

/** One week as seven boxes in the guardians' colours. */
export function CustodyWeek({ monday, owners, guardians, marked, onPressDay }: CustodyWeekProps) {
  const { colors, radius } = useTheme();
  const { t } = useLanguage();

  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {owners.map((ownerIds, day) => {
        const date = new Date(monday);
        date.setDate(date.getDate() + day);
        const people = ownerIds.flatMap(
          (id) => guardians.find((guardian) => guardian.id === id) ?? [],
        );
        const label = `${date.toLocaleDateString(getLocale(), { weekday: "long" })}: ${
          people.map(({ name }) => name).join(", ") || t("custody.noOneScheduled")
        }`;
        return (
          <Pressable
            key={day}
            disabled={!onPressDay}
            accessibilityRole={onPressDay ? "button" : "text"}
            accessibilityLabel={
              marked?.[day] ? `${label}, ${t("custody.compareDayChanges")}` : label
            }
            onPress={() => onPressDay?.(day)}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 52,
              overflow: "hidden",
              borderRadius: radius.sm,
              // Room for the frame on every day, so the boxes stay as wide.
              borderWidth: marked ? 2 : 0,
              borderColor: marked?.[day] ? colors.ink : "transparent",
              backgroundColor: colors.surfaceSunken,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <AppText variant="caption" tone="secondary" align="center" style={{ paddingTop: 4 }}>
              {date.toLocaleDateString(getLocale(), { weekday: "short" })}
            </AppText>
            {people.map((person, index) => (
              <View
                key={person.id}
                style={{
                  flex: 1,
                  minHeight: 26,
                  justifyContent: "center",
                  paddingHorizontal: 2,
                  marginTop: index === 0 ? 2 : 1,
                  backgroundColor: `${person.color}40`,
                }}
              >
                <AppText
                  variant="caption"
                  weight="600"
                  align="center"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {person.short ?? person.name}
                </AppText>
              </View>
            ))}
          </Pressable>
        );
      })}
    </View>
  );
}
