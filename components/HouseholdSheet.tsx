import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import { usePendingInvites } from "@/hooks/queries/useChildInvites";
import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useHousehold, useSaveHousehold, useSaveSchedule } from "@/hooks/useHousehold";
import { useShareMore } from "@/hooks/useShareMore";
import { useTheme } from "@/hooks/useTheme";
import { isEmptyCustodyPlan } from "@/lib/calendar/custodyPlan";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { HOUSEHOLDS, shownHousehold, usesCustody, type Household } from "@/lib/household";
import {
  asksWith,
  childrenToFill,
  childrenToShare,
  onlyOther,
  splitShared,
  householdDrafts,
  type HouseholdProposal,
} from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { ChildNames } from "./ChildNames";
import { FamilyScheduleSheet } from "./FamilyScheduleSheet";
import { HOUSEHOLD_TEXT, HouseholdChoices } from "./HouseholdChoices";
import { ShareMoreChoices } from "./ShareMore";
import { AppText, Button, Sheet, showToast } from "./ui";

/**
 * How the children live, in the settings. The custody days come right after, as
 * for a new account: to fill in, or to ask the other parent to change. Nothing
 * is saved until that is done, so closing it takes the choice back.
 */
export function HouseholdSheet({
  userId,
  hasChildren,
  visible,
  start = null,
  onClose,
}: {
  userId: string;
  hasChildren: boolean;
  visible: boolean;
  /** What has been chosen already, where it was asked. */
  start?: HouseholdProposal | null;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const { household: answered } = useHousehold();
  const { data: profile } = useUserProfile(userId);
  const { children: family } = useFamilySchedule(userId);
  const save = useSaveHousehold();
  const ask = useSaveSchedule(userId);
  /** What the other parent is about to be asked. */
  const [asking, setAsking] = useState<HouseholdProposal | null>(null);

  /** The children that are added to those it is about. */
  const [chosen, setChosen] = useState<string[]>([]);

  /** The days are being filled in, after choosing to live apart. */
  const [filling, setFilling] = useState(false);

  const { reset: resetSave } = save;
  const { reset: resetAsk } = ask;
  useEffect(() => {
    if (!visible) return;
    resetSave();
    resetAsk();
    setAsking(start);
    setChosen([]);
  }, [visible, start, resetSave, resetAsk]);

  const all = asking ? householdDrafts(asking, family ?? [], userId, asking !== answered) : [];
  const { first, later } = splitShared(all);
  const items = [...first, ...later.filter(({ child }) => chosen.includes(child.id))];
  /** The custody days they have proposed, which this says no to. */
  const declines = items.flatMap(({ child }) => child.theirRequests);
  const asked = [
    ...new Map(
      items
        .flatMap(({ child }) => child.others)
        .map((other) => [other.userId, other.name || t("child.guardian")]),
    ),
  ];
  // Whoever lives together may want the other one to see all the children, also
  // when that has been said already and there is nothing more to ask.
  const partner = onlyOther(family ?? [], userId);
  const partnerName =
    (family ?? []).flatMap((child) => child.others).find((other) => other.userId === partner)
      ?.name || t("child.guardian");
  const others = asked.length > 0 ? asked.map(([, name]) => name).join(", ") : partnerName;
  const partnerId = asking === "together" ? partner : null;
  const { data: invites } = usePendingInvites((family ?? []).map((child) => child.id));
  // Not waiting for the invites: a choice that is missing would look like there is none.
  const sharable = partner ? childrenToShare(family ?? [], partner, invites ?? []) : [];
  const canShare = partnerId ? sharable : [];
  /** Only about the other children, as the rest has been said. */
  const onlyAdds = items.length === 0 && canShare.length > 0;
  const more = useShareMore(
    userId,
    chosen.filter((id) => canShare.some((child) => child.id === id)),
  );
  const toAdd = [...later.map(({ child }) => child), ...canShare];
  // With days left for any of the others, the schedule has to stay in the app.
  const keepsDays =
    items.length < all.length ||
    canShare.some((child) => !chosen.includes(child.id) && !isEmptyCustodyPlan(child.saved));
  const saves = !asking || !keepsDays ? asking : usesCustody(answered) ? null : "apart";

  const takeBack = () => {
    onClose();
    if (asking && asking !== answered) showToast(t("household.takenBack"));
  };

  const saveOnly = (next: Household, then?: () => void) =>
    save.mutate(next, {
      onSuccess: () => {
        onClose();
        then?.();
      },
      onError: () => Alert.alert(t("household.saveFailed")),
    });

  const choose = (next: Household) => {
    if (!hasChildren) {
      if (next === answered) return onClose();
      return saveOnly(next, next === "none" ? undefined : () => router.push("/start"));
    }
    if (!family) return;
    const theirs = family.filter((child) => child.isTheirs);
    if (asksWith(next)) {
      if (householdDrafts(next, family, userId, next !== answered).length > 0) return setAsking(next);
      const adds = next === "together" && sharable.length > 0;
      if (next === answered) return adds ? setAsking(next) : onClose();
      const asks = family.filter((child) => child.asksHousehold);
      if (asks.length === 0) {
        // It has been asked already, and the days of the others are still in use.
        return adds && sharable.some((child) => !isEmptyCustodyPlan(child.saved))
          ? setAsking(next)
          : saveOnly(next);
      }
      onClose();
      return showToast(
        t("copy.answerFirst", { name: asks.map((child) => child.name).join(", ") }),
      );
    }
    if (next === answered) return onClose();
    // iOS shows one sheet at a time, so this one slides away first.
    if (theirs.length > 0) {
      // What they have proposed is on Profile, and is answered there.
      return saveOnly(next, () => {
        setTimeout(() => router.navigate({ pathname: "/profile", params: { schedule: "1" } }), 450);
      });
    }
    onClose();
    if (family.length > 0) setTimeout(() => setFilling(true), 450);
  };

  const add = async () => {
    if (!partnerId) return;
    const isInvited = await more.share(partnerId, canShare.map(({ id }) => id));
    if (!isInvited) return;
    onClose();
    showToast(t("home.sent"));
  };

  const send = () =>
    ask.mutate(
      {
        items,
        declines,
        color: profile?.color || colors.primary,
        household: saves ?? undefined,
      },
      {
        onSuccess: async (waiting) => {
          // The proposal is sent already and stands, whatever comes of the invite.
          if (partnerId && canShare.length > 0) {
            await more.share(partnerId, canShare.map(({ id }) => id));
          }
          onClose();
          showToast(
            waiting.length > 0
              ? t("household.asked", { name: others })
              : t("family.scheduleSaved"),
          );
        },
      },
    );

  return (
    <>
      <Sheet
        visible={visible}
        onClose={takeBack}
        title={
          asking
            ? onlyAdds
              ? t(HOUSEHOLD_TEXT[asking].label)
              : t("household.changeTo", { household: t(HOUSEHOLD_TEXT[asking].label) })
            : t("household.title")
        }
        subtitle={
          onlyAdds
            ? undefined
            : asking
              ? t(asking === "alone" ? "household.daysAlone" : "household.daysTogether", { name: others })
              : t("household.changeHint")
        }
        scrollKey={asking ?? "choose"}
        footer={
          asking ? (
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button
                label={t("common.cancel")}
                variant="secondary"
                style={{ flex: 1 }}
                disabled={ask.isPending || more.isPending}
                onPress={takeBack}
              />
              <Button
                label={t(onlyAdds ? "connect.invite" : "calendar.sendProposal")}
                style={{ flex: 1 }}
                loading={ask.isPending || more.isPending}
                disabled={offline || ask.isPending || more.isPending || (onlyAdds ? chosen.length === 0 : items.length === 0)}
                onPress={onlyAdds ? () => void add() : send}
              />
            </View>
          ) : undefined
        }
      >
        {asking ? (
          <>
            <ChildNames userId={userId} items={first.map(({ child }) => child)} />
            {declines.length > 0 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
                {t("household.declinesTheirs", { name: others })}
              </AppText>
            ) : null}
            {toAdd.length > 0 ? (
              <View style={{ marginTop: first.length > 0 ? spacing.lg : 0 }}>
                <ShareMoreChoices
                  name={others}
                  items={toAdd}
                  chosen={chosen}
                  onChange={setChosen}
                  hint={
                    later.length > 0
                      ? [
                          t("household.addMoreHint"),
                          ...(canShare.length > 0
                            ? [t("household.addMoreInvite", { name: others })]
                            : []),
                        ].join(" ")
                      : keepsDays && !onlyAdds
                        ? t("household.shareMoreKeep", { name: others })
                        : undefined
                  }
                  title={later.length > 0 ? t("household.addMore") : undefined}
                />
              </View>
            ) : null}
            {offline || ask.isError ? (
              <AppText
                variant="footnote"
                tone={offline ? "secondary" : "danger"}
                style={{ marginTop: spacing.md }}
              >
                {t(
                  offline
                    ? "start.offline"
                    : ask.error instanceof ScheduleChanged
                      ? "talk.changed"
                      : "start.saveFailed",
                )}
              </AppText>
            ) : null}
            {asking === "alone" && items.length > 0 ? (
              <View style={{ marginTop: spacing.md }}>
                <CustodyMonth
                  userId={userId}
                  guardians={[
                    { id: userId, name: t("custody.youLabel"), color: profile?.color || colors.primary },
                  ]}
                  schedules={draftRows(items[0].drafts)}
                />
              </View>
            ) : null}
          </>
        ) : (
          <HouseholdChoices
            options={HOUSEHOLDS.filter((option) => option !== "none" || !hasChildren)}
            value={shownHousehold(answered, hasChildren)}
            saving={save.isPending ? save.variables : undefined}
            onChoose={choose}
          />
        )}
      </Sheet>
      {filling && family ? (
        <FamilyScheduleSheet
          userId={userId}
          family={childrenToFill(family, userId)}
          household="apart"
          onClose={(isSaved) => {
            setFilling(false);
            if (!isSaved) showToast(t("household.takenBack"));
          }}
        />
      ) : null}
    </>
  );
}
