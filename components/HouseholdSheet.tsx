import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useHousehold, useSaveHousehold, useSaveSchedule } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { HOUSEHOLDS, shownHousehold, type Household } from "@/lib/household";
import { asksWith, childrenToFill, householdDrafts, type HouseholdProposal } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { ChildNames } from "./ChildNames";
import { FamilyScheduleSheet } from "./FamilyScheduleSheet";
import { HOUSEHOLD_TEXT, HouseholdChoices } from "./HouseholdChoices";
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

  /** The days are being filled in, after choosing to live apart. */
  const [filling, setFilling] = useState(false);

  const { reset: resetSave } = save;
  const { reset: resetAsk } = ask;
  useEffect(() => {
    if (!visible) return;
    resetSave();
    resetAsk();
    setAsking(null);
  }, [visible, resetSave, resetAsk]);

  const items = asking ? householdDrafts(asking, family ?? [], userId, asking !== answered) : [];
  const others = [
    ...new Map(
      items
        .flatMap(({ child }) => child.others)
        .map((other) => [other.userId, other.name || t("child.guardian")]),
    ).values(),
  ].join(", ");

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

  const send = () =>
    ask.mutate(
      { items, color: profile?.color || colors.primary, household: asking ?? undefined },
      {
        onSuccess: (waiting) => {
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
                disabled={ask.isPending}
                onPress={takeBack}
              />
              <Button
                label={t("calendar.sendProposal")}
                style={{ flex: 1 }}
                loading={ask.isPending}
                disabled={offline || ask.isPending || items.length === 0}
                onPress={send}
              />
            </View>
          ) : undefined
        }
      >
        {asking ? (
          <>
            <ChildNames userId={userId} items={items.map(({ child }) => child)} />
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
