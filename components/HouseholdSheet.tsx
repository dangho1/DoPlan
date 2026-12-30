import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import { useInviteChildGuardianById, usePendingInvites } from "@/hooks/queries/useChildInvites";
import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useHousehold, useSaveHousehold, useSaveSchedule } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { HOUSEHOLDS, shownHousehold, type Household } from "@/lib/household";
import { fullReasonOf } from "@/lib/guardianLimit";
import {
  asksWith,
  childrenToFill,
  childrenToShare,
  householdDrafts,
  type HouseholdProposal,
} from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { tellInviterFull } from "@/lib/tellFull";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { ChildNames } from "./ChildNames";
import { FamilyScheduleSheet } from "./FamilyScheduleSheet";
import { HOUSEHOLD_TEXT, HouseholdChoices } from "./HouseholdChoices";
import { AppText, Button, Chip, Sheet, showToast } from "./ui";

/**
 * How the children live, in the settings. The custody days come right after, as
 * for a new account: to fill in, or to ask the other parent to change. Nothing
 * is saved until that is done, so closing it takes the choice back.
 */
export function HouseholdSheet({
  userId,
  hasChildren,
  visible,
  onClose,
}: {
  userId: string;
  hasChildren: boolean;
  visible: boolean;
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

  /** The children only I have, that the other parent is to see from now on too. */
  const [shared, setShared] = useState<string[]>([]);

  /** The days are being filled in, after choosing to live apart. */
  const [filling, setFilling] = useState(false);

  const { reset: resetSave } = save;
  const { reset: resetAsk } = ask;
  useEffect(() => {
    if (!visible) return;
    resetSave();
    resetAsk();
    setAsking(null);
    setShared([]);
  }, [visible, resetSave, resetAsk]);

  const items = asking ? householdDrafts(asking, family ?? [], userId, asking !== answered) : [];
  const asked = [
    ...new Map(
      items
        .flatMap(({ child }) => child.others)
        .map((other) => [other.userId, other.name || t("child.guardian")]),
    ),
  ];
  const others = asked.map(([, name]) => name).join(", ");
  // Whoever lives together may want the other one to see all the children.
  const partnerId = asking === "together" && asked.length === 1 ? asked[0][0] : null;
  const { data: invites } = usePendingInvites((family ?? []).map((child) => child.id));
  const canShare = partnerId && invites ? childrenToShare(family ?? [], partnerId, invites) : [];
  const invite = useInviteChildGuardianById(shared[0], shared.slice(1));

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
      if (next === answered) return onClose();
      if (theirs.length === 0) return saveOnly(next);
      onClose();
      return showToast(
        t("copy.answerFirst", { name: theirs.map((child) => child.name).join(", ") }),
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

  /** An invite like any other, which they accept. The proposal is sent already and stands. */
  const share = async () => {
    if (!partnerId || shared.length === 0) return;
    try {
      const { status } = await invite.mutateAsync(partnerId);
      if (status !== "invited" && status !== "already_guardian") throw new Error(status);
    } catch (failure) {
      const reason = fullReasonOf(failure);
      if (reason) tellInviterFull(reason);
      else Alert.alert(t("childSettings.inviteFailed"));
    }
  };

  const send = () =>
    ask.mutate(
      { items, color: profile?.color || colors.primary, household: asking ?? undefined },
      {
        onSuccess: async (waiting) => {
          await share();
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
            ? t("household.changeTo", { household: t(HOUSEHOLD_TEXT[asking].label) })
            : t("household.title")
        }
        subtitle={
          asking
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
                disabled={ask.isPending || invite.isPending}
                onPress={takeBack}
              />
              <Button
                label={t("calendar.sendProposal")}
                style={{ flex: 1 }}
                loading={ask.isPending || invite.isPending}
                disabled={offline || ask.isPending || invite.isPending || items.length === 0}
                onPress={send}
              />
            </View>
          ) : undefined
        }
      >
        {asking ? (
          <>
            <ChildNames userId={userId} items={items.map(({ child }) => child)} />
            {canShare.length > 0 ? (
              <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
                <AppText variant="callout" weight="600">
                  {t("household.shareMore", { name: others })}
                </AppText>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                  {canShare.map(({ id, name }) => (
                    <Chip
                      key={id}
                      label={name.trim()}
                      selected={shared.includes(id)}
                      onPress={() =>
                        setShared(
                          shared.includes(id)
                            ? shared.filter((other) => other !== id)
                            : [...shared, id],
                        )
                      }
                    />
                  ))}
                </View>
                <AppText variant="footnote" tone="secondary">
                  {t("household.shareMoreHint", { name: others })}
                </AppText>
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
