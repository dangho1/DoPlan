import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import { CustodyPlanEditor } from "@/components/calendar/CustodyPlanEditor";
import { CUSTODY_OVERRIDE_THIRD_PARTY_COLOR, PARENT_COLOR_FALLBACKS } from "@/constants/ParentColors";
import { useSaveSchedule } from "@/hooks/useHousehold";
import type { Household } from "@/lib/household";
import { sameGuardians } from "@/lib/copyChild";
import type { ScheduleChild } from "@/hooks/queries/useFamilySchedule";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useTheme } from "@/hooks/useTheme";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { usePreviousSchedules } from "@/hooks/queries/usePreviousSchedules";
import { isEmptyCustodyPlan, rollingToDrafts, withHandover, type CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { withDistinctColors } from "@/lib/calendar/guardianColors";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import {
  chosenNow,
  draftsFor,
  familyPeople,
  forChild,
  forForm,
  haveSameSchedule,
  isNewFor,
} from "@/lib/familySchedule";
import { leaveDrafts, readHouseholdProposal, splitShared } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { otherParentId, type ChosenSchedule } from "@/lib/startGuide";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { ShareMoreChoices } from "./ShareMore";
import { AppText, Button, Chip, Segmented, Sheet, showToast } from "./ui";

const ALL = "";

type Props = {
  userId: string;
  family: ScheduleChild[];
  /** Changed together with the days, and not at all when it is closed. */
  household?: Household;
  /** To what the other parent has proposed for this child. */
  onAnswer?: (childId: string) => void;
  /** `isSaved` when it was not just closed. */
  onClose: (isSaved: boolean) => void;
};

/**
 * When the children are with whom, filled in once for all of them or for one at
 * a time: the same questions as in the start guide and in a child's own schedule.
 */
export function FamilyScheduleSheet(props: Props) {
  const loaded = usePreviousSchedules(props.userId, props.family);
  // The form opens with what they had, so it waits for that. After that it
  // stays, whatever is refreshed under it, with what has been filled in.
  const [before, setBefore] = useState(loaded);
  if (!before && loaded) setBefore(loaded);
  return before ? <ScheduleForm {...props} before={before} /> : null;
}

function ScheduleForm({
  userId,
  family,
  household,
  before,
  onAnswer,
  onClose,
}: Props & {
  /** The days from before they lived together, by child. */
  before: Record<string, CustodyDrafts>;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const { data: profile } = useUserProfile(userId);
  const save = useSaveSchedule(userId);
  const today = formatLocalDateKey(new Date());
  const standIn = otherParentId(t("start.withOther"));

  // Parting may mean that a child only stays with one of them, such as a
  // stepchild. Any of those they share, as the app can't know which.
  const [leaving, setLeaving] = useState<string[]>([]);
  const mayLeave = household
    ? family.filter(
        (child) =>
          child.adults.length === 2 &&
          !child.isTheirs &&
          !(child.pending && readHouseholdProposal(child.pending, userId) === "leave"),
      )
    : [];
  const staying = family.filter((child) => !leaving.includes(child.id));
  /** Then there are no days to choose. */
  const onlyLeaves = staying.length === 0;
  const children = onlyLeaves ? family : staying;

  /** Who "the same for all" is about: with other parents there is no one schedule to agree on. */
  const [lead] = splitShared(children.map((child) => ({ child }))).first;
  const common = children.filter((child) => sameGuardians(child.adults, lead.child.adults));
  const apart = children.filter((child) => !common.includes(child));

  /** What the form begins with. It is not saved until it is sent. */
  const opened = (child: ScheduleChild): ScheduleChild =>
    child.isMissing && before[child.id] ? { ...child, saved: before[child.id] } : child;

  /** One at a time begins with a child who has no schedule: that is what is left to do. */
  const firstId = (children.find((child) => child.isMissing) ?? children[0]).id;
  /** Whose schedule is on the screen. */
  const [shownId, setShownId] = useState(() =>
    common.length > 1 &&
    // A child with days of its own is not written over unless that is chosen.
    haveSameSchedule(common.map(opened), userId, standIn, today) &&
    // What is left to do is not hidden behind a choice.
    (common.some((child) => child.isMissing) || !apart.some((child) => child.isMissing))
      ? ALL
      : firstId,
  );
  /** What has been changed, by child or ALL. */
  const [plans, setPlans] = useState<Record<string, ChosenSchedule>>({});
  const [error, setError] = useState<string | null>(null);

  const isEach = shownId !== ALL;
  const planOf = (child: ScheduleChild): ChosenSchedule =>
    plans[child.id] ??
    // What is chosen for all is where each of them begins.
    (plans[ALL] && common.includes(child) && forChild(plans[ALL], child, userId, standIn)) ??
    chosenNow(opened(child));
  const shown = isEach ? children.filter((child) => child.id === shownId) : common;
  const ids = familyPeople(shown, userId, standIn);
  const plan = isEach
    ? forForm(planOf(shown[0]), shown[0], userId, ids)
    : (plans[ALL] ?? forForm(chosenNow(opened(common[0])), common[0], userId, ids));
  const change = (part: Partial<ChosenSchedule>) => {
    setError(null);
    // From what is there by then: one tap can change two parts of it.
    setPlans((last) => ({ ...last, [shownId]: { ...(last[shownId] ?? plan), ...part } }));
  };

  const setIsEach = (each: boolean) => {
    if (each === isEach) return;
    setError(null);
    if (each) return setShownId(firstId);
    const current = shown[0];
    // What was just changed for one of them is what the others get.
    if (plans[current.id] && common.includes(current)) {
      const people = familyPeople(common, userId, standIn);
      setPlans({ [ALL]: forForm(plans[current.id], current, userId, people) });
    }
    setShownId(ALL);
  };

  const results = (isEach ? children : common).map((child) => {
    const chosen = isEach ? planOf(child) : plan;
    const drafts = draftsFor(chosen, child, userId, standIn, today);
    return {
      child,
      drafts,
      fits: forChild(chosen, child, userId, standIn) !== null,
      isNew: !!drafts && isNewFor(drafts, child, userId, standIn, today),
    };
  });
  const changed = (onlyLeaves ? [] : results).flatMap(({ child, drafts, isNew }) =>
    drafts && isNew ? [{ child, drafts }] : [],
  );
  const strangers = results.filter(({ fits }) => !fits).map(({ child }) => child.name);
  const theirs = shown.filter((child) => child.isTheirs);
  const waiting = shown.filter((child) => child.pending && !child.isTheirs);
  const alone = shown.filter((child) => child.adults.length === 1);
  const unanswered = isEach
    ? changed.flatMap(({ child }) => (child.isTheirs ? [child.name] : []))
    : theirs.map((child) => child.name);
  const isBlocked = !onlyLeaves && (strangers.length > 0 || unanswered.length > 0);
  // What is in the form is what they already have: there is nothing to save.
  const isSaved =
    !onlyLeaves &&
    !isBlocked &&
    changed.length === 0 &&
    shown.every((child) => !isEmptyCustodyPlan(child.pending ?? child.saved));
  const asks = (changed.length > 0 ? changed.map(({ child }) => child) : shown).some(
    (child) => child.adults.length > 1,
  );
  const differs =
    !isEach && !plans[ALL] && !haveSameSchedule(common.map(opened), userId, standIn, today);

  const guardians = withDistinctColors(
    ids.map((id, index) => {
      if (id === userId) {
        return { id, name: t("custody.youLabel"), color: profile?.color || colors.primary };
      }
      const other = children.flatMap((child) => child.others).find((item) => item.userId === id);
      return other
        ? {
            id,
            name: other.name || t("child.guardian"),
            color: other.color || PARENT_COLOR_FALLBACKS[index % PARENT_COLOR_FALLBACKS.length],
          }
        : {
            id,
            name: t("start.withOther"),
            short: t("start.otherShort"),
            color: CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
          };
    }),
    userId,
    colors.primary,
  );
  const letsGo = mayLeave.flatMap((child) =>
    leaving.includes(child.id) ? [{ child, drafts: leaveDrafts(userId, child.adults) }] : [],
  );
  const isFromBefore =
    !plans[shownId] && !plans[ALL] && shown.some((child) => child.isMissing && !!before[child.id]);
  const only = isEach ? shown[0] : null;
  const rows = draftRows(
    (only && draftsFor(plan, only, userId, standIn, today)) ??
      withHandover(
        plan.rolling ? rollingToDrafts(plan.rolling, ids, {}, null, today) : plan.drafts,
        plan.handover,
      ),
    only?.id,
  );

  const close = () => {
    if (letsGo.length === 0 && (Object.keys(plans).length === 0 || changed.length === 0)) return onClose(false);
    Alert.alert(t("custody.unsavedTitle"), t("family.unsavedBody"), [
      { text: t("custody.continueEditing"), style: "cancel" },
      { text: t("custody.discard"), style: "destructive", onPress: () => onClose(false) },
    ]);
  };

  const send = () => {
    setError(null);
    save.mutate(
      {
        items: [...(isSaved ? [] : changed), ...letsGo],
        color: profile?.color || colors.primary,
        household,
      },
      {
        onSuccess: (sentIds) => {
          const names = [
            ...new Set(
              family
                .filter((child) => sentIds.includes(child.id))
                .flatMap((child) => child.others.map((other) => other.name || t("child.guardian"))),
            ),
          ].join(", ");
          onClose(true);
          const notAsked = letsGo.filter(({ child }) => !sentIds.includes(child.id));
          if (notAsked.length > 0) {
            // They have chosen not to be asked about schedules, so nobody has said yes.
            Alert.alert(
              t("household.stillShared", { children: notAsked.map(({ child }) => child.name).join(", ") }),
              t("household.stillSharedBody"),
            );
            return;
          }
          showToast(names ? t("talk.sent", { name: names }) : t("family.scheduleSaved"));
        },
        onError: (problem) =>
          setError(t(problem instanceof ScheduleChanged ? "talk.changed" : "start.saveFailed")),
      },
    );
  };

  const note = error
    ? error
    : offline
      ? t("start.offline")
      : strangers.length > 0
        ? t("family.notGuardian", { children: strangers.join(", ") })
        : // Above the form too, but only while that child is shown.
          unanswered.length > 0 && theirs.length === 0
          ? t("copy.answerFirst", { name: unanswered.join(", ") })
          : // With a proposal on its way, that is said above the form.
            isSaved && waiting.length === 0
            ? t("family.alreadySaved")
            : null;

  return (
    <Sheet
      visible
      tall
      onClose={close}
      title={t("child.custody")}
      subtitle={
        onlyLeaves ? undefined : only ? only.name : common.map((child) => child.name).join(", ")
      }
      scrollKey={shownId}
      footer={
        <>
          {note ? (
            <AppText
              variant="footnote"
              tone={error ? "danger" : "secondary"}
              style={{ marginBottom: spacing.sm }}
            >
              {note}
            </AppText>
          ) : null}
          <Button
            label={t(
              isSaved && letsGo.length === 0 ? "common.done" : asks || letsGo.length > 0 ? "calendar.sendProposal" : "calendar.saveSchedule",
            )}
            size="lg"
            loading={save.isPending}
            disabled={
              isSaved
                ? (!!household || letsGo.length > 0) && offline
                : offline || isBlocked || (changed.length === 0 && letsGo.length === 0)
            }
            onPress={isSaved && !household ? () => onClose(true) : send}
          />
        </>
      }
    >
      {mayLeave.length > 0 ? (
        <View style={{ marginBottom: spacing.lg }}>
          <ShareMoreChoices
            name=""
            items={mayLeave}
            chosen={mayLeave.flatMap((child) => (leaving.includes(child.id) ? [] : [child.id]))}
            onChange={(kept) => {
              setError(null);
              const next = mayLeave.flatMap((child) => (kept.includes(child.id) ? [] : [child.id]));
              const rest = family.filter((child) => !next.includes(child.id));
              // Each on its own when the one on the screen goes, or nobody is left to share it.
              if (rest.length > 0 && (rest.length < 2 || next.includes(shownId))) {
                setShownId(rest[0].id);
              }
              setLeaving(next);
            }}
            title={t("household.keepSharing")}
            hint={
              letsGo.length === 0
                ? t("household.keepSharingHint")
                : t("household.stopSharingHint", {
                    name: [
                      ...new Set(
                        letsGo.flatMap(({ child }) =>
                          child.others.map((other) => other.name || t("child.guardian")),
                        ),
                      ),
                    ].join(", "),
                    children: letsGo.map(({ child }) => child.name).join(", "),
                  })
            }
          />
        </View>
      ) : null}
      {!onlyLeaves && children.length > 1 ? (
        <View style={{ gap: spacing.md, marginBottom: spacing.md }}>
          <Segmented
            value={isEach ? "each" : "all"}
            onChange={(value) => setIsEach(value === "each")}
            options={[
              { value: "all", label: t("start.sameForAll") },
              { value: "each", label: t("start.eachChild") },
            ]}
          />
          {isEach && mayLeave.length > 0 ? (
            // So that it is not taken for the row above with the same names.
            <AppText variant="callout" weight="600">
              {t("family.whoseDays")}
            </AppText>
          ) : null}
          {isEach ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {results.map(({ child, isNew }) => (
                <Chip
                  key={child.id}
                  label={child.name}
                  selected={child.id === shownId}
                  // Changed, and saved together with the others.
                  icon={
                    isNew ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : undefined
                  }
                  onPress={() => {
                    setError(null);
                    setShownId(child.id);
                  }}
                />
              ))}
            </View>
          ) : apart.length > 0 ? (
            <AppText variant="footnote" tone="secondary">
              {t("family.notInCommon", { children: apart.map((child) => child.name).join(", ") })}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {onlyLeaves ? null : (
        <>
          {theirs.length > 0 ? (
            <View style={{ marginBottom: spacing.md, gap: spacing.sm }}>
              <AppText variant="footnote" tone="secondary">
                {t("copy.answerFirst", { name: theirs.map((child) => child.name).join(", ") })}
              </AppText>
              {onAnswer ? (
                <Button
                  label={t("talk.look")}
                  size="sm"
                  variant="secondary"
                  onPress={() => onAnswer(theirs[0].id)}
                />
              ) : null}
            </View>
          ) : waiting.length > 0 ? (
            <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.md }}>
              {t("family.waitingBody", { children: waiting.map((child) => child.name).join(", ") })}
            </AppText>
          ) : null}
          {alone.length > 0 ? (
            <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.md }}>
              {t("family.notShared", { children: alone.map((child) => child.name).join(", ") })}
            </AppText>
          ) : null}
          {differs ? (
            <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.md }}>
              {t("family.differs", { name: common[0].name })}
            </AppText>
          ) : null}

          {isFromBefore ? (
            <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.md }}>
              {t("family.fromBefore")}
            </AppText>
          ) : null}
          <CustodyMonth
            userId={userId}
            childId={only?.id}
            guardians={guardians}
            schedules={rows}
            startsOn={plan.rolling?.start}
          />
          <CustodyPlanEditor
            // Each child opens with nothing unfolded.
            key={shownId}
            childName={only ? only.name : t("start.theChildren")}
            guardians={guardians}
            currentUserId={userId}
            drafts={plan.drafts}
            onChange={(drafts) => change({ drafts })}
            rolling={plan.rolling}
            onRollingChange={(rolling) => change({ rolling })}
            handover={plan.handover}
            onHandoverChange={(handover) => change({ handover })}
          />
        </>
      )}
    </Sheet>
  );
}
