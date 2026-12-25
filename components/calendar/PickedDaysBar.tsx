import type { AddFormKind } from "@/components/calendar/ChildCalendarSheets";
import { ChoiceRow, formatDateRange, IconButton } from "@/components/ui";
import { useIsKid } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import type { OverrideRange } from "@/lib/calendar/overrideRange";
import { useLanguage } from "@/lib/i18n";
import React, { useEffect, useRef } from "react";
import { Animated } from "react-native";

const CHOICES = [
  { kind: "event", icon: "calendar-outline", label: "calendar.event" },
  { kind: "responsibility", icon: "swap-horizontal", label: "custody.changeResponsibility" },
  { kind: "break", icon: "sunny-outline", label: "calendar.break" },
  { kind: "todo", icon: "checkbox-outline", label: "todo.title" },
] as const;

/**
 * Slides up once a day or several are picked in the month: what to do with them.
 * One low row, as the list under it is what you came for. The month and the list
 * already say which days they are.
 */
export function PickedDaysBar({
  range,
  onChoose,
  onClose,
}: {
  range: OverrideRange;
  onChoose: (kind: AddFormKind) => void;
  onClose: () => void;
}) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const shown = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [shown]);

  return (
    <Animated.View
      style={{
        position: "absolute",
        left: spacing.md,
        right: spacing.md,
        bottom: spacing.md,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        padding: spacing.sm,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        shadowColor: "#0E1411",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.16,
        shadowRadius: 16,
        elevation: 6,
        opacity: shown,
        transform: [
          { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) },
        ],
      }}
    >
      <DayChoices range={range} onChoose={onChoose} />
      <IconButton icon="close" label={t("calendar.clearDays")} onPress={onClose} />
    </Animated.View>
  );
}

/** What can be added to a day or several. */
export function DayChoices({
  range,
  onChoose,
}: {
  range: OverrideRange;
  onChoose: (kind: AddFormKind) => void;
}) {
  const { t } = useLanguage();
  const isKid = useIsKid();
  return (
    <ChoiceRow
      choices={CHOICES.filter(({ kind }) => !isKid || kind !== "responsibility").map(
        ({ kind, icon, label }) => ({
          key: kind,
          icon,
          label: t(label),
          hint: formatDateRange(range),
          onPress: () => onChoose(kind),
        }),
      )}
    />
  );
}
