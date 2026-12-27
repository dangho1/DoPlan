import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useAskedChildren, useMarkAsked, useProposeSchedules } from "@/hooks/queries/useStartGuide";
import { useTheme } from "@/hooks/useTheme";
import { scheduleDrafts } from "@/lib/copyChild";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { getDraftsRolling } from "@/lib/calendar/custodyPlan";
import { withTheRest } from "@/lib/startGuide";
import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { AppText, Button, Card, showToast } from "./ui";

/**
 * What was filled in before the other parent joined goes to them to answer. With
 * turns, they are in it already and it is sent at once. With only your own days,
 * this asks on Home whether they have the rest of the time.
 */
export function RestOfTimePrompt({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const { data: children = [] } = useChildren(userId);
  const ids = children.map((child) => child.id);
  const { data: guardians } = useChildGuardians(ids);
  const { data: schedules } = useCustodySchedules(ids, !!userId);
  const { data: proposals } = useCustodyScheduleProposals(ids, userId);
  const { data: asked } = useAskedChildren(userId);
  const markAsked = useMarkAsked(userId);
  const propose = useProposeSchedules(userId);

  const isReady = !!userId && !!guardians && !!schedules && !!proposals && !!asked;
  const waiting = (isReady ? children : []).flatMap((child) => {
    if (!isReady) return [];
    const both = (guardians[child.id] ?? []).filter(({ isKid }) => !isKid);
    const other = both.find((guardian) => guardian.userId !== userId);
    if (both.length !== 2 || !both.some((guardian) => guardian.userId === userId) || !other || asked.includes(child.id)) return [];
    if (proposals.some((proposal) => proposal.child_id === child.id)) return [];
    const drafts = scheduleDrafts(
      schedules.filter((row) => row.child_id === child.id),
      both.map((guardian) => guardian.userId),
    );
    const proposed = withTheRest(drafts, userId, other.userId);
    return proposed ? [{ child, other, drafts: proposed }] : [];
  });

  const sent = useRef<string[]>([]);
  const toSend = waiting.filter(
    ({ child, drafts }) => getDraftsRolling(drafts) && !sent.current.includes(child.id),
  );
  const { mutate: sendAtOnce } = propose;
  const { mutate: mark } = markAsked;
  const sendKey = offline ? "" : toSend.map(({ child }) => child.id).join();
  useEffect(() => {
    if (!sendKey) return;
    const childIds = toSend.map(({ child }) => child.id);
    sent.current.push(...childIds);
    const to = toSend[0].other.name || t("child.guardian");
    sendAtOnce(
      toSend.map(({ child, drafts }) => ({ childId: child.id, drafts })),
      {
        onSuccess: () => {
          mark(childIds);
          showToast(t("start.restSent", { name: to }));
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendKey]);

  const questions = waiting.filter(({ drafts }) => !getDraftsRolling(drafts));
  if (questions.length === 0) return null;

  // One question for the children they share, and the next parent after that.
  const { other } = questions[0];
  const shared = questions.filter((item) => item.other.userId === other.userId);
  const sharedIds = shared.map((item) => item.child.id);
  const name = other.name || t("child.guardian");

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <AppText variant="callout" weight="600">
        {t("start.restTitle", { name })}
      </AppText>
      <AppText variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
        {t("start.restBody", {
          name,
          children: shared.map((item) => item.child.name.trim()).join(", "),
        })}
      </AppText>
      {propose.isError ? (
        <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.sm }}>
          {t("start.restFailed")}
        </AppText>
      ) : null}
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={t("chat.notNow")}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          disabled={propose.isPending}
          onPress={() => markAsked.mutate(sharedIds)}
        />
        <Button
          label={t("start.restSend")}
          size="sm"
          style={{ flex: 1 }}
          loading={propose.isPending}
          disabled={offline}
          onPress={() =>
            propose.mutate(
              shared.map(({ child, drafts }) => ({ childId: child.id, drafts })),
              {
                onSuccess: () => {
                  markAsked.mutate(sharedIds);
                  showToast(t("start.restSent", { name }));
                },
              },
            )
          }
        />
      </View>
    </Card>
  );
}
