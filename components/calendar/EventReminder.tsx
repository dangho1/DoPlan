import { AppText, Chip } from "@/components/ui";
import {
  useEventReminder,
  useSetEventReminder,
  type ReminderTarget,
} from "@/hooks/queries/useEventReminder";
import { useTheme } from "@/hooks/useTheme";
import { EVENT_ALERT_OPTIONS, formatAlertLabel } from "@/lib/eventNotifications";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

/** The times to choose from, the same for a new event as for one that exists. */
export function ReminderChoices({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (minutesBefore: number | null) => void;
}) {
  const { spacing } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing.sm, paddingRight: spacing.md }}
      style={{ marginBottom: spacing.sm }}
    >
      {EVENT_ALERT_OPTIONS.map(({ minutesBefore }) => (
        <Chip
          key={`${minutesBefore}`}
          label={formatAlertLabel(minutesBefore)}
          selected={minutesBefore === value}
          onPress={() => onChange(minutesBefore)}
        />
      ))}
    </ScrollView>
  );
}

/** Your own reminder on an event: seen at once, and changed by pressing it. */
export function EventReminder({ target }: { target: ReminderTarget }) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const offline = useIsOffline();
  const { data: minutesBefore } = useEventReminder(target);
  const { mutate } = useSetEventReminder(target);
  const [open, setOpen] = useState(false);
  const isSet = minutesBefore !== undefined && minutesBefore !== null;

  return (
    <View style={{ marginBottom: spacing.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        disabled={offline || minutesBefore === undefined}
        onPress={() => setOpen((now) => !now)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          minHeight: 44,
          paddingHorizontal: spacing.md,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: isSet ? colors.primary : colors.line,
          backgroundColor: isSet ? colors.primarySoft : colors.surface,
        }}
      >
        <Ionicons
          name={isSet ? "notifications" : "notifications-outline"}
          size={18}
          color={isSet ? colors.primary : colors.inkSecondary}
        />
        <AppText variant="footnote" style={{ flex: 1 }}>
          {t("calendar.reminder")}
        </AppText>
        <AppText variant="footnote" weight="600" tone={isSet ? "primary" : "secondary"}>
          {minutesBefore === undefined ? "" : formatAlertLabel(minutesBefore)}
        </AppText>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={16}
          color={colors.inkSecondary}
        />
      </Pressable>
      {open && minutesBefore !== undefined ? (
        <View style={{ marginTop: spacing.sm }}>
          <ReminderChoices value={minutesBefore} onChange={(minutes) => mutate(minutes)} />
          <AppText variant="caption" tone="secondary">
            {t(
              target.kind === "activity" ? "calendar.reminderEveryTime" : "calendar.reminderOnlyYou",
            )}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
