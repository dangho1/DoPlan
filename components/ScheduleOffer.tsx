import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useDeclineSchedule, useSaveHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { getScheduleOffer, readDeclined } from "@/lib/scheduleOffer";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { ChildNames } from "./ChildNames";
import { AppText, Button, Card } from "./ui";

/**
 * On Home for whoever has said that custody has nothing to do with them, when
 * the other parent uses a schedule. Without it they would never see it, and the
 * other one would wait for an answer.
 */
export function ScheduleOffer({ userId }: { userId: string | undefined }) {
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
  if (!userId || !user || !guardians || !schedules || !proposals) return null;

  const offer = getScheduleOffer({
    userId,
    children,
    guardians,
    schedules,
    proposals,
    declined: readDeclined(user.user_metadata?.schedule_declined),
  });
  if (!offer) return null;
  const isSaving = accept.isPending || decline.isPending;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Ionicons name="swap-horizontal" size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {t(offer.isKept ? "offer.keeps" : "offer.title", { name: offer.other.name || t("child.guardian") })}
          </AppText>
          <AppText variant="footnote" tone="secondary">
            {t("offer.body")}
          </AppText>
        </View>
      </View>
      <ChildNames userId={userId} items={offer.children} style={{ marginTop: spacing.md }} />
      {offline || accept.isError || decline.isError ? (
        <AppText
          variant="footnote"
          tone={offline ? "secondary" : "danger"}
          style={{ marginTop: spacing.sm }}
        >
          {t(offline ? "start.offline" : "household.saveFailed")}
        </AppText>
      ) : null}
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={t("offer.no")}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          loading={decline.isPending}
          disabled={offline || isSaving}
          onPress={() => decline.mutate(offer.children.map(({ id }) => id))}
        />
        <Button
          label={t("offer.yes")}
          size="sm"
          style={{ flex: 2 }}
          loading={accept.isPending}
          disabled={offline || isSaving}
          onPress={() => accept.mutate("apart")}
        />
      </View>
    </Card>
  );
}
