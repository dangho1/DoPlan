import { useScheduleTalks, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { useAnswerHousehold } from "@/hooks/useAnswerHousehold";
import { useTheme } from "@/hooks/useTheme";
import { readHouseholdProposal, type HouseholdProposal } from "@/lib/householdProposal";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import React from "react";
import { View } from "react-native";
import { ChildNames } from "./ChildNames";
import { HOUSEHOLD_TEXT } from "./HouseholdChoices";
import { Ionicons } from "@expo/vector-icons";
import { AppText, Button, Card } from "./ui";

export const HOUSEHOLD_ASKS: Record<HouseholdProposal, { title: TranslationKey; body: TranslationKey }> = {
  together: { title: "household.asks", body: "household.asksBody" },
  alone: { title: "household.asksAlone", body: "household.asksAloneBody" },
};

/** The same, to whoever asked. */
export const HOUSEHOLD_SENT: Record<HouseholdProposal, TranslationKey> = {
  together: "household.sentTogether",
  alone: "household.sentAlone",
};

/** Decline and approve, the same on Home, in the calendar and under the bell. */
export function HouseholdAnswer({
  userId,
  talk,
  onDone,
}: {
  userId: string | undefined;
  talk: ScheduleTalk;
  onDone?: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const { send, answering } = useAnswerHousehold(userId);
  const button = (given: "yes" | "no") => ({
    size: "sm" as const,
    style: { flex: 1 },
    loading: answering === given,
    disabled: offline || !!answering,
    onPress: () => void send(talk, given).then(onDone),
  });
  return (
    <View style={{ flex: 1, flexDirection: "row", gap: spacing.sm }}>
      <Button label={t("activities.decline")} variant="secondary" {...button("no")} />
      <Button label={t("activities.approve")} {...button("yes")} />
    </View>
  );
}

/** When the other parent has changed how the children live, and asks if it is ok. */
export function HouseholdAsk({
  userId,
  childId,
}: {
  userId: string | undefined;
  /** Where only one child is shown. */
  childId?: string;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const talk = useScheduleTalks(userId).find(
    (item) =>
      !item.isAgreed &&
      item.requestIds.length > 0 &&
      readHouseholdProposal(item.proposal, item.other.userId) &&
      (!childId || item.children.some(({ id }) => id === childId)),
  );
  const kind = talk && readHouseholdProposal(talk.proposal, talk.other.userId);
  if (!talk || !kind) return null;
  const { title, body } = HOUSEHOLD_ASKS[kind];
  const name = talk.other.name || t("child.guardian");

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Ionicons name={HOUSEHOLD_TEXT[kind].icon} size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {t(title, { name })}
          </AppText>
          <AppText variant="footnote" tone="secondary">
            {t(body, { name })}
          </AppText>
        </View>
      </View>
      <ChildNames userId={userId} items={talk.children} style={{ marginVertical: spacing.md }} />
      {offline ? (
        <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
          {t("start.offline")}
        </AppText>
      ) : null}
      <HouseholdAnswer userId={userId} talk={talk} />
    </Card>
  );
}
