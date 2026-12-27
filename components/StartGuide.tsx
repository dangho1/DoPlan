import { CodeSheet } from "@/components/CodeSheet";
import { CoParentInviteForm } from "@/components/CoParentInviteForm";
import { CustodyPlanEditor } from "@/components/calendar/CustodyPlanEditor";
import { AppText, Button, Card, Field, Screen, ScreenHeader } from "@/components/ui";
import { CUSTODY_OVERRIDE_THIRD_PARTY_COLOR } from "@/constants/ParentColors";
import { useAddChild, useChildren } from "@/hooks/queries/useChildren";
import { useCodesReady } from "@/hooks/queries/useInviteCodes";
import { useSaveMySchedule } from "@/hooks/queries/useStartGuide";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { DEFAULT_HANDOVER, type HandoverRule } from "@/lib/calendar/handover";
import type { CustodyDraft } from "@/lib/calendar/types";
import type { RollingPlan } from "@/lib/calendar/rollingPlan";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { startSteps } from "@/lib/household";
import { addName, mySchedule, otherParentId } from "@/lib/startGuide";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * For a new family: which children, when with you, and who else. The last two
 * only where there is something to ask.
 */
export function StartGuide({
  onDone,
  onBack,
}: {
  onDone: () => void;
  /** From the first step. */
  onBack: () => void;
}) {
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
  const [drafts, setDrafts] = useState<CustodyDrafts>({});
  const [rolling, setRolling] = useState<RollingPlan | null>(null);
  const [handover, setHandover] = useState<HandoverRule>(DEFAULT_HANDOVER);
  // Name to id. Kept when saving stops halfway, so trying again makes no doubles.
  const [created, setCreated] = useState<Record<string, string>>({});
  const [invited, setInvited] = useState<string[]>([]);
  const [codeOpen, setCodeOpen] = useState(false);
  const [usedCode, setUsedCode] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const codesReady = useCodesReady(user?.id);

  // The other parent has no account yet, but is in the schedule all the same.
  const people = useMemo(
    () => [
      { id: user?.id ?? "", name: "", color: profile?.color || colors.primary },
      {
        id: otherParentId(t("start.withOther")),
        name: t("start.withOther"),
        color: CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
      },
    ],
    [colors.primary, profile?.color, t, user?.id],
  );
  const mine = user
    ? mySchedule({ drafts, rolling, handover }, user.id, formatLocalDateKey(new Date()))
    : null;

  // The children came with the code, so there is nothing left to ask.
  const cameWithCode = usedCode && !codeOpen && names.length === 0 && children.length > 0;
  useEffect(() => {
    if (cameWithCode) onDone();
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

  const save = async (all: string[], draft: CustodyDraft | null = null) => {
    if (saving || !user) return;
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
      if (draft) {
        await saveSchedule.mutateAsync({
          childIds: all.map((name) => ids[name]),
          draft,
          color: profile?.color || colors.primary,
        });
      }
      if (step + 1 < steps.length) setStep(step + 1);
      else onDone();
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
      if (mine) void save(names, mine);
    } else {
      onDone();
    }
  };

  const who = names.length === 1 ? names[0] : t("start.theChildren");
  const hasInvited = codeSent || invited.length > 0;
  const childIds = names.map((name) => created[name]).filter(Boolean);

  const { title, body } = {
    children: {
      title: t("start.childrenTitle"),
      body: t(household === "alone" || !codesReady ? "start.childrenBodyAlone" : "start.childrenBody"),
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
          if (step === 0) onBack();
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
            {names.length === 0 && !typed.trim() && codesReady ? (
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
          <CustodyPlanEditor
            childName={who}
            guardians={people}
            currentUserId={user?.id}
            drafts={drafts}
            onChange={setDrafts}
            rolling={rolling}
            onRollingChange={setRolling}
            handover={handover}
            onHandoverChange={setHandover}
          />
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
            (current === "living" && !mine)
          }
          onPress={next}
        />
        {/* Not everybody has agreed on one, and nobody should have to make one up. */}
        {current === "living" && !mine ? (
          <Button
            label={t("start.noSchedule")}
            variant="ghost"
            disabled={saving || offline}
            onPress={() => void save(names)}
            style={{ marginTop: spacing.sm }}
          />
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
