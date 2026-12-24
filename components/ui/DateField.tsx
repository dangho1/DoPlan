import React, { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, translate } from "@/lib/i18n";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Sheet } from "./Sheet";
import { Wheel } from "./Wheel";

const getMonthNames = () =>
  Array.from({ length: 12 }, (_, index) =>
    new Date(2000, index, 1).toLocaleDateString(getLocale(), { month: "long" }),
  );

// Monday-first single-letter weekday headers, in the app language.
const getWeekdayInitials = () => {
  const formatter = new Intl.DateTimeFormat(getLocale(), { weekday: "narrow" });
  return Array.from({ length: 7 }, (_, index) =>
    formatter.format(new Date(2024, 0, 1 + index)),
  );
};

// Just under a seventh: an exact 100 / 7 % can round up on some screen widths,
// which pushed the seventh day to the next row under the wrong weekday.
const DAY_CELL_WIDTH = "14.28%";

const pad = (value: number) => `${value}`.padStart(2, "0");

export const formatDateInput = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const parseDateInput = (value?: string | null): Date | null => {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDateLong = (date: Date) =>
  date.toLocaleDateString(getLocale(), { year: "numeric", month: "long", day: "numeric" });

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const daysInMonth = (year: number, month: number) =>
  new Date(year, month + 1, 0).getDate();

interface DateFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string | null;
  allowClear?: boolean;
  maximumDate?: Date;
  minimumDate?: Date;
  hint?: string;
  /** "24 dec. 2026", where there is little room. */
  short?: boolean;
  /** Calendar grid (default) or day/month/year scroll wheels. */
  mode?: "calendar" | "wheels";
}

/** A date input that opens a real calendar instead of asking for YYYY-MM-DD. */
export function DateField({
  label,
  value,
  onChange,
  placeholder = translate("date.choose"),
  error,
  allowClear = false,
  maximumDate,
  minimumDate,
  hint,
  short = false,
  mode = "calendar",
}: DateFieldProps) {
  const { colors, radius, spacing } = useTheme();
  const monthNames = getMonthNames();
  const weekdayInitials = getWeekdayInitials();
  const [open, setOpen] = useState(false);
  const selected = parseDateInput(value);
  const [visibleMonth, setVisibleMonth] = useState<Date>(selected ?? new Date());
  const [draftYear, setDraftYear] = useState(0);
  const [draftMonth, setDraftMonth] = useState(0);
  const [draftDay, setDraftDay] = useState(1);

  const openPicker = () => {
    const base = selected ?? new Date();
    setVisibleMonth(base);
    setDraftYear(base.getFullYear());
    setDraftMonth(base.getMonth());
    setDraftDay(base.getDate());
    setOpen(true);
  };

  // Wheel mode (DOP-132): spin to any year instead of tapping "previous year"
  // dozens of times. Years run newest-first from the max date down to the min.
  const today = new Date();
  const maxYear = maximumDate?.getFullYear() ?? today.getFullYear() + 5;
  const minYear = minimumDate?.getFullYear() ?? today.getFullYear() - 120;
  const yearItems = useMemo(
    () => Array.from({ length: maxYear - minYear + 1 }, (_, i) => `${maxYear - i}`),
    [maxYear, minYear],
  );
  const dayCount = daysInMonth(draftYear, draftMonth);
  const dayItems = useMemo(
    () => Array.from({ length: dayCount }, (_, i) => pad(i + 1)),
    [dayCount],
  );

  useEffect(() => {
    if (draftDay > dayCount) setDraftDay(dayCount);
  }, [draftDay, dayCount]);

  const confirmWheels = () => {
    let composed = new Date(draftYear, draftMonth, draftDay);
    if (maximumDate && composed > maximumDate) composed = maximumDate;
    if (minimumDate && composed < minimumDate) composed = minimumDate;
    onChange(formatDateInput(composed));
    setOpen(false);
  };

  const days = useMemo(() => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const first = new Date(year, month, 1);
    const leading = (first.getDay() + 6) % 7;
    const count = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = Array.from({ length: leading }, () => null);
    for (let day = 1; day <= count; day += 1) cells.push(new Date(year, month, day));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [visibleMonth]);

  const isDisabled = (date: Date) => {
    if (maximumDate && date > maximumDate) return true;
    if (minimumDate && date < minimumDate) return true;
    return false;
  };

  return (
    <View style={{ marginBottom: spacing.lg }}>
      {label ? (
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {label}
        </AppText>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${value || placeholder}` : placeholder}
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
        <Ionicons name="calendar-outline" size={18} color={colors.inkTertiary} />
        <AppText
          variant="body"
          tone={selected ? "default" : "muted"}
          style={{ flex: 1 }}
          numberOfLines={1}
        >
          {!selected
            ? placeholder
            : short
              ? selected.toLocaleDateString(getLocale(), {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })
              : formatDateLong(selected)}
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
        title={label ?? translate("date.choose")}
        scroll={false}
        footer={
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              {allowClear ? (
                <Button
                  label={translate("common.clear")}
                  variant="ghost"
                  onPress={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
              ) : null}
              {mode === "calendar" ? <Button
                label={translate("date.today")}
                variant="secondary"
                onPress={() => {
                  const now = new Date();
                  onChange(formatDateInput(now));
                  setVisibleMonth(now);
                }}
                style={{ flex: 1 }}
              /> : null}
              <Button
                label={translate("common.done")}
                onPress={mode === "wheels" ? confirmWheels : () => setOpen(false)}
                style={{ flex: 1 }}
              />
            </View>
        }
      >
        {mode === "wheels" ? (
          <View style={{ flexDirection: "row", gap: spacing.lg }}>
            <Wheel
              items={dayItems}
              selected={pad(draftDay)}
              onChange={(item) => setDraftDay(Number(item))}
              label={translate("time.day")}
            />
            <Wheel
              items={monthNames}
              selected={monthNames[draftMonth]}
              onChange={(item) => setDraftMonth(monthNames.indexOf(item))}
              label={translate("time.month")}
            />
            <Wheel
              items={yearItems}
              selected={`${draftYear}`}
              onChange={(item) => setDraftYear(Number(item))}
              label={translate("time.year")}
            />
          </View>
        ) : (
          <>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: spacing.md,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate("date.prevYear")}
            hitSlop={8}
            onPress={() =>
              setVisibleMonth(
                (current) => new Date(current.getFullYear() - 1, current.getMonth(), 1),
              )
            }
            style={{ padding: 8 }}
          >
            <AppText variant="headline" tone="muted">
              «
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate("date.prevMonth")}
            hitSlop={8}
            onPress={() =>
              setVisibleMonth(
                (current) => new Date(current.getFullYear(), current.getMonth() - 1, 1),
              )
            }
            style={{ padding: 8 }}
          >
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </Pressable>
          <AppText variant="subhead">
            {monthNames[visibleMonth.getMonth()]} {visibleMonth.getFullYear()}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate("date.nextMonth")}
            hitSlop={8}
            onPress={() =>
              setVisibleMonth(
                (current) => new Date(current.getFullYear(), current.getMonth() + 1, 1),
              )
            }
            style={{ padding: 8 }}
          >
            <Ionicons name="chevron-forward" size={20} color={colors.ink} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate("date.nextYear")}
            hitSlop={8}
            onPress={() =>
              setVisibleMonth(
                (current) => new Date(current.getFullYear() + 1, current.getMonth(), 1),
              )
            }
            style={{ padding: 8 }}
          >
            <AppText variant="headline" tone="muted">
              »
            </AppText>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", marginBottom: spacing.xs }}>
          {weekdayInitials.map((day, index) => (
            <View key={`${day}-${index}`} style={{ flex: 1, alignItems: "center" }}>
              <AppText variant="caption" tone="muted">
                {day}
              </AppText>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {days.map((day, index) => {
            if (!day) {
              return <View key={`empty-${index}`} style={{ width: DAY_CELL_WIDTH, height: 44 }} />;
            }
            const disabled = isDisabled(day);
            const isSelected = selected ? sameDay(day, selected) : false;
            const isToday = sameDay(day, new Date());

            return (
              <View key={day.toISOString()} style={{ width: DAY_CELL_WIDTH, height: 44, padding: 2 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={formatDateLong(day)}
                  accessibilityState={{ selected: isSelected, disabled }}
                  disabled={disabled}
                  onPress={() => onChange(formatDateInput(day))}
                  style={({ pressed }) => ({
                    flex: 1,
                    borderRadius: radius.sm,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: isSelected
                      ? colors.primary
                      : pressed
                        ? colors.surfaceSunken
                        : "transparent",
                    borderWidth: isToday && !isSelected ? 1 : 0,
                    borderColor: colors.primary,
                    opacity: disabled ? 0.3 : 1,
                  })}
                >
                  <AppText
                    variant="callout"
                    weight={isSelected || isToday ? "600" : "400"}
                    style={{ color: isSelected ? colors.onPrimary : colors.ink }}
                  >
                    {day.getDate()}
                  </AppText>
                </Pressable>
              </View>
            );
          })}
        </View>
          </>
        )}
      </Sheet>
    </View>
  );
}
