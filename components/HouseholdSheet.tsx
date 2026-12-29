import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import { useFamilySchedule, useSaveFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useHousehold, useSaveHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { HOUSEHOLDS, shownHousehold, type Household } from "@/lib/household";
import { householdDrafts, type HouseholdProposal } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { ChildNames } from "./ChildNames";
import { HouseholdChoices } from "./HouseholdChoices";
import { AppText, Button, Sheet, showToast } from "./ui";

/**
 * How the children live, in the settings. The custody days come right after, as
 * for a new account: to fill in, or to ask the other parent to change.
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
  const ask = useSaveFamilySchedule(userId);
  /** What the other parent is about to be asked. */
  const [asking, setAsking] = useState<HouseholdProposal | null>(null);

  const { reset: resetSave } = save;
  const { reset: resetAsk } = ask;
  useEffect(() => {
    if (!visible) return;
    resetSave();
    resetAsk();
    setAsking(null);
  }, [visible, resetSave, resetAsk]);

  const items = asking ? householdDrafts(asking, family ?? [], userId) : [];
  const others = [
    ...new Map(
      items
        .flatMap(({ child }) => child.others)
        .map((other) => [other.userId, other.name || t("child.guardian")]),
    ).values(),
  ].join(", ");

  /** After the choice is saved, or when the same one is tapped again. */
  const goOn = (next: Household) => {
    if (next === "together" || next === "alone") {
      if (householdDrafts(next, family ?? [], userId).length > 0) return setAsking(next);
      const theirs = (family ?? []).filter((child) => child.isTheirs);
      onClose();
      if (theirs.length > 0) {
        showToast(t("copy.answerFirst", { name: theirs.map((child) => child.name).join(", ") }));
      }
      return;
    }
    onClose();
    if (next !== "apart" || next === answered || !hasChildren) return;
    // The days are on Profile, and iOS shows one sheet at a time, so this one
    // slides away first.
    setTimeout(() => router.navigate({ pathname: "/profile", params: { schedule: "1" } }), 450);
  };

  const send = () =>
    ask.mutate(
      { items, color: profile?.color || colors.primary },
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
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t(asking ? "household.daysTitle" : "household.title")}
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
              label={t("household.daysKeep")}
              variant="secondary"
              style={{ flex: 1 }}
              disabled={ask.isPending}
              onPress={onClose}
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
          onChoose={(next) => {
            if (next === answered) return goOn(next);
            save.mutate(next, {
              onSuccess: () => {
                if (next === "none" || hasChildren) return goOn(next);
                onClose();
                router.push("/start");
              },
              onError: () => Alert.alert(t("household.saveFailed")),
            });
          }}
        />
      )}
    </Sheet>
  );
}
