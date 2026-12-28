import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText, Button, Field, TimeField } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import {
  isMoreHandover,
  MAIN_HANDOVERS,
  MORE_HANDOVERS,
  readHandoverInNote,
  type HandoverKind,
  type HandoverOption,
  type HandoverRule,
} from "@/lib/calendar/handover";
import { inEveryLanguage, translate, useLanguage, type TranslationKey } from "@/lib/i18n";

type Person = { name: string; color: string };

interface HandoverEditorProps {
  rule: HandoverRule;
  onChange: (rule: HandoverRule) => void;
  /** An example of a handover: who has the child before it, and who after. */
  from: Person;
  to: Person;
  /** Off where the form already has a note of its own. */
  withNote?: boolean;
  /** The time in the rule comes from the form around this, and is chosen there. */
  timeGiven?: boolean;
  /** One row with the choice, which opens the rest. */
  folds?: boolean;
}

const LABELS: Record<HandoverOption, TranslationKey> = {
  schoolStart: "custody.handoverSchoolStart",
  schoolEnd: "custody.handoverSchoolEnd",
  custom: "custody.handoverAtTime",
  afterCare: "custody.handoverAfterCare",
  activity: "custody.handoverActivity",
  broughtHome: "custody.handoverBroughtHome",
  collectedHome: "custody.handoverCollectedHome",
};

/** The choice in words. A change with times of its own hands over when it starts. */
export const getHandoverLabel = (rule: HandoverRule, allDay: boolean, startTime: string) =>
  rule.kind === "none"
    ? ""
    : translate(LABELS[rule.kind], { time: allDay ? rule.time : startTime });

/** The saved rule in words, with the guardians' own note. */
export const getHandoverSummary = (rule: HandoverRule) =>
  [
    getHandoverLabel(rule, true, ""),
    rule.note.trim() ? `“${rule.note.trim()}”` : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** The same, with what the form says about handing back after whole days. */
export const getHandoverText = (rule: HandoverRule, allDay: boolean, startTime: string) =>
  [
    `${getHandoverLabel(rule, allDay, startTime)}.`,
    allDay ? translate("custody.handoverBack") : null,
  ]
    .filter(Boolean)
    .join(" ");

/** What was chosen in a request, which is written first in its note. */
export const readRequestHandover = (note: string) =>
  readHandoverInNote(
    note,
    inEveryLanguage("custody.handoverInNote"),
    Object.fromEntries(
      Object.entries(LABELS).map(([kind, key]) => [kind, inEveryLanguage(key)]),
    ) as Record<HandoverOption, string[]>,
  );

/** What moves the responsibility, and what that means if the child gets sick at school. */
export function HandoverEditor({
  rule,
  onChange,
  from,
  to,
  withNote = true,
  timeGiven = false,
  folds = false,
}: HandoverEditorProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const [moreOpen, setMoreOpen] = useState(false);
  const [open, setOpen] = useState(!folds);
  // A choice from the longer list stays in sight.
  const showMore = moreOpen || isMoreHandover(rule.kind);

  const texts: Record<HandoverKind, { label: string; hint: string; after: string }> = {
    none: { label: t("custody.handoverNone"), hint: t("custody.handoverNoneHint"), after: "" },
    schoolStart: {
      label: t("custody.handoverSchoolStart"),
      hint: t("custody.handoverSchoolStartHint"),
      after: t("custody.afterSchoolDay"),
    },
    schoolEnd: {
      label: t("custody.handoverSchoolEnd"),
      hint: t("custody.handoverSchoolEndHint"),
      after: t("custody.afterSchoolDay"),
    },
    custom: {
      label: timeGiven
        ? t("custody.handoverAtTime", { time: rule.time })
        : t("custody.handoverCustom"),
      hint: t(timeGiven ? "custody.handoverAtTimeHint" : "custody.handoverCustomHint"),
      after: t("custody.afterTime", { time: rule.time }),
    },
    afterCare: {
      label: t("custody.handoverAfterCare"),
      hint: t("custody.handoverAfterCareHint"),
      after: t("custody.afterAfterCare"),
    },
    activity: {
      label: t("custody.handoverActivity"),
      hint: t("custody.handoverActivityHint"),
      after: t("custody.afterActivity"),
    },
    broughtHome: {
      label: t("custody.handoverBroughtHome"),
      hint: t("custody.handoverBroughtHomeHint"),
      after: t("custody.afterBroughtHome"),
    },
    collectedHome: {
      label: t("custody.handoverCollectedHome"),
      hint: t("custody.handoverCollectedHomeHint"),
      after: t("custody.afterCollectedHome"),
    },
  };

  const renderOption = (kind: HandoverKind) => {
    const selected = kind === rule.kind;
    return (
      <Pressable
        key={kind}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={() => {
          onChange({ ...rule, kind });
          // Nothing more to fill in.
          if (folds && kind === "none") setOpen(false);
        }}
        style={({ pressed }) => ({
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
          borderRadius: radius.md,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? colors.primary : colors.line,
          backgroundColor: selected ? colors.primarySoft : colors.surface,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <AppText variant="callout" weight="600" tone={selected ? "primary" : "default"}>
          {texts[kind].label}
        </AppText>
        <AppText variant="footnote" tone="secondary">
          {texts[kind].hint}
        </AppText>
      </Pressable>
    );
  };

  const renderRow = (label: string, person: Person, strong = false) => (
    <View
      accessible
      accessibilityLabel={`${label}: ${person.name}`}
      style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 36 }}
    >
      <AppText variant="callout" weight={strong ? "600" : undefined} style={{ flex: 1 }}>
        {label}
      </AppText>
      <View
        style={{
          paddingHorizontal: spacing.md,
          paddingVertical: 4,
          borderRadius: radius.sm,
          backgroundColor: `${person.color}40`,
        }}
      >
        <AppText variant="callout" weight="600" numberOfLines={1}>
          {person.name}
        </AppText>
      </View>
    </View>
  );

  const summary = getHandoverSummary(rule) || t("custody.handoverNone");
  const row = folds ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("calendar.handover")}: ${summary}`}
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen((shown) => !shown)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.md,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="callout" weight="600">
          {t("calendar.handover")}
        </AppText>
        <AppText variant="footnote" tone="secondary" numberOfLines={2}>
          {summary}
        </AppText>
      </View>
      <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.ink} />
    </Pressable>
  ) : null;
  if (!open) return row;

  return (
    <View style={{ gap: spacing.sm }}>
      {row}
      <AppText variant="subhead" accessibilityRole="header">
        {t("custody.handoverQuestion")}
      </AppText>
      {renderOption("none")}
      {MAIN_HANDOVERS.map(renderOption)}
      {showMore ? MORE_HANDOVERS.map(renderOption) : null}
      {isMoreHandover(rule.kind) ? null : (
        <Button
          label={t(moreOpen ? "custody.handoverFewer" : "custody.handoverMore")}
          icon={moreOpen ? "chevron-up" : "chevron-down"}
          iconPosition="right"
          variant="ghost"
          size="sm"
          fullWidth={false}
          onPress={() => setMoreOpen((shown) => !shown)}
        />
      )}

      {rule.kind === "none" ? null : (
        <>
          {rule.kind === "custom" && !timeGiven ? (
            <TimeField
              label={t("custody.handoverTime")}
              value={rule.time}
              onChange={(time) => onChange({ ...rule, time })}
              style={{ marginTop: spacing.sm, marginBottom: 0 }}
            />
          ) : null}
          {withNote ? (
            <View style={{ marginTop: spacing.sm }}>
              <Field
                label={t("custody.handoverAgreed")}
                value={rule.note}
                onChangeText={(note) => onChange({ ...rule, note })}
                placeholder={t("custody.handoverAgreedPlaceholder")}
                hint={t("custody.handoverNoSchool")}
                multiline
                maxLength={500}
              />
            </View>
          ) : null}
          <View
            style={{
              gap: spacing.xs,
              padding: spacing.lg,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.surface,
            }}
          >
            <AppText variant="subhead" accessibilityRole="header">
              {t("custody.handoverExample")}
            </AppText>
            {rule.kind === "custom" ? (
              renderRow(t("custody.beforeTime", { time: rule.time }), from)
            ) : (
              <>
                {renderRow(t("custody.dropsOff"), from)}
                {renderRow(
                  t("custody.sickAtSchool"),
                  rule.kind === "schoolStart" ? to : from,
                  true,
                )}
              </>
            )}
            {renderRow(texts[rule.kind].after, to)}
            {rule.note.trim() ? (
              <AppText variant="footnote" tone="secondary">
                “{rule.note.trim()}”
              </AppText>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}
