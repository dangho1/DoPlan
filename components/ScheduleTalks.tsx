import { useAnswerSchedule, useScheduleTalks, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { readHouseholdProposal } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ChildNames } from "./ChildNames";
import { ScheduleAnswerSheet } from "./ScheduleAnswerSheet";
import { AppText, Button, Card } from "./ui";

/**
 * On Home and in the calendar until two parents have agreed on their first
 * schedule: what the other one suggests, to say yes to or to answer with
 * something else.
 */
export function ScheduleTalks({
  userId,
  childId,
  onlyShows = false,
}: {
  userId: string | undefined;
  /** Where only one child is shown. */
  childId?: string;
  /** Home sends the yes when both filled in the same. It must only be sent once. */
  onlyShows?: boolean;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { mayHaveCustody } = useHousehold();
  const talks = useScheduleTalks(userId).filter(
    (talk) =>
      // For the others it is asked first how they live.
      talk.children.every(({ id }) => mayHaveCustody(id)) &&
      talk.isFirst &&
      // Said in words on a card of its own.
      (talk.isAgreed || !readHouseholdProposal(talk.proposal, talk.other.userId)),
  );
  const [open, setOpen] = useState<ScheduleTalk | null>(null);
  const talk = talks.find(
    (item) => !item.isAgreed && (!childId || item.children.some((child) => child.id === childId)),
  );
  const name = talk?.other.name || t("child.guardian");

  return (
    <>
      {(onlyShows ? [] : talks.filter((item) => item.isAgreed)).map((item) => (
        <AutomaticApproval
          key={item.requestIds.slice().sort().join(",")}
          talk={item}
        />
      ))}
      {talk ? (
        <Card style={{ marginBottom: onlyShows ? spacing.sm : spacing.xl }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <Ionicons name="calendar-outline" size={24} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                {t("talk.title", { name })}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {t("talk.body")}
              </AppText>
            </View>
          </View>
          <ChildNames userId={userId} items={talk.children} style={{ marginTop: spacing.md }} />
          <Button
            label={t("talk.look")}
            size="sm"
            style={{ marginTop: spacing.md }}
            onPress={() => setOpen(talk)}
          />
        </Card>
      ) : null}
      {open ? (
        <ScheduleAnswerSheet
          userId={userId}
          talk={open}
          visible
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

/** Each set of requests has its own mutation and can be retried independently. */
function AutomaticApproval({ talk }: { talk: ScheduleTalk }) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const { mutate, isError } = useAnswerSchedule(talk.me.userId);
  const started = useRef(false);
  useEffect(() => {
    if (offline || started.current) return;
    started.current = true;
    mutate({ talk, answer: "yes" });
  }, [mutate, offline, talk]);

  if (!isError) return null;
  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <AppText variant="callout" tone="danger">
        {t("talk.approvalFailed", { children: talk.children.map((child) => child.name).join(", ") })}
      </AppText>
      <Button
        label={t("common.retry")}
        size="sm"
        style={{ marginTop: spacing.md }}
        disabled={offline}
        onPress={() => mutate({ talk, answer: "yes" })}
      />
    </Card>
  );
}
