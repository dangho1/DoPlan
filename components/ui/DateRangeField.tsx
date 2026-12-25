import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useDayDrag } from "@/hooks/useDayDrag";
import { useTheme } from "@/hooks/useTheme";
import {
  countRangeDays,
  dayAtPoint,
  isInRange,
  rangeBetween,
  type OverrideRange,
} from "@/lib/calendar/overrideRange";
import { getLocale, translate } from "@/lib/i18n";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { formatDateInput, formatDateLong, parseDateInput } from "./DateField";
import { Sheet } from "./Sheet";

const ROW_HEIGHT = 48;

export const formatDateRange = (range: OverrideRange) => {
  const from = parseDateInput(range.from);
  const to = parseDateInput(range.to);
  if (!from || !to) return "";
  if (range.from === range.to) return formatDateLong(from);
  const short = (date: Date, withYear: boolean) =>
    date.toLocaleDateString(getLocale(), {
      day: "numeric",
      month: "short",
      ...(withYear ? { year: "numeric" } : null),
    });
  return `${short(from, from.getFullYear() !== to.getFullYear())} – ${short(to, true)}`;
};

interface DateRangeFieldProps {
  label: string;
  value: OverrideRange;
  onChange: (range: OverrideRange) => void;
}

/** One row for one day or several: tap the first and last day, or drag across them. */
export function DateRangeField({ label, value, onChange }: DateRangeFieldProps) {
  const { colors, radius, spacing } = useTheme();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => parseDateInput(value.from) ?? new Date());
  // The first day has been tapped, and the next tap is the last one.
  const [firstDay, setFirstDay] = useState<string | null>(null);

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const leading = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const dayCount = new Date(year, monthIndex + 1, 0).getDate();
  const weeks = Array.from({ length: Math.ceil((leading + dayCount) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, index) => {
      const day = week * 7 + index - leading + 1;
      return day >= 1 && day <= dayCount ? new Date(year, monthIndex, day) : null;
    }),
  );

  const drag = useDayDrag({
    dayAt: (point, width) =>
      new Date(
        year,
        monthIndex,
        dayAtPoint(point, { width, rowHeight: ROW_HEIGHT, leading, dayCount }),
      ),
    onStart: () => setFirstDay(null),
    onDrag: onChange,
  });

  const tapDay = (day: string) => {
    onChange(firstDay ? rangeBetween(firstDay, day) : rangeBetween(day, day));
    setFirstDay(firstDay ? null : day);
  };

  const days = countRangeDays(value);
  const summary = `${formatDateRange(value)}${
    days > 1 ? ` · ${translate("date.dayCount", { count: String(days) })}` : ""
  }`;

  const renderArrow = (step: -1 | 1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={translate(step < 0 ? "date.prevMonth" : "date.nextMonth")}
      hitSlop={8}
      onPress={() => setMonth(new Date(year, monthIndex + step, 1))}
      style={{ padding: 8 }}
    >
      <Ionicons
        name={step < 0 ? "chevron-back" : "chevron-forward"}
        size={20}
        color={colors.ink}
      />
    </Pressable>
  );

  return (
    <View style={{ marginBottom: spacing.sm }}>
      <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${summary}`}
        onPress={() => {
          setMonth(parseDateInput(value.from) ?? new Date());
          setFirstDay(null);
          setOpen(true);
        }}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          minHeight: 50,
          paddingHorizontal: spacing.md,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: colors.line,
          backgroundColor: pressed ? colors.surfaceSunken : colors.surface,
        })}
      >
        <Ionicons name="calendar-outline" size={18} color={colors.inkTertiary} />
        <AppText variant="body" style={{ flex: 1 }} numberOfLines={1}>
          {summary}
        </AppText>
        <Ionicons name="chevron-down" size={16} color={colors.inkTertiary} />
      </Pressable>

      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={label}
        subtitle={translate(firstDay ? "date.tapLastDay" : "date.rangeHint")}
        scroll={false}
        footer={
          <View style={{ gap: spacing.md }}>
            <AppText variant="callout" weight="600" accessibilityLiveRegion="polite">
              {summary}
            </AppText>
            <Button label={translate("common.done")} onPress={() => setOpen(false)} />
          </View>
        }
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: spacing.sm,
          }}
        >
          {renderArrow(-1)}
          <AppText variant="subhead">
            {month.toLocaleDateString(getLocale(), { month: "long", year: "numeric" })}
          </AppText>
          {renderArrow(1)}
        </View>

        <View style={{ flexDirection: "row", marginBottom: spacing.xs }}>
          {Array.from({ length: 7 }, (_, index) => (
            <AppText
              key={index}
              variant="caption"
              tone="muted"
              style={{ flex: 1, textAlign: "center" }}
            >
              {new Date(2024, 0, 1 + index).toLocaleDateString(getLocale(), { weekday: "narrow" })}
            </AppText>
          ))}
        </View>

        <View ref={drag.ref} collapsable={false} style={{ marginBottom: spacing.lg }} {...drag.panHandlers}>
          {weeks.map((week, row) => (
            <View key={row} style={{ flexDirection: "row", height: ROW_HEIGHT }}>
              {week.map((day, column) => {
                if (!day) return <View key={column} style={{ flex: 1 }} />;
                const key = formatDateInput(day);
                const selected = isInRange(value, key);
                const first = key === value.from;
                const last = key === value.to;
                const isEnd = first || last;
                const isToday = key === formatDateInput(new Date());
                return (
                  <Pressable
                    key={column}
                    accessibilityRole="button"
                    accessibilityLabel={formatDateLong(day)}
                    accessibilityState={{ selected }}
                    onPress={() => tapDay(key)}
                    style={{ flex: 1, justifyContent: "center" }}
                  >
                    {selected && days > 1 ? (
                      <View
                        style={{
                          position: "absolute",
                          top: 3,
                          bottom: 3,
                          left: first ? "50%" : 0,
                          right: last ? "50%" : 0,
                          backgroundColor: colors.primarySoft,
                        }}
                      />
                    ) : null}
                    <View
                      style={{
                        alignSelf: "center",
                        width: ROW_HEIGHT - 6,
                        height: ROW_HEIGHT - 6,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: radius.sm,
                        borderWidth: isToday && !isEnd ? 1 : 0,
                        borderColor: colors.primary,
                        backgroundColor: isEnd ? colors.primary : "transparent",
                      }}
                    >
                      <AppText
                        variant="callout"
                        weight={selected || isToday ? "600" : "400"}
                        style={{ color: isEnd ? colors.onPrimary : colors.ink }}
                      >
                        {day.getDate()}
                      </AppText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </Sheet>
    </View>
  );
}
