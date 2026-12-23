import type { AddFormKind } from "@/components/calendar/ChildCalendarSheets";
import { AppText, formatDateRange, IconButton } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { countRangeDays, type OverrideRange } from "@/lib/calendar/overrideRange";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef } from "react";
import { Animated, Pressable, View } from "react-native";

const CHOICES = [
  { kind: "event", icon: "calendar-outline", label: "calendar.event" },
  { kind: "responsibility", icon: "swap-horizontal", label: "custody.changeResponsibility" },
  { kind: "todo", icon: "checkbox-outline", label: "todo.title" },
] as const;

/**
 * Slides up once a day or several are picked in the month: what to do with them.
 * For one day it is a single low row, as the list under it is what you came for.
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
  const dayCount = countRangeDays(range);
  const single = dayCount === 1;
  const close = <IconButton icon="close" label={t("calendar.clearDays")} onPress={onClose} />;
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
        padding: single ? spacing.sm : spacing.md,
        paddingTop: spacing.sm,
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
      {single ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.xs }}>
          <AppText
            variant="subhead"
            accessibilityLiveRegion="polite"
            numberOfLines={1}
            style={{ flex: 1, paddingLeft: spacing.xs }}
          >
            {formatDateRange(range)} · {t("date.dayCount", { count: String(dayCount) })}
          </AppText>
          {close}
        </View>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: single ? 6 : spacing.sm }}>
        {CHOICES.map(({ kind, icon, label }) => (
          <Pressable
            key={kind}
            accessibilityRole="button"
            accessibilityLabel={t(label)}
            onPress={() => onChoose(kind)}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              minHeight: single ? 44 : 60,
              paddingHorizontal: 4,
              paddingVertical: single ? 4 : spacing.sm,
              borderRadius: radius.md,
              backgroundColor: colors.primarySoft,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            {single ? null : <Ionicons name={icon} size={20} color={colors.primary} />}
            <AppText
              variant="caption"
              weight="600"
              tone="primary"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {t(label)}
            </AppText>
          </Pressable>
        ))}
        {single ? close : null}
      </View>
    </Animated.View>
  );
}
