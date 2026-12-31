import { alertFailed } from "@/lib/alertNotSaved";
import type { AddFormKind } from "@/components/calendar/AddChoices";
import { useChildren } from "@/hooks/queries/useChildren";
import { useHasBegun, useSaveBirthdays } from "@/hooks/queries/useFirstSteps";
import { useIsKid } from "@/hooks/queries/useKids";
import { useMarkTipSeen, useSeenTip } from "@/hooks/queries/useSeenTip";
import { useTodos } from "@/hooks/queries/useTodos";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { firstSteps, type FirstStep } from "@/lib/firstSteps";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText, Button, DateField, Sheet, showToast } from "./ui";

const STEPS: Record<FirstStep, { icon: keyof typeof Ionicons.glyphMap; text: TranslationKey }> = {
  plan: { icon: "calendar-outline", text: "first.plan" },
  birthday: { icon: "gift-outline", text: "first.birthday" },
  todo: { icon: "checkbox-outline", text: "first.todo" },
};

/**
 * In today's card, for whoever has the children on their own, lives together
 * with the other parent or has none: nothing comes from anybody else, so the
 * app is empty until they begin. Each goes away when it is done.
 */
export function FirstSteps({
  userId,
  onAdd,
}: {
  userId: string | undefined;
  onAdd: (form: AddFormKind) => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const isKid = useIsKid();
  const { household } = useHousehold();
  const { data: children } = useChildren(userId);
  const { todos } = useTodos(userId);
  const { data: seen } = useSeenTip("first", userId);
  const putAway = useMarkTipSeen("first", userId);
  const [askingBirthdays, setAskingBirthdays] = useState(false);

  // Whoever has children adds them first of all.
  const isFor =
    !isKid && seen === false && !!children && (children.length > 0 || household === "none");
  const begun = useHasBegun(userId, children?.map(({ id }) => id) ?? [], isFor && household !== "apart");
  if (!isFor || !begun) return null;

  const withoutBirthday = children.filter((child) => !child.date_of_birth);
  const steps = firstSteps({
    household,
    hasPlans: begun.hasPlans,
    hasTodos: begun.hasTodos || todos.length > 0,
    withoutBirthday: withoutBirthday.length,
  });
  if (steps.length === 0) return null;

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <AppText variant="caption" tone="secondary" style={{ flex: 1 }} accessibilityRole="header">
          {t("first.title")}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("first.putAway")}
          hitSlop={14}
          onPress={() => putAway.mutate()}
          style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
        >
          <Ionicons name="close" size={18} color={colors.inkTertiary} />
        </Pressable>
      </View>
      {steps.map((step) => (
        <Pressable
          key={step}
          accessibilityRole="button"
          onPress={() =>
            step === "birthday" ? setAskingBirthdays(true) : onAdd(step === "todo" ? "todo" : "event")
          }
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            minHeight: 44,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Ionicons name={STEPS[step].icon} size={20} color={colors.primary} />
          <AppText variant="callout" style={{ flex: 1 }}>
            {t(STEPS[step].text)}
          </AppText>
          <Ionicons name="chevron-forward" size={16} color={colors.primary} />
        </Pressable>
      ))}
      <BirthdaySheet
        items={withoutBirthday}
        visible={askingBirthdays}
        onClose={() => setAskingBirthdays(false)}
      />
    </View>
  );
}

/** All the children that have none, at once. One can be left out. */
function BirthdaySheet({
  items,
  visible,
  onClose,
}: {
  items: { id: string; name: string }[];
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const save = useSaveBirthdays();
  const [dates, setDates] = useState<Record<string, string>>({});
  const chosen = items.flatMap(({ id }) => (dates[id] ? [{ id, date: dates[id] }] : []));

  const submit = async () => {
    try {
      await save.mutateAsync(chosen);
      onClose();
      showToast(t("first.saved"));
    } catch {
      alertFailed(t("childSettings.saveError"));
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("childSettings.dob")}
      footer={
        <Button
          label={t("common.save")}
          loading={save.isPending}
          disabled={offline || save.isPending || chosen.length === 0}
          onPress={() => void submit()}
        />
      }
    >
      <View style={{ gap: spacing.md }}>
        {items.map(({ id, name }) => (
          <DateField
            key={id}
            label={name}
            value={dates[id] ?? ""}
            onChange={(date) => setDates((current) => ({ ...current, [id]: date }))}
            maximumDate={new Date()}
            minimumDate={new Date(1900, 0, 1)}
            mode="wheels"
            allowClear
          />
        ))}
      </View>
    </Sheet>
  );
}
