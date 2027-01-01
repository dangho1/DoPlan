import { alertFailed } from "@/lib/alertNotSaved";
import { CodeSheet } from "@/components/CodeSheet";
import { CoParentInviteForm } from "@/components/CoParentInviteForm";
import { InviteAnswer } from "@/components/InviteAnswer";
import { LogoHero } from "@/components/LogoHero";
import { CustodyPlanEditor } from "@/components/calendar/CustodyPlanEditor";
import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import {
  AppText,
  Button,
  Card,
  Chip,
  Field,
  RowGroup,
  Screen,
  ScreenHeader,
  Segmented,
} from "@/components/ui";
import { CUSTODY_OVERRIDE_THIRD_PARTY_COLOR } from "@/constants/ParentColors";
import { withDistinctColors } from "@/lib/calendar/guardianColors";
import { useChildGuardians, useMyChildInvites } from "@/hooks/queries/useChildInvites";
import { useAddChild, useChildren, useDeleteChild } from "@/hooks/queries/useChildren";
import { useCodesReady } from "@/hooks/queries/useInviteCodes";
import { useSaveMySchedule } from "@/hooks/queries/useStartGuide";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { planToDrafts } from "@/lib/calendar/custodyPlan";
import { DEFAULT_HANDOVER } from "@/lib/calendar/handover";
import type { CustodyDraft } from "@/lib/calendar/types";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { groupInvites } from "@/lib/inviteCode";
import { setLinkedCode, useLinkedCode } from "@/lib/linkedCode";
import { useIsOffline } from "@/lib/network";
import { startSteps } from "@/lib/household";
import { sameName } from "@/lib/names";
import { addName, mySchedule, otherParentId, type ChosenSchedule } from "@/lib/startGuide";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, type TextInput, View } from "react-native";
import { KeyboardAwareScrollView, useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Plan = ChosenSchedule & {
  /** The answer that there is no schedule yet. */
  none?: boolean;
  /** Filled in with what goes for all, but not looked at for this child. */
  unseen?: boolean;
};
const NO_PLAN: Plan = { drafts: {}, rolling: null, handover: DEFAULT_HANDOVER };
const noDays = (userId: string): CustodyDraft =>
  planToDrafts({ kind: "weekdays", owners: Array.from({ length: 7 }, () => null) }, [userId])[userId];
/** The key of the plan that goes for all the children. */
const ALL = "";

/**
 * For a new family: which children, when with you, and who else. The last two
 * only where there is something to ask.
 */
export function StartGuide({
  onDone,
  onBack,
  opensLinks = false,
}: {
  onDone: () => void;
  /** From the first step. */
  onBack: () => void;
  /** It covers the app, so an invite link that was tapped is opened here. */
  opensLinks?: boolean;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const { data: user } = useCurrentUser();
  const { data: profile } = useUserProfile(user?.id);
  const { data: children = [] } = useChildren(user?.id);
  const { data: invites = [] } = useMyChildInvites();
  const addChild = useAddChild(user?.id);
  const deleteChild = useDeleteChild(user?.id);
  const saveSchedule = useSaveMySchedule(user?.id);

  const { household } = useHousehold();
  const steps = startSteps(household);
  const [step, setStep] = useState(0);
  const current = steps[step];
  /** The step that ends with everything so far being saved. */
  const saves = steps[step + 1] !== "living" && current !== "parent";
  const [typed, setTyped] = useState("");
  const [names, setNames] = useState<string[]>([]);
  /** By the child's name, or ALL. */
  const [plans, setPlans] = useState<Record<string, Plan>>({});
  /** Whose plan is on the screen. */
  const [planOf, setPlanOf] = useState(ALL);
  // Name to id. Kept when saving stops halfway, so trying again makes no doubles.
  const [created, setCreated] = useState<Record<string, string>>({});
  const [invited, setInvited] = useState<string[]>([]);
  const [codeOpen, setCodeOpen] = useState(false);
  const tapped = useLinkedCode();
  const linked = opensLinks ? tapped : null;
  /** The answer that the other parent has not added the children. */
  const [isFirst, setIsFirst] = useState(false);
  /** An invite was accepted here, so children come from the other parent. */
  const [cameFromOther, setCameFromOther] = useState(false);
  /** After that, or when it is opened with children: asks whether there are more, or they are being added. */
  const [more, setMore] = useState<"asks" | "adds" | null>(children.length > 0 ? "asks" : null);
  const [codeSent, setCodeSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsName, setNeedsName] = useState(false);
  const nameField = useRef<TextInput>(null);
  const isTyping = useKeyboardState((keyboard) => keyboard.isVisible);

  const codesReady = useCodesReady(user?.id);

  // The other parent has no account yet, but is in the schedule all the same.
  const people = useMemo(
    () => withDistinctColors([
      { id: user?.id ?? "", name: "", color: profile?.color },
      {
        id: otherParentId(t("start.withOther")),
        name: t("start.withOther"),
        short: t("start.otherShort"),
        color: CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
      },
    ], user?.id, colors.primary),
    [colors.primary, profile?.color, t, user?.id],
  );
  const scheduleIn = (plan: Plan | undefined) =>
    user && plan ? mySchedule(plan, user.id, formatLocalDateKey(new Date())) : null;
  const plan = plans[planOf] ?? NO_PLAN;
  const mine = scheduleIn(plan);
  const isEach = planOf !== ALL;
  const isAnswered = (item: Plan | undefined) =>
    !item?.unseen && (!!item?.none || !!scheduleIn(item));
  /** The next child without an answer, when each has their own. */
  const nextWithout = (all: Record<string, Plan>) =>
    isEach ? names.find((name) => name !== planOf && !isAnswered(all[name])) : undefined;
  const change = (part: Partial<Plan>) =>
    setPlans((before) => ({
      ...before,
      [planOf]: { ...(before[planOf] ?? NO_PLAN), ...part, none: false },
    }));
  const shownRows = useMemo(
    () => draftRows(plan.rolling && mine ? { [people[0].id]: mine } : plan.drafts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, people],
  );

  // Another child or step begins at the top.
  const scroller = useRef<React.ComponentRef<typeof KeyboardAwareScrollView>>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [step, planOf]);

  const showPlanOf = (name: string) => {
    setPlans((before) => ({
      ...before,
      [name]: { ...(before[name] ?? NO_PLAN), unseen: false },
    }));
    setPlanOf(name);
  };
  const setIsEach = (each: boolean) => {
    if (each === isEach) return;
    if (each) {
      // What is chosen for all is where each of them begins.
      const start = plans[ALL] ?? NO_PLAN;
      setPlans((before) => ({
        ...before,
        ...Object.fromEntries(names.map((name) => [name, before[name] ?? { ...start, unseen: true }])),
      }));
      showPlanOf(names[0]);
    } else {
      setPlans(({ [ALL]: shared, ...rest }) => ({ ...rest, [ALL]: shared ?? plan }));
      setPlanOf(ALL);
    }
  };

  // Children came with the code. There may be others, with somebody else, so that
  // is asked. Those that were written here as well are not added once more.
  const hasCome = (name: string) =>
    !created[name] && children.some((child) => sameName(name, child.name));
  useEffect(() => {
    if (!cameFromOther || codeOpen || linked || saving || current !== "children" || !children.length) return;
    const left = names.filter((name) => !hasCome(name));
    if (more && left.length === names.length) return;
    const leftTyped = hasCome(typed) ? "" : typed;
    setNames(left);
    setTyped(leftTyped);
    setMore(left.length === 0 && !leftTyped.trim() ? "asks" : "adds");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameFromOther, codeOpen, linked, children]);
  const asksMore = current === "children" && more === "asks";

  // Before any names: two parents who both add the children get each of them twice.
  const asksOther =
    current === "children" &&
    household !== "alone" &&
    codesReady &&
    !isFirst &&
    !more &&
    children.length === 0 &&
    invites.length === 0;

  const isLow = current !== "living";
  // With the keyboard up, many names would push what is asked out of sight, so it
  // is moved above them. Both heights shrink as much by that: it stays decided.
  const [room, setRoom] = useState(0);
  const [needed, setNeeded] = useState(0);
  const isPinned = isLow && isTyping && needed > room + 1;
  const keepLow = () => {
    if (isLow && isTyping) scroller.current?.scrollToEnd({ animated: false });
  };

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

  const save = async (all: string[], schedules: { of: string[]; draft: CustodyDraft }[] = []) => {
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
      for (const { of, draft } of schedules) {
        await saveSchedule.mutateAsync({
          childIds: of.map((name) => ids[name]),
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

  /** On to the next child without an answer, or everything is saved. */
  const goOn = (all: Record<string, Plan>) => {
    const without = nextWithout(all);
    if (without) return showPlanOf(without);
    const groups = isEach ? names.map((name) => [name]) : [names];
    void save(
      names,
      groups.flatMap((of) => {
        const draft = scheduleIn(all[isEach ? of[0] : ALL]);
        if (draft) return [{ of, draft }];
        // Saved before, and taken away after going back.
        const saved = of.filter((name) => created[name]);
        return saved.length > 0 && user ? [{ of: saved, draft: noDays(user.id) }] : [];
      }),
    );
  };

  const next = () => {
    if (current === "children") {
      const all = addTyped();
      if (!all || all.length === 0) return;
      if (saves) void save(all);
      else {
        // The names may have changed since the last time here.
        if (isEach && (all.length < 2 || !all.includes(planOf))) setPlanOf(ALL);
        setStep(step + 1);
      }
    } else if (current === "living") {
      if (isAnswered(plan)) goOn(plans);
    } else {
      onDone();
    }
  };

  const who = names.length === 1 ? names[0] : t("start.theChildren");
  const hasInvited = codeSent || invited.length > 0;
  const childIds = names.map((name) => created[name]).filter(Boolean);
  const { data: guardians } = useChildGuardians(children.map(({ id }) => id));
  /** Those who share the children that were here before, and not the ones added now. */
  const others = [
    ...new Set(
      children
        .filter(({ id }) => !childIds.includes(id))
        .flatMap(({ id }) => guardians?.[id] ?? [])
        .filter((person) => person.userId !== user?.id && !person.isKid && person.name)
        .map((person) => person.name),
    ),
  ];
  const list = (all: string[]) =>
    all.length < 2
      ? all.join("")
      : t("custody.and", { first: all.slice(0, -1).join(", "), last: all[all.length - 1] });
  // From then on the days are for two to agree on, and not changed in here.
  const isShared = childIds.some((id) => (guardians?.[id]?.length ?? 0) > 1);

  const drop = (name: string) => {
    const left = names.filter((item) => item !== name);
    setNames(left);
    setCreated(({ [name]: _gone, ...rest }) => rest);
    setCodeSent(false);
    setInvited([]);
    if (more && left.length === 0 && !typed.trim()) setMore("asks");
  };

  /** A child that is saved already is deleted, so that is asked about first. */
  const remove = (name: string) => {
    if (!created[name]) return drop(name);
    Alert.alert(t("childSettings.deleteTitle", { name }), t("start.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("childSettings.removeChild"),
        style: "destructive",
        onPress: () =>
          deleteChild.mutate(
            { childId: created[name], isShared: false },
            {
              onSuccess: () => drop(name),
              onError: () => alertFailed(t("childSettings.deleteFailed")),
            },
          ),
      },
    ]);
  };

  const { title, body } = {
    children: {
      title: t(asksOther ? "start.otherTitle" : asksMore ? "start.moreTitle" : more ? "start.moreNames" : "start.childrenTitle"),
      body:
        !asksOther && !asksMore && more && others.length > 0
          ? t("start.notShared", { name: list(others) })
          : t(asksOther ? "start.otherBody" : asksMore ? "start.moreBody" : "start.childrenBodyAlone"),
    },
    living: {
      // By name: some may have been here before, and this is not about them.
      title: isEach
        ? t("start.livingTitle", { name: planOf })
        : t(names.length > 1 ? "start.livingTitleAll" : "start.livingTitle", { name: list(names) }),
      body: null,
    },
    // With children from before, it has to say which of them this is about.
    parent: {
      title: more ? t("start.parentTitleFor", { children: list(names) }) : t("start.parentTitle"),
      body: null,
    },
  }[current];

  const heading = (
    <AppText variant="headline" accessibilityRole="header">
      {title}
    </AppText>
  );

  const page = (
    <Screen>
      <ScreenHeader
        title={
          steps.length > 1
            ? t("start.step", { step: String(step + 1), of: String(steps.length) })
            : t("home.addChild")
        }
        hideBell
        // A child that is saved is taken away on the first step, not by leaving it.
        showBack={!asksMore && (step === 0 ? childIds.length === 0 : !isShared)}
        onBack={() => {
          setError(null);
          if (step === 0 && more) {
            setNames([]);
            setTyped("");
            setNeedsName(false);
            setMore("asks");
          } else if (step === 0 && isFirst) setIsFirst(false);
          else if (step === 0) onBack();
          else setStep(step - 1);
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

      {isPinned ? (
        <View
          style={{
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.xl,
            maxWidth: 640,
            width: "100%",
            alignSelf: "center",
          }}
        >
          {heading}
        </View>
      ) : null}
      <KeyboardAwareScrollView
        ref={scroller}
        style={{ flex: 1 }}
        bottomOffset={24}
        // Down by the buttons, what is typed in is above the keyboard already. The
        // last of a long list is kept there too.
        enabled={!isLow}
        onLayout={({ nativeEvent }) => {
          setRoom(nativeEvent.layout.height);
          keepLow();
        }}
        onContentSizeChange={(_width, height) => {
          setNeeded(height);
          keepLow();
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: isPinned ? 0 : spacing.xl,
          paddingBottom: spacing.xxl,
          maxWidth: 640,
          width: "100%",
          alignSelf: "center",
          // Little on the page: it goes down to the buttons, near the thumb.
          ...(isLow ? { flexGrow: 1, justifyContent: "flex-end", paddingBottom: 0 } : null),
        }}
      >
        {/* The keyboard needs the space. What is below stays where it is. */}
        {isLow && !isTyping ? <LogoHero /> : null}
        {isPinned ? null : heading}
        {body ? (
          <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
            {body}
          </AppText>
        ) : null}
        <View style={{ height: body && !isLow ? spacing.xl : spacing.md }} />

        {current === "children" ? (
          <>
            {/* Somebody has added the children already, so that is answered first. */}
            {groupInvites(invites).map((group) => (
              // One by one they are answered, and the card stays the same until all are.
              <Card key={group[0].invited_by ?? group[0].inviter_name} style={{ marginBottom: spacing.xl }}>
                <InviteAnswer
                  invites={group}
                  onDone={(accepted) => {
                    if (accepted) setCameFromOther(true);
                  }}
                />
              </Card>
            ))}
            {more ? (
              <RowGroup style={{ marginBottom: spacing.md }}>
                {children
                  .filter((child) => !names.some((name) => created[name] === child.id))
                  .map((child) => (
                    <View
                      key={child.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing.md,
                        minHeight: 52,
                        paddingHorizontal: spacing.lg,
                      }}
                    >
                      <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                      <AppText variant="callout" weight="600" style={{ flex: 1 }}>
                        {child.name}
                      </AppText>
                    </View>
                  ))}
              </RowGroup>
            ) : null}
          </>
        ) : null}

        {current === "children" && !asksMore && !asksOther ? (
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("common.deleteItem", { name })}
                  hitSlop={12}
                  disabled={saving || deleteChild.isPending}
                  onPress={() => remove(name)}
                >
                  <Ionicons name="close" size={20} color={colors.inkSecondary} />
                </Pressable>
              </View>
            ))}
            <Field
              ref={nameField}
              label={t("home.firstName")}
              value={typed}
              error={needsName ? t("start.nameFirst") : null}
              onChangeText={(value) => {
                setTyped(value);
                setNeedsName(false);
                setError(null);
              }}
              autoCapitalize="words"
              autoCorrect={false}
              autoFocus={invites.length === 0 && childIds.length === 0}
              returnKeyType="done"
              // Stays in the field, ready for the next child.
              submitBehavior="submit"
              onSubmitEditing={addTyped}
              containerStyle={{ marginBottom: spacing.md, marginTop: names.length > 0 ? spacing.sm : 0 }}
            />
            <Button
              label={t("start.addName")}
              icon="add"
              variant="secondary"
              onPress={() => {
                if (typed.trim()) addTyped();
                else setNeedsName(true);
                nameField.current?.focus();
              }}
            />
          </>
        ) : null}

        {current === "living" ? (
          <>
            {names.length > 1 ? (
              <View style={{ gap: spacing.md, marginBottom: spacing.lg }}>
                <Segmented
                  value={isEach ? "each" : "all"}
                  onChange={(value) => setIsEach(value === "each")}
                  options={[
                    { value: "all", label: t("start.sameForAll") },
                    { value: "each", label: t("start.eachChild") },
                  ]}
                />
                {isEach ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                    {names.map((name) => (
                      <Chip
                        key={name}
                        label={name}
                        selected={name === planOf}
                        icon={
                          isAnswered(plans[name]) ? (
                            <Ionicons name="checkmark" size={16} color={colors.primary} />
                          ) : undefined
                        }
                        onPress={() => showPlanOf(name)}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
            <CustodyMonth
              userId={user?.id}
              guardians={people.map((person) =>
                person.id === user?.id ? { ...person, name: t("custody.youLabel") } : person,
              )}
              schedules={shownRows}
              startsOn={plan.rolling?.start}
            />
            <CustodyPlanEditor
              // Each child opens with nothing unfolded.
              key={planOf}
              childName={isEach ? planOf : who}
              guardians={people}
              currentUserId={user?.id}
              drafts={plan.drafts}
              onChange={(drafts) => change({ drafts })}
              rolling={plan.rolling}
              onRollingChange={(rolling) => change({ rolling })}
              handover={plan.handover}
              onHandoverChange={(handover) => change({ handover })}
            />
          </>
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
              simple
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
          borderTopWidth: isLow ? 0 : 1,
          borderTopColor: colors.line,
          maxWidth: 640,
          width: "100%",
          alignSelf: "center",
        }}
      >
        {asksOther ? (
          <View style={{ gap: spacing.sm }}>
            <Button
              label={t("start.otherYes")}
              icon="ticket-outline"
              size="lg"
              onPress={() => setCodeOpen(true)}
            />
            <Button
              label={t("start.otherNo")}
              icon="add"
              variant="secondary"
              size="lg"
              onPress={() => setIsFirst(true)}
            />
          </View>
        ) : asksMore ? (
          <>
            <Button label={t("start.moreNo")} size="lg" onPress={onDone} />
            <Button
              label={t("start.moreYes")}
              icon="add"
              variant="secondary"
              size="lg"
              onPress={() => setMore("adds")}
              style={{ marginTop: spacing.sm }}
            />
          </>
        ) : (
          <>
            {error || (offline && saves) ? (
              <AppText variant="footnote" tone={error ? "danger" : "secondary"} style={{ marginBottom: spacing.sm }}>
                {error ?? t("start.offline")}
              </AppText>
            ) : null}
            <Button
              label={t(
                current !== "parent"
                  ? !saves || (current === "living" && nextWithout(plans))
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
                (current === "living" && !isAnswered(plan))
              }
              onPress={next}
            />
            {/* Not everybody has agreed on one, and nobody should have to make one up. */}
            {current === "living" && !mine ? (
              <Button
                label={t("start.noSchedule")}
                variant="ghost"
                disabled={saving || offline}
                onPress={() => {
                  const all = { ...plans, [planOf]: { ...NO_PLAN, none: true } };
                  setPlans(all);
                  goOn(all);
                }}
                style={{ marginTop: spacing.sm }}
              />
            ) : null}
          </>
        )}
      </View>
      <CodeSheet
        visible={codeOpen || !!linked}
        code={linked}
        onClose={() => {
          setCodeOpen(false);
          if (linked) setLinkedCode(null);
        }}
        onAccepted={() => setCameFromOther(true)}
      />
    </Screen>
  );

  // Keeps the button above the keyboard.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {page}
    </KeyboardAvoidingView>
  );
}
