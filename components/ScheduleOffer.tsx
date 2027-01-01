import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useKeepHousehold } from "@/hooks/queries/useKeepHousehold";
import { useDeclineSchedule, useHousehold, useSaveHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import type { HouseholdProposal } from "@/lib/householdProposal";
import { useIsOffline } from "@/lib/network";
import { getScheduleOffer, readDeclined } from "@/lib/scheduleOffer";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { ChildNames } from "./ChildNames";
import { HOUSEHOLD_TEXT } from "./HouseholdChoices";
import { ShareMoreCard } from "./ShareMore";
import { AppText, Button, Card, IconButton, showToast } from "./ui";

/**
 * On Home for whoever has said that custody has nothing to do with them, when
 * the other parent uses a schedule: the two have answered differently, so it is
 * asked which is right before anything changes for either of them.
 */
export function ScheduleOffer({
  userId,
  onChoose,
}: {
  userId: string | undefined;
  /** With several children, it is chosen which of them it is about. */
  onChoose: (household: HouseholdProposal) => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(userId);
  const ids = children.map((child) => child.id);
  const { data: guardians } = useChildGuardians(ids);
  const { data: schedules } = useCustodySchedules(ids, !!userId);
  const { data: proposals } = useCustodyScheduleProposals(ids, userId);
  const accept = useSaveHousehold();
  const decline = useDeclineSchedule();
  const keep = useKeepHousehold(userId);
  const { household, mayHaveCustody } = useHousehold();
  if (!userId || !user || !guardians || !schedules || !proposals) return null;

  const offer = getScheduleOffer({
    userId,
    // Those who live otherwise have days without that being a question.
    children: children.filter((child) => !mayHaveCustody(child.id)),
    guardians,
    schedules,
    proposals,
    declined: readDeclined(user.user_metadata?.schedule_declined),
  });
  // The two agree, or have been asked, so the rest of the children come next.
  if (!offer) return <ShareMoreCard userId={userId} />;
  const isSaving = accept.isPending || decline.isPending || keep.isPending;
  const name = offer.other.name || t("child.guardian");
  const childIds = offer.children.map(({ id }) => id);
  // Only shown to those who have said one of the two.
  const mine = household === "alone" ? "alone" : "together";
  const failed =
    keep.error instanceof ScheduleChanged
      ? "talk.changed"
      : accept.isError || decline.isError || keep.isError
        ? "household.saveFailed"
        : null;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Ionicons name="swap-horizontal" size={24} color={colors.primary} />
        <AppText variant="callout" weight="600" style={{ flex: 1 }}>
          {t(mine === "alone" ? "clash.titleAlone" : "clash.title")}
        </AppText>
        <IconButton
          icon="close"
          label={t("chat.notNow")}
          disabled={offline || isSaving}
          onPress={() => decline.mutate(childIds)}
        />
      </View>
      <AppText variant="footnote" tone="secondary">
        {t(mine === "alone" ? "clash.bodyAlone" : "clash.body", { name })}
      </AppText>
      <ChildNames userId={userId} items={offer.children} style={{ marginTop: spacing.md }} />
      {offline || failed ? (
        <AppText
          variant="footnote"
          tone={offline ? "secondary" : "danger"}
          style={{ marginTop: spacing.sm }}
        >
          {t(offline || !failed ? "start.offline" : failed)}
        </AppText>
      ) : null}
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={t("clash.apart")}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          loading={accept.isPending}
          disabled={offline || isSaving}
          onPress={() => accept.mutate("apart")}
        />
        <Button
          label={t(HOUSEHOLD_TEXT[mine].label)}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          loading={keep.isPending}
          disabled={offline || isSaving}
          onPress={() => {
            if (children.length > 1) return onChoose(mine);
            keep.mutate(
              {
                household: mine,
                childIds,
                requestIds: proposals
                  .filter((item) => childIds.includes(item.child_id))
                  .map((item) => item.id),
              },
              { onSuccess: () => showToast(t("household.asked", { name })) },
            );
          }}
        />
      </View>
    </Card>
  );
}
