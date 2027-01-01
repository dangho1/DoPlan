import { getHandoverSummary } from "@/components/calendar/HandoverEditor";
import { HandoverItems } from "@/components/handover/HandoverItems";
import { HandoverSheet } from "@/components/handover/HandoverSheet";
import { AppText, Button, Card, showToast } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { useFormerPeople } from "@/hooks/queries/useFormerPeople";
import { useHandoverNotes, useSeeHandover } from "@/hooks/queries/useHandoverNotes";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { ownerName } from "@/hooks/useUpcomingHandovers";
import { formatLocalDateKey, formatMinutes, lowerFirst } from "@/lib/calendar/utils";
import {
  listHandingOver,
  listReceived,
  type HandingOver,
  type HandoverNote,
} from "@/lib/handoverNotes";
import { getLocale, useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { View } from "react-native";

const clock = (time: string) =>
  new Date(time).toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" });

/**
 * On the day the children change hands: whoever leaves them ticks what is good
 * to know, and whoever takes over reads it here. Nothing on other days.
 */
export function HandoverToday({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { hasCustody } = useHousehold();
  const { data: children = [] } = useChildren(userId);
  const kidOf = useKidChildIds();
  const now = new Date();
  const { data: family } = useFamilyCalendar(userId, undefined, now);
  const { data: notes } = useHandoverNotes(userId, true);
  const formerPeople = useFormerPeople();
  const see = useSeeHandover();
  const [open, setOpen] = useState<{ key: number; handover: HandingOver; visible: boolean } | null>(
    null,
  );

  // Nothing can be sent until the database has it.
  if (!userId || !notes) return null;

  const today = formatLocalDateKey(now);
  const yesterday = formatLocalDateKey(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1),
  );
  const guardians = family?.guardians ?? [];
  const nameOf = (id: string) => ownerName(id, userId, guardians, formerPeople, t);
  const namesOf = (ids: readonly string[]) =>
    children
      .filter(({ id }) => ids.includes(id))
      .map(({ name }) => name.trim())
      .join(", ");

  const received = listReceived(notes, userId, today, yesterday);
  const unseen = received.filter(({ seen_at }) => !seen_at);
  const leaving =
    hasCustody && family
      ? listHandingOver({
          childIds: children.map(({ id }) => id).filter((id) => !kidOf.includes(id)),
          userId,
          date: now,
          custody: { schedules: family.custodySchedules, overrides: family.overrides },
          isInApp: (owner) => guardians.some(({ id }) => id === owner),
        })
      : [];

  const sentFor = ({ childIds }: HandingOver) =>
    notes.filter(
      (note) => note.day === today && note.from_user === userId && childIds.includes(note.child_id),
    );
  const statusOf = (handover: HandingOver): string => {
    const sent = sentFor(handover);
    if (sent.length < handover.childIds.length) return t("handover.tap");
    const [last] = sent.map(({ seen_at }) => seen_at ?? "").sort().reverse();
    return sent.every(({ seen_at }) => seen_at)
      ? t("handover.seenBy", { who: handover.to.map(nameOf).join(", "), time: clock(last) })
      : t("handover.sent");
  };
  const whenOf = ({ minute, rule }: HandingOver) =>
    minute !== null ? formatMinutes(minute) : rule ? lowerFirst(getHandoverSummary(rule)) : null;

  const renderReceived = (note: HandoverNote) => (
    <View key={note.id} style={{ gap: spacing.sm }}>
      <View>
        <AppText variant="callout" weight="600">
          {t("handover.comes", { name: namesOf([note.child_id]) })}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {t("handover.from", { who: nameOf(note.from_user), time: clock(note.sent_at) })}
        </AppText>
      </View>
      <HandoverItems items={note.items} note={note.note} />
    </View>
  );

  return (
    <>
      {received.length > 0 ? (
        <Card style={{ marginBottom: spacing.md, gap: spacing.md }}>
          {received.map(renderReceived)}
          {unseen.length > 0 ? (
            <Button
              label={t("handover.see")}
              icon="checkmark"
              loading={see.isPending}
              onPress={() =>
                see.mutate(
                  unseen.map(({ id }) => id),
                  { onError: () => showToast(t("handover.failed")) },
                )
              }
            />
          ) : (
            <AppText variant="caption" tone="secondary">
              {t("handover.youSaw")}
            </AppText>
          )}
        </Card>
      ) : null}

      {leaving.map((handover) => {
        const title = t("handover.goes", {
          names: namesOf(handover.childIds),
          who: handover.to.map(nameOf).join(", "),
        });
        const when = whenOf(handover);
        const status = statusOf(handover);
        return (
          <Card
            key={handover.childIds.join()}
            accessibilityLabel={[title, when, status].filter(Boolean).join(". ")}
            onPress={() =>
              setOpen((last) => ({ key: (last?.key ?? 0) + 1, handover, visible: true }))
            }
            style={{ marginBottom: spacing.md }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <Ionicons name="swap-horizontal" size={20} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <AppText variant="callout" weight="600">
                  {[title, when].filter(Boolean).join(" · ")}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {status}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.inkTertiary} />
            </View>
          </Card>
        );
      })}

      {open ? (
        <HandoverSheet
          key={open.key}
          going={children.filter(({ id }) => open.handover.childIds.includes(id))}
          day={today}
          to={open.handover.to}
          who={open.handover.to.map(nameOf).join(", ")}
          notes={notes}
          userId={userId}
          visible={open.visible}
          onClose={() => setOpen({ ...open, visible: false })}
        />
      ) : null}
    </>
  );
}
