import { usePendingInvites } from "@/hooks/queries/useChildInvites";
import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { useJoinedInvites } from "@/hooks/queries/useJoinedInvites";
import { useScheduleTalks, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { useAnswerHousehold } from "@/hooks/useAnswerHousehold";
import { useShareMore } from "@/hooks/useShareMore";
import { useTheme } from "@/hooks/useTheme";
import { childrenToShare, readHouseholdProposal, type ProposalKind } from "@/lib/householdProposal";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import React, { useState } from "react";
import { View } from "react-native";
import { ChildNames } from "./ChildNames";
import { HOUSEHOLD_TEXT } from "./HouseholdChoices";
import { ShareMoreChoices } from "./ShareMore";
import { Ionicons } from "@expo/vector-icons";
import { AppText, Button, Card, Chip, HoldButton } from "./ui";

export const HOUSEHOLD_ASKS: Record<ProposalKind, { title: TranslationKey; body: TranslationKey }> = {
  together: { title: "household.asks", body: "household.asksBody" },
  alone: { title: "household.asksAlone", body: "household.asksAloneBody" },
  leave: { title: "household.asksLeave", body: "household.asksLeaveBody" },
};

/** The same, to whoever asked. */
export const HOUSEHOLD_SENT: Record<ProposalKind, TranslationKey> = {
  together: "household.sentTogether",
  alone: "household.sentAlone",
  leave: "household.sentLeave",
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
  const invites = useJoinedInvites(userId).joined[talk.key] ?? [];
  const items = [
    ...talk.children,
    ...invites.map((invite) => ({ id: invite.child_id, name: invite.child_name.trim() })),
  ];
  /** The children it is not a yes for. */
  const [out, setOut] = useState<string[]>([]);
  const yesTo = items.flatMap(({ id }) => (out.includes(id) ? [] : [id]));
  const kind = readHouseholdProposal(talk.proposal, talk.other.userId);
  const isLeave = kind === "leave";
  // They can't ask about children they don't know of, so those are added here.
  const { children: family } = useFamilySchedule(userId);
  const { data: pending } = usePendingInvites((family ?? []).map((child) => child.id));
  const mine =
    kind === "together" ? childrenToShare(family ?? [], talk.other.userId, pending ?? []) : [];
  const [added, setAdded] = useState<string[]>([]);
  const more = useShareMore(
    userId ?? "",
    added.filter((id) => mine.some((child) => child.id === id)),
  );
  const answer = async (given: "yes" | "no") => {
    const isSent = await send(talk, invites, given === "yes" ? yesTo : []);
    // The answer stands, whatever comes of the invite.
    if (isSent && given === "yes" && mine.length > 0) {
      await more.share(talk.other.userId, mine.map(({ id }) => id));
    }
    onDone?.();
  };
  const names = invites.map((invite) => invite.child_name.trim());
  const button = (given: "yes" | "no") => ({
    size: "sm" as const,
    style: { flex: 1 },
    loading: answering === given,
    disabled: offline || !!answering || more.isPending || (given === "yes" && yesTo.length === 0),
    onPress: () => void answer(given),
  });
  return (
    <View style={{ flex: 1, gap: spacing.sm }}>
      {items.length > 1 ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            {items.map(({ id, name }) => (
              <Chip
                key={id}
                label={name}
                selected={!out.includes(id)}
                onPress={() =>
                  setOut(out.includes(id) ? out.filter((other) => other !== id) : [...out, id])
                }
              />
            ))}
          </View>
          <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.xs }}>
            {[
              names.length > 0
                ? t("household.asksNew", {
                    children:
                      names.length < 2
                        ? names[0]
                        : t("custody.and", {
                            first: names.slice(0, -1).join(", "),
                            last: names[names.length - 1],
                          }),
                  })
                : "",
              t("household.asksPick"),
            ]
              .join(" ")
              .trim()}
          </AppText>
        </>
      ) : null}
      {mine.length > 0 ? (
        <View style={{ marginBottom: spacing.xs }}>
          <ShareMoreChoices
            name={talk.other.name || t("child.guardian")}
            items={mine}
            chosen={added}
            onChange={setAdded}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        <Button label={t("activities.decline")} variant="secondary" {...button("no")} />
        {isLeave && !button("yes").disabled ? (
          // The child goes away here, so it takes more than a tap.
          <HoldButton
            label={t("childSettings.leaveChild", {
              name: items.flatMap(({ id, name }) => (yesTo.includes(id) ? [name] : [])).join(", "),
            })}
            icon="exit-outline"
            tone="danger"
            style={{ flex: 2, minHeight: 40 }}
            onHeld={button("yes").onPress}
          />
        ) : (
          <Button label={t("activities.approve")} {...button("yes")} />
        )}
      </View>
    </View>
  );
}

/** Whether the answer has the children in it, to choose between. */
export const useHasChoices = (userId: string | undefined, talk: ScheduleTalk | undefined) => {
  const { joined } = useJoinedInvites(userId);
  return !!talk && talk.children.length + (joined[talk.key]?.length ?? 0) > 1;
};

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
  const hasChoices = useHasChoices(userId, talk);
  const kind = talk && readHouseholdProposal(talk.proposal, talk.other.userId);
  if (!talk || !kind) return null;
  const { title, body } = HOUSEHOLD_ASKS[kind];
  const name = talk.other.name || t("child.guardian");

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Ionicons name={kind === "leave" ? "exit-outline" : HOUSEHOLD_TEXT[kind].icon} size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {t(title, { name })}
          </AppText>
          <AppText variant="footnote" tone="secondary">
            {t(body, { name })}
          </AppText>
        </View>
      </View>
      {hasChoices ? (
        <View style={{ height: spacing.md }} />
      ) : (
        <ChildNames userId={userId} items={talk.children} style={{ marginVertical: spacing.md }} />
      )}
      {offline ? (
        <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
          {t("start.offline")}
        </AppText>
      ) : null}
      <HouseholdAnswer userId={userId} talk={talk} />
    </Card>
  );
}
