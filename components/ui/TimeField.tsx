import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Sheet } from "./Sheet";

const ITEM_HEIGHT = 40;
const VISIBLE_ITEMS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS;

const pad = (value: number) => `${value}`.padStart(2, "0");

export const normalizeTime = (value?: string | null) => {
  const [rawHour = "9", rawMinute = "0"] = (value ?? "09:00").split(":");
  const hour = Math.min(Math.max(Number.parseInt(rawHour, 10) || 0, 0), 23);
  const minute = Math.min(Math.max(Number.parseInt(rawMinute, 10) || 0, 0), 59);
  return `${pad(hour)}:${pad(minute)}`;
};

export const formatTimeLabel = (value?: string | null) => {
  const normalized = normalizeTime(value);
  const [hour, minute] = normalized.split(":").map(Number);
  const suffix = hour >= 12 ? "PM" : "AM";
  const display = hour % 12 || 12;
  return `${display}:${pad(minute)} ${suffix}`;
};

function Wheel({
  values,
  selected,
  onChange,
  label,
}: {
  values: number[];
  selected: number;
  onChange: (value: number) => void;
  label: string;
}) {
  const { colors } = useTheme();
  const ref = useRef<ScrollView | null>(null);

  useEffect(() => {
    ref.current?.scrollTo({ y: values.indexOf(selected) * ITEM_HEIGHT, animated: false });
  }, [selected, values]);

  const settle = (offsetY: number) => {
    const index = Math.min(Math.max(Math.round(offsetY / ITEM_HEIGHT), 0), values.length - 1);
    if (values[index] !== selected) onChange(values[index]);
  };

  return (
    <View style={{ flex: 1 }}>
      <AppText variant="caption" tone="muted" align="center" style={{ marginBottom: 6 }}>
        {label}
      </AppText>
      <View style={{ height: WHEEL_HEIGHT, overflow: "hidden" }}>
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: ITEM_HEIGHT * 2,
            left: 0,
            right: 0,
            height: ITEM_HEIGHT,
            borderRadius: 10,
            backgroundColor: colors.surfaceSunken,
          }}
        />
        <ScrollView
          ref={ref}
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM_HEIGHT}
          decelerationRate="fast"
          bounces={false}
          contentContainerStyle={{ paddingVertical: ITEM_HEIGHT * 2 }}
          onMomentumScrollEnd={(event) => settle(event.nativeEvent.contentOffset.y)}
          onScrollEndDrag={(event) => settle(event.nativeEvent.contentOffset.y)}
        >
          {values.map((value) => {
            const isSelected = value === selected;
            return (
              <View key={value} style={{ height: ITEM_HEIGHT, alignItems: "center", justifyContent: "center" }}>
                <AppText
                  variant={isSelected ? "headline" : "body"}
                  tone={isSelected ? "default" : "muted"}
                  weight={isSelected ? "700" : "400"}
                >
                  {pad(value)}
                </AppText>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

interface TimeFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: string;
}

/** A time input with a proper wheel picker, storing 24h "HH:MM" strings. */
export function TimeField({ label, value, onChange, error, hint }: TimeFieldProps) {
  const { colors, radius, spacing } = useTheme();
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

  return (
    <View style={{ marginBottom: spacing.lg }}>
      {label ? (
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {label}
        </AppText>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${formatTimeLabel(value)}` : formatTimeLabel(value)}
        onPress={openPicker}
        style={({ pressed }) => ({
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
        title={label ?? "Choose a time"}
        scroll={false}
        footer={
          <Button
            label="Done"
            onPress={() => {
              onChange(`${pad(draftHour)}:${pad(draftMinute)}`);
              setOpen(false);
            }}
          />
        }
      >
        <View style={{ flexDirection: "row", gap: spacing.lg }}>
          <Wheel values={hours} selected={draftHour} onChange={setDraftHour} label="Hour" />
          <Wheel values={minutes} selected={draftMinute} onChange={setDraftMinute} label="Minute" />
        </View>
      </Sheet>
    </View>
  );
}
