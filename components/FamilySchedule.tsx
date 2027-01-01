import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import type { ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { FamilyScheduleSheet } from "./FamilyScheduleSheet";
import { HOUSEHOLD_ASKS } from "./HouseholdAsk";
import { readHouseholdProposal } from "@/lib/householdProposal";
import { ScheduleAnswerSheet } from "./ScheduleAnswerSheet";
import { AppText, Button, Card } from "./ui";

/**
 * The way to the custody schedule of all the children, on Profile. Large while a
 * child has none, and a row with how things stand after that.
 */
export function FamilySchedule({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { household, mayHaveCustody } = useHousehold();
  const { children: family, talks } = useFamilySchedule(userId);
  const children = family?.filter(
    // Whoever lives with us both needs no days.
    (child) => mayHaveCustody(child.id) && !(household === "together" && child.isMissing),
  );
  const [open, setOpen] = useState(false);
  const [answering, setAnswering] = useState<ScheduleTalk | null>(null);
  const talk = talks.find((item) => !item.isAgreed);
  const asks = talk && readHouseholdProposal(talk.proposal, talk.other.userId);

  // Somebody has just said in the settings that they live apart.
  const { schedule } = useLocalSearchParams<{ schedule?: string }>();
  const isAsked = !!schedule && !!children && children.length > 0;
  useEffect(() => {
    if (!isAsked) return;
    router.setParams({ schedule: undefined });
    // What the other parent has proposed is answered first.
    if (talk) setAnswering(talk);
    else setOpen(true);
  }, [isAsked, talk]);

  if (!userId || !children || children.length === 0) return null;

  const names = (list: { name: string }[]) => list.map((child) => child.name).join(", ");
  const missing = children.filter((child) => child.isMissing);
  const waiting = children.filter((child) => child.pending);
  // Not waiting for an answer from somebody who has said no to seeing it.
  const notUsing = new Map(
    children.flatMap((child) => child.withoutSchedule).map((person) => [person.userId, person]),
  );

  return (
    <>
      {missing.length > 0 && !talk ? (
        <Card style={{ marginBottom: spacing.md, borderColor: colors.primary }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <Ionicons name="swap-horizontal" size={24} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                {t("family.setUp")}
              </AppText>
              <AppText variant="footnote" tone="secondary">
                {t("family.setUpBody", { children: names(missing) })}
              </AppText>
            </View>
          </View>
          <Button
            label={t("family.choose")}
            style={{ marginTop: spacing.md }}
            onPress={() => setOpen(true)}
          />
        </Card>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => (talk ? setAnswering(talk) : setOpen(true))}
          style={({ pressed }) => ({ marginBottom: spacing.md, opacity: pressed ? 0.9 : 1 })}
        >
          <Card>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <Ionicons name="swap-horizontal" size={24} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="600">
                  {t("child.custody")}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {talk
                    ? t(asks ? HOUSEHOLD_ASKS[asks].title : "talk.title", { name: talk.other.name || t("child.guardian") })
                    : notUsing.size > 0
                      ? t("family.notUsed", {
                          name: names([...notUsing.values()].map(({ name }) => ({ name: name || t("child.guardian") }))),
                        })
                      : waiting.length > 0
                        ? t("family.waiting", { children: names(waiting) })
                        : t(children.length > 1 ? "family.allOrOne" : "family.seeOrChange")}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
            </View>
          </Card>
        </Pressable>
      )}

      {open ? (
        <FamilyScheduleSheet
          userId={userId}
          family={children}
          onAnswer={
            talks.length > 0
              ? (childId) => {
                  const next =
                    talks.find((item) => item.children.some(({ id }) => id === childId)) ?? talks[0];
                  setOpen(false);
                  // iOS shows one sheet at a time, so let this one slide away first.
                  setTimeout(() => setAnswering(next), 450);
                }
              : undefined
          }
          onClose={() => setOpen(false)}
        />
      ) : null}
      {answering ? (
        <ScheduleAnswerSheet
          userId={userId}
          talk={answering}
          visible
          onClose={() => setAnswering(null)}
        />
      ) : null}
    </>
  );
}
