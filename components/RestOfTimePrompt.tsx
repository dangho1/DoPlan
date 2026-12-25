import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useAskedChildren, useMarkAsked, useProposeSchedules } from "@/hooks/queries/useStartGuide";
import { useTheme } from "@/hooks/useTheme";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { scheduleDrafts } from "@/lib/copyChild";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { restOfTheTime } from "@/lib/startGuide";
import React from "react";
import { View } from "react-native";
import { AppText, Button, Card, showToast } from "./ui";

/**
 * The start guide only knows when the children are with you. Once the other
 * parent has joined, this asks on Home whether they have the rest of the time.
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

  if (!userId || !guardians || !schedules || !proposals || !asked) return null;

  const waiting = children.flatMap((child) => {
    const both = (guardians[child.id] ?? []).filter(({ isKid }) => !isKid);
    const other = both.find((guardian) => guardian.userId !== userId);
    if (both.length !== 2 || !both.some((guardian) => guardian.userId === userId) || !other || asked.includes(child.id)) return [];
    if (proposals.some((proposal) => proposal.child_id === child.id)) return [];
    const drafts = scheduleDrafts(
      schedules.filter((row) => row.child_id === child.id),
      both.map((guardian) => guardian.userId),
    );
    if (!drafts[userId]?.days.length || drafts[other.userId].days.length > 0) return [];
    const rest = restOfTheTime(drafts[userId]);
    if (!rest) return [];
    const proposed: CustodyDrafts = { ...drafts, [other.userId]: rest };
    return [{ child, other, drafts: proposed }];
  });
  if (waiting.length === 0) return null;

  // One question for the children they share, and the next parent after that.
  const { other } = waiting[0];
  const shared = waiting.filter((item) => item.other.userId === other.userId);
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
