import { CodeSheet } from "@/components/CodeSheet";
import { CoParentInviteForm } from "@/components/CoParentInviteForm";
import { AppText, Button, Card, Chip, Field, Screen, ScreenHeader, showToast } from "@/components/ui";
import { useAddChild, useChildren } from "@/hooks/queries/useChildren";
import { useSaveMySchedule } from "@/hooks/queries/useStartGuide";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { getIsoWeekNumber } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { startSteps } from "@/lib/household";
import { addName, doubledWeek, isAnswered, livingDraft, type Living } from "@/lib/startGuide";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DAYS = [
  "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat", "day.sun",
] as const;

/**
 * For a new family: which children, when with you, and who else. The last two
 * only where there is something to ask.
 */
export default function StartScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const { data: user } = useCurrentUser();
  const { data: profile } = useUserProfile(user?.id);
  const { data: children = [] } = useChildren(user?.id);
  const addChild = useAddChild(user?.id);
  const saveSchedule = useSaveMySchedule(user?.id);

  const { household } = useHousehold();
  const steps = startSteps(household);
  const [step, setStep] = useState(0);
  const current = steps[step];
  /** The step that ends with everything so far being saved. */
  const saves = steps[step + 1] !== "living" && current !== "parent";
  const [typed, setTyped] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [living, setLiving] = useState<Living | null>(null);
  // Name to id. Kept when saving stops halfway, so trying again makes no doubles.
  const [created, setCreated] = useState<Record<string, string>>({});
  const [invited, setInvited] = useState<string[]>([]);
  const [codeOpen, setCodeOpen] = useState(false);
  const [usedCode, setUsedCode] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const leave = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));

  // The children came with the code, so there is nothing left to ask.
  const cameWithCode = usedCode && !codeOpen && names.length === 0 && children.length > 0;
  useEffect(() => {
    if (cameWithCode) leave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameWithCode]);

  /** The names with what is in the field, or null when that can't be added. */
  const withTyped = () => {
    const taken = children
      .map((child) => child.name)
      .filter((name) => !names.includes(name.trim()));
    const next = addName([...taken, ...names], typed);
    if (next === "duplicate") {
      setError(t("home.duplicate"));
      return null;
    }
    return next.slice(taken.length);
  };

  const addTyped = () => {
    const next = withTyped();
    if (!next) return null;
    setNames(next);
    setTyped("");
    setError(null);
    return next;
  };

  const finish = () => {
    leave();
    showToast(t("start.done"));
  };

  const save = async (all: string[]) => {
    if (saving || !user || (current === "living" && !isAnswered(living))) return;
    setSaving(true);
    setError(null);
    try {
      const ids = { ...created };
      for (const name of all) {
        if (ids[name]) continue;
        const child = await addChild.mutateAsync({ name, dateOfBirth: "" });
        ids[name] = child.id;
        setCreated({ ...ids });
      }
      const draft = current === "living" && living ? livingDraft(living, new Date()) : null;
      if (draft) {
        await saveSchedule.mutateAsync({
          childIds: all.map((name) => ids[name]),
          draft,
          color: profile?.color || colors.primary,
        });
      }
      if (step + 1 < steps.length) setStep(step + 1);
      else finish();
    } catch {
      setError(t("start.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const next = () => {
    if (current === "children") {
      const all = addTyped();
      if (!all || all.length === 0) return;
      if (saves) void save(all);
      else setStep(step + 1);
    } else if (current === "living") {
      void save(names);
    } else {
      finish();
    }
  };

  const who = names.length === 1 ? names[0] : t("start.theChildren");
  const hasInvited = codeSent || invited.length > 0;
  const childIds = names.map((name) => created[name]).filter(Boolean);
  const doubled = living?.kind === "alternating" ? doubledWeek(new Date(), 4) : null;

  const choice = (key: Living["kind"], label: string, onPress: () => void, below?: React.ReactNode) => {
    const selected = living?.kind === key;
    return (
      <View
        key={key}
        style={{
          marginBottom: spacing.md,
          borderRadius: radius.lg,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? colors.primary : colors.line,
          backgroundColor: selected ? colors.primarySoft : colors.surface,
        }}
      >
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected }}
          onPress={onPress}
          style={({ pressed }) => ({
            minHeight: 56,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            paddingHorizontal: spacing.lg,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons
            name={selected ? "radio-button-on" : "radio-button-off"}
            size={22}
            color={selected ? colors.primary : colors.inkTertiary}
          />
          <AppText variant="callout" weight="600" style={{ flex: 1 }}>
            {label}
          </AppText>
        </Pressable>
        {selected && below ? (
          <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.sm }}>
            {below}
          </View>
        ) : null}
      </View>
    );
  };

  const { title, body } = {
    children: {
      title: t("start.childrenTitle"),
      body: t(household === "alone" ? "start.childrenBodyAlone" : "start.childrenBody"),
    },
    living: {
      title: t("start.livingTitle", { name: who }),
      body: t(names.length === 1 ? "start.livingBodyOne" : "start.livingBody"),
    },
    parent: { title: t("start.parentTitle"), body: t("start.parentBody") },
  }[current];

  const page = (
    <Screen>
      <ScreenHeader
        title={
          steps.length > 1
            ? t("start.step", { step: String(step + 1), of: String(steps.length) })
            : t("home.addChild")
        }
        hideBell
        // What the steps before say is saved by the last one, so no way back.
        showBack={current !== "parent"}
        onBack={() => {
          setError(null);
          if (step === 0) leave();
          else setStep(0);
        }}
      />
      <View style={{ flexDirection: "row", gap: spacing.xs, paddingHorizontal: spacing.lg }}>
        {steps.length < 2 ? null : steps.map((_, index) => (
          <View
            key={index}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              backgroundColor: index <= step ? colors.primary : colors.line,
            }}
          />
        ))}
      </View>

      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.xl,
          paddingBottom: spacing.xxl,
          maxWidth: 640,
          width: "100%",
          alignSelf: "center",
        }}
      >
        <AppText variant="headline" accessibilityRole="header">
          {title}
        </AppText>
        <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs, marginBottom: spacing.xl }}>
          {body}
        </AppText>

        {current === "children" ? (
          <>
            {names.map((name) => (
              <View
                key={name}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  minHeight: 52,
                  paddingHorizontal: spacing.lg,
                  marginBottom: spacing.sm,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.surface,
                }}
              >
                <AppText variant="callout" weight="600" style={{ flex: 1 }}>
                  {name}
                </AppText>
                {created[name] ? null : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("common.deleteItem", { name })}
                    hitSlop={12}
                    onPress={() => setNames(names.filter((item) => item !== name))}
                  >
                    <Ionicons name="close" size={20} color={colors.inkSecondary} />
                  </Pressable>
                )}
              </View>
            ))}
            <Field
              label={t("home.firstName")}
              value={typed}
              onChangeText={(value) => {
                setTyped(value);
                setError(null);
              }}
              autoCapitalize="words"
              autoCorrect={false}
              autoFocus
              returnKeyType="done"
              // Stays in the field, ready for the next child.
              submitBehavior="submit"
              onSubmitEditing={addTyped}
              containerStyle={{ marginBottom: spacing.md, marginTop: names.length > 0 ? spacing.sm : 0 }}
            />
            {/* One place for both: a code is instead of typing names. */}
            {names.length === 0 && !typed.trim() ? (
              <Button
                label={t("invite.haveCode")}
                icon="ticket-outline"
                variant="ghost"
                onPress={() => {
                  setCodeOpen(true);
                  setUsedCode(true);
                }}
              />
            ) : (
              <Button
                label={t("start.addName")}
                icon="add"
                variant="ghost"
                disabled={!typed.trim()}
                onPress={addTyped}
              />
            )}
          </>
        ) : null}

        {current === "living" ? (
          <View accessibilityRole="radiogroup">
            {choice(
              "alternating",
              t("custody.planAlternating"),
              () => setLiving({ kind: "alternating", mineThisWeek: true }),
              living?.kind === "alternating" ? (
                <>
                  <AppText variant="footnote" tone="secondary">
                    {t("start.thisWeek", { week: String(getIsoWeekNumber(new Date())) })}
                  </AppText>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                    {[true, false].map((mine) => (
                      <Chip
                        key={String(mine)}
                        label={t(mine ? "start.withMe" : "start.withOther")}
                        selected={living.mineThisWeek === mine}
                        color={colors.primary}
                        onPress={() => setLiving({ kind: "alternating", mineThisWeek: mine })}
                      />
                    ))}
                  </View>
                  {doubled ? (
                    <AppText variant="footnote" tone="secondary">
                      {t("start.newYear", {
                        first: String(getIsoWeekNumber(new Date(doubled.getFullYear(), doubled.getMonth(), doubled.getDate() - 7))),
                        second: String(getIsoWeekNumber(doubled)),
                      })}
                    </AppText>
                  ) : null}
                </>
              ) : null,
            )}
            {choice(
              "weekdays",
              t("custody.planWeekdays"),
              () => {
                if (living?.kind !== "weekdays") setLiving({ kind: "weekdays", days: [] });
              },
              living?.kind === "weekdays" ? (
                <>
                  <AppText variant="footnote" tone="secondary">
                    {t("start.pickDays")}
                  </AppText>
                  <View style={{ flexDirection: "row", gap: spacing.xs }}>
                    {DAYS.map((label, day) => {
                      const selected = living.days.includes(day);
                      return (
                        <Pressable
                          key={label}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: selected }}
                          accessibilityLabel={t(label)}
                          onPress={() =>
                            setLiving({
                              kind: "weekdays",
                              days: selected
                                ? living.days.filter((item) => item !== day)
                                : [...living.days, day],
                            })
                          }
                          style={({ pressed }) => ({
                            flex: 1,
                            minHeight: 44,
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: radius.sm,
                            borderWidth: 1,
                            borderColor: selected ? colors.primary : colors.line,
                            backgroundColor: selected ? colors.primary : colors.surface,
                            opacity: pressed ? 0.75 : 1,
                          })}
                        >
                          <AppText
                            variant="caption"
                            weight="600"
                            style={{ color: selected ? colors.onPrimary : colors.inkSecondary }}
                          >
                            {t(label)}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null,
            )}
            {choice("always", t("start.always"), () => setLiving({ kind: "always" }))}
            {choice("later", t("start.later"), () => setLiving({ kind: "later" }))}
            <AppText variant="footnote" tone="secondary">
              {t("start.timesLater")}
            </AppText>
          </View>
        ) : null}

        {current === "parent" ? (
          <>
            {invited.map((name) => (
              <Card key={name} style={{ marginBottom: spacing.lg }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                  <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
                  <AppText variant="callout" style={{ flex: 1 }}>
                    {t("start.invited", { name, children: who })}
                  </AppText>
                </View>
              </Card>
            ))}
            <CoParentInviteForm
              userId={user?.id}
              childId={childIds[0]}
              moreChildIds={childIds.slice(1)}
              onCodeSent={() => setCodeSent(true)}
              onInvited={(name) => setInvited((current) => [...new Set([...current, name])])}
            />
          </>
        ) : null}
      </KeyboardAwareScrollView>

      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: Math.max(insets.bottom, spacing.md),
          borderTopWidth: 1,
          borderTopColor: colors.line,
          maxWidth: 640,
          width: "100%",
          alignSelf: "center",
        }}
      >
        {error || (offline && saves) ? (
          <AppText variant="footnote" tone={error ? "danger" : "secondary"} style={{ marginBottom: spacing.sm }}>
            {error ?? t("start.offline")}
          </AppText>
        ) : null}
        <Button
          label={t(
            current !== "parent"
              ? !saves
                ? "start.next"
                : step + 1 < steps.length
                  ? "start.save"
                  : "common.save"
              : hasInvited
                  ? "common.done"
                  : "start.skipInvite",
          )}
          variant={current === "parent" && !hasInvited ? "secondary" : "primary"}
          size="lg"
          loading={saving}
          disabled={
            (saves && offline) ||
            (current === "children" && names.length === 0 && !typed.trim()) ||
            (current === "living" && !isAnswered(living))
          }
          onPress={next}
        />
        {current === "children" && names.length === 0 ? (
          <Button label={t(household && household !== "none" ? "start.skipInvite" : "start.noChildren")} variant="ghost" onPress={leave} style={{ marginTop: spacing.sm }} />
        ) : null}
      </View>
      <CodeSheet visible={codeOpen} onClose={() => setCodeOpen(false)} />
    </Screen>
  );

  // Keeps the button above the keyboard.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {page}
    </KeyboardAvoidingView>
  );
}
