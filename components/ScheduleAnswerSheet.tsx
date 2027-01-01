import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import { CustodyPlanEditor } from "@/components/calendar/CustodyPlanEditor";
import { ScheduleComparison } from "@/components/calendar/ScheduleComparison";
import { ScheduleInWords } from "@/components/calendar/ScheduleInWords";
import { PARENT_COLOR_FALLBACKS } from "@/constants/ParentColors";
import {
  useAnswerSchedule,
  type ScheduleAnswer,
  type ScheduleTalk,
} from "@/hooks/queries/useScheduleTalks";
import { useTheme } from "@/hooks/useTheme";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { getDraftsRolling, isEmptyCustodyPlan } from "@/lib/calendar/custodyPlan";
import { withDistinctColors } from "@/lib/calendar/guardianColors";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { sameDrafts } from "@/lib/copyChild";
import { readHouseholdProposal } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { fromChosen, ScheduleChanged, toChosen } from "@/lib/scheduleTalk";
import type { ChosenSchedule } from "@/lib/startGuide";
import React, { useState } from "react";
import { View } from "react-native";
import { HOUSEHOLD_ASKS, HouseholdAnswer, useHasChoices } from "./HouseholdAsk";
import { ChildNames } from "./ChildNames";
import { HouseholdNotice } from "./HouseholdNotice";
import { AppText, Button, Sheet, showToast } from "./ui";

/** The other parent's schedule: say yes, or change it and send it back. */
export function ScheduleAnswerSheet({
  userId,
  talk,
  visible,
  onClose,
}: {
  userId: string | undefined;
  talk: ScheduleTalk;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const send = useAnswerSchedule(userId);
  /** Set while something else is being suggested. */
  const [chosen, setChosen] = useState<ChosenSchedule | null>(null);
  const [failed, setFailed] = useState(false);

  const { me, other, children, proposal, isFirst } = talk;
  const name = other.name || t("child.guardian");
  const names = children.map((child) => child.name).join(", ");
  const today = formatLocalDateKey(new Date());
  const ids = [me.userId, other.userId];
  const people = withDistinctColors(
    [me, other].map((person, index) => ({
      id: person.userId,
      name: person.userId === userId ? t("custody.youLabel") : name,
      color: person.color || PARENT_COLOR_FALLBACKS[index],
    })),
    userId,
    colors.primary,
  );
  const asProposal = (schedule: ChosenSchedule, childId = children[0].id) =>
    fromChosen(schedule, children.find(({ id }) => id === childId)?.saved ?? {}, ids, today);
  const shown = chosen ? asProposal(chosen) : proposal;
  const isChanged = !!chosen && !sameDrafts(asProposal(toChosen(proposal)), shown);
  // What applies now is only shown again for a child who has something else.
  const compared = children.filter(
    (child, index) =>
      children.findIndex((earlier) => sameDrafts(earlier.saved, child.saved)) === index,
  );

  const close = () => {
    setChosen(null);
    setFailed(false);
    onClose();
  };
  const answer = (given: ScheduleAnswer) => {
    setFailed(false);
    send.mutate(
      { talk, ...given },
      {
        onError: (error) => {
          if (error instanceof ScheduleChanged) {
            close();
            showToast(t("talk.changed"));
          } else setFailed(true);
        },
        onSuccess: (result) => {
          close();
          showToast(
            t(
              given.answer === "no"
                ? "custody.rejectedBody"
                : result === "sent"
                  ? given.answer === "yes"
                    ? "talk.saidYes"
                    : "talk.sent"
                  : "custody.approvedBody",
              { name },
            ),
          );
        },
      },
    );
  };
  const busy = send.isPending || offline;
  const hasChoices = useHasChoices(userId, talk);

  // No days to look at, so it is only said and answered.
  const kind = readHouseholdProposal(proposal, other.userId);
  if (kind === "together" || kind === "leave") {
    return (
      <Sheet
        visible={visible}
        onClose={close}
        title={t(HOUSEHOLD_ASKS[kind].title, { name })}
        subtitle={t(HOUSEHOLD_ASKS[kind].body, { name })}
        footer={<HouseholdAnswer userId={userId} talk={talk} onDone={close} />}
      >
        {hasChoices ? null : <ChildNames userId={userId} items={children} />}
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={t(chosen ? "talk.suggestOther" : "talk.from", { name })}
      scrollKey={chosen ? "change" : "look"}
      footer={
        chosen ? (
          <Button
            label={t("calendar.sendProposal")}
            size="lg"
            loading={send.isPending}
            disabled={busy || !isChanged || isEmptyCustodyPlan(shown)}
            onPress={() =>
              answer({ answer: "other", proposalFor: (id) => asProposal(chosen, id) })
            }
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button
                label={t("talk.suggestOther")}
                variant="secondary"
                style={{ flex: 1 }}
                disabled={busy}
                onPress={() => setChosen(toChosen(proposal))}
              />
              <Button
                label={t("custody.approve")}
                style={{ flex: 1 }}
                loading={send.isPending}
                disabled={busy}
                onPress={() => answer({ answer: "yes" })}
              />
            </View>
            {/* Without a schedule from before, a no would leave them with nothing. */}
            {isFirst ? null : (
              <Button
                label={t("custody.reject")}
                variant="ghost"
                size="sm"
                disabled={busy}
                onPress={() => answer({ answer: "no" })}
              />
            )}
          </View>
        )
      }
    >
      <ChildNames userId={userId} items={children} style={{ marginBottom: spacing.lg }} />
      {failed ? (
        <AppText variant="footnote" tone="danger" style={{ marginBottom: spacing.md }}>
          {t("start.restFailed")}
        </AppText>
      ) : null}
      {chosen ? null : (
        <>
          <HouseholdNotice
            userId={userId}
            name={name}
            proposal={proposal}
            requestedBy={other.userId}
            childIds={children.map(({ id }) => id)}
            requestIds={talk.requestIds}
            disabled={send.isPending}
            onDone={close}
          />
          <ScheduleInWords drafts={proposal} guardians={people} currentUserId={userId} />
        </>
      )}
      {isFirst || chosen ? (
        <CustodyMonth
          userId={userId}
          guardians={people}
          schedules={draftRows(shown)}
          startsOn={getDraftsRolling(shown)?.start}
        />
      ) : (
        compared.map((child) => (
          <View key={child.id} style={{ marginBottom: spacing.lg }}>
            {compared.length > 1 ? (
              <AppText variant="callout" weight="600">
                {child.name}
              </AppText>
            ) : null}
            <ScheduleComparison
              current={draftRows(child.saved)}
              proposal={proposal}
              guardians={people}
              currentUserId={userId}
            />
          </View>
        ))
      )}
      {chosen ? (
        <CustodyPlanEditor
          childName={children.length === 1 ? names : t("start.theChildren")}
          guardians={people}
          currentUserId={userId}
          drafts={chosen.drafts}
          onChange={(drafts) => setChosen((now) => now && { ...now, drafts })}
          rolling={chosen.rolling}
          onRollingChange={(rolling) => setChosen((now) => now && { ...now, rolling })}
          handover={chosen.handover}
          onHandoverChange={(rule) => setChosen((now) => now && { ...now, handover: rule })}
        />
      ) : null}
    </Sheet>
  );
}
