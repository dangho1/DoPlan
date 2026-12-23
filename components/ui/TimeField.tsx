import React, { useState } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, translate, useLanguage } from "@/lib/i18n";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { Wheel } from "./Wheel";

const pad = (value: number) => `${value}`.padStart(2, "0");

export const normalizeTime = (value?: string | null) => {
  const [rawHour = "9", rawMinute = "0"] = (value ?? "09:00").split(":");
  const hour = Math.min(Math.max(Number.parseInt(rawHour, 10) || 0, 0), 23);
  const minute = Math.min(Math.max(Number.parseInt(rawMinute, 10) || 0, 0), 59);
  return `${pad(hour)}:${pad(minute)}`;
};

/**
 * Formats a stored 24h "HH:MM" for display. The app language decides the
 * convention: Swedish users see 24h ("17:30"), English users 12h ("5:30 PM").
 */
export const formatTimeLabel = (value?: string | null) => {
  const [hour, minute] = normalizeTime(value).split(":").map(Number);
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return new Intl.DateTimeFormat(getLocale(), {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};

interface TimeFieldProps {
  label?: string;
  /** Keeps the label for screen readers and the picker, without drawing it. */
  hideLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: string;
  style?: StyleProp<ViewStyle>;
}

/** A time input with a proper wheel picker, storing 24h "HH:MM" strings. */
export function TimeField({
  label,
  hideLabel = false,
  value,
  onChange,
  error,
  hint,
  style,
}: TimeFieldProps) {
  const { colors, radius, spacing } = useTheme();
  // Subscribe to language changes so the field re-renders with the new
  // 12h/24h convention.
  useLanguage();
  const normalized = normalizeTime(value);
  const [open, setOpen] = useState(false);
  const [draftHour, setDraftHour] = useState(Number(normalized.split(":")[0]));
  const [draftMinute, setDraftMinute] = useState(Number(normalized.split(":")[1]));

  const openPicker = () => {
    const [hour, minute] = normalizeTime(value).split(":").map(Number);
    setDraftHour(hour);
    setDraftMinute(minute);
    setOpen(true);
  };

  const hours = Array.from({ length: 24 }, (_, index) => index);
  const minutes = Array.from({ length: 60 }, (_, index) => index);
  const draftLabel = formatTimeLabel(`${pad(draftHour)}:${pad(draftMinute)}`);

  return (
    <View style={[{ marginBottom: spacing.lg }, style]}>
      {label && !hideLabel ? (
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {label}
        </AppText>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${formatTimeLabel(value)}` : formatTimeLabel(value)}
        onPress={openPicker}
        style={({ pressed }) => ({
          alignSelf: "stretch",
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          minHeight: 50,
          paddingHorizontal: spacing.md,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: error ? colors.danger : colors.line,
          backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
        })}
      >
        <Ionicons name="time-outline" size={18} color={colors.inkTertiary} />
        <AppText variant="body" style={{ flex: 1 }}>
          {formatTimeLabel(value)}
        </AppText>
        <Ionicons name="chevron-down" size={16} color={colors.inkTertiary} />
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="danger" style={{ marginTop: 5 }}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted" style={{ marginTop: 5 }}>
          {hint}
        </AppText>
      ) : null}

      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={label ?? translate("time.choose")}
        subtitle={draftLabel}
        scroll={false}
        footer={
          <Button
            label={translate("common.done")}
            onPress={() => {
              onChange(`${pad(draftHour)}:${pad(draftMinute)}`);
              setOpen(false);
            }}
          />
        }
      >
        <View style={{ flexDirection: "row", gap: spacing.lg }}>
          <Wheel
            items={hours.map((value) => pad(value))}
            selected={pad(draftHour)}
            onChange={(value) => setDraftHour(Number(value))}
            label={translate("time.hour")}
          />
          <Wheel
            items={minutes.map((value) => pad(value))}
            selected={pad(draftMinute)}
            onChange={(value) => setDraftMinute(Number(value))}
            label={translate("time.minute")}
          />
        </View>
      </Sheet>
    </View>
  );
}
