import { useActivities } from "@/hooks/queries/useActivities";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useContacts } from "@/hooks/queries/useContacts";
import { useCopyToChild, useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useTheme } from "@/hooks/useTheme";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { newPhoneContacts } from "@/lib/contactImport";
import { describeRolling } from "@/components/calendar/rollingText";
import { getDraftsRolling } from "@/lib/calendar/custodyPlan";
import { activitiesToCopy, sameDrafts, sameGuardians, scheduleDrafts } from "@/lib/copyChild";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import type { RecurringActivity } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText, Button, Card, Chip, Sheet, SkeletonRow, showToast } from "./ui";

const DAYS = [
  "day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat", "day.sun",
] as const;

const SCHEDULE = "schedule";

function CopyRow({
  title,
  caption,
  checked,
  disabled = false,
  onPress,
}: {
  title: string;
  caption?: string;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={[title, caption].filter(Boolean).join(". ")}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 48,
        paddingVertical: spacing.sm,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons
        name={disabled ? "remove-circle-outline" : checked ? "checkmark-circle" : "ellipse-outline"}
        size={24}
        color={checked ? colors.primary : colors.inkTertiary}
      />
      <View style={{ flex: 1 }}>
        <AppText variant="callout" tone={disabled ? "secondary" : "default"}>
          {title}
        </AppText>
        {caption ? (
          <AppText variant="caption" tone="secondary">
            {caption}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Choose what a child should have the same as another one. Nothing is ticked from the start. */
export function CopyFromChildSheet({
  visible,
  onClose,
  userId,
  target,
}: {
  visible: boolean;
  onClose: () => void;
  userId: string | undefined;
  /** The child that gets the copies. */
  target: { id: string; name: string };
}) {
  const { spacing } = useTheme();
  const { t } = useLanguage();
  const offline = useIsOffline();
  const { data: children = [] } = useChildren(userId);
  const others = children.filter((child) => child.id !== target.id);
  const { data: guardians } = useChildGuardians(
    visible ? [...new Set([...children.map((child) => child.id), target.id])] : [],
  );
  const idsOf = (childId: string) => (guardians?.[childId] ?? []).filter(({ isKid }) => !isKid).map((guardian) => guardian.userId);

  const [chosenId, setChosenId] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  // A child with the same guardians is the likeliest one to be like.
  const source =
    others.find((child) => child.id === chosenId) ??
    others.find((child) => sameGuardians(idsOf(child.id), idsOf(target.id))) ??
    others[0];

  const enabledId = visible ? source?.id : undefined;
  const targetId = visible ? target.id : undefined;
  const sourceActivities = useActivities(enabledId);
  const targetActivities = useActivities(targetId);
  const sourceContacts = useContacts(enabledId);
  const targetContacts = useContacts(targetId);
  const schedules = useCustodySchedules(source ? [source.id, target.id] : [], visible);
  const proposals = useCustodyScheduleProposals(visible ? [target.id] : [], userId);
  const copy = useCopyToChild(userId);

  const queries = [
    sourceActivities, targetActivities, sourceContacts, targetContacts, schedules, proposals,
  ];
  const ready = !!guardians && queries.every((query) => query.data !== undefined);
  const failed = !ready && queries.some((query) => query.isError);

  const close = () => {
    setTicked([]);
    setChosenId(null);
    copy.reset();
    onClose();
  };

  const toggle = (keys: string[]) =>
    setTicked((current) =>
      keys.every((key) => current.includes(key))
        ? current.filter((key) => !keys.includes(key))
        : [...new Set([...current, ...keys])],
    );

  const activities = activitiesToCopy(sourceActivities.data ?? [], targetActivities.data ?? []);
  const contacts = newPhoneContacts(sourceContacts.data ?? [], targetContacts.data ?? []);

  const sourceGuardians = source ? idsOf(source.id) : [];
  const targetGuardians = guardians?.[target.id] ?? [];
  const nameOf = (id: string) =>
    id === userId
      ? t("custody.youLabel")
      : (Object.values(guardians ?? {}).flat().find((guardian) => guardian.userId === id)?.name ||
        t("child.guardian"));
  const names = (ids: string[]) => ids.map(nameOf).join(", ");

  const draftsOf = (childId: string, ids: string[]) =>
    scheduleDrafts((schedules.data ?? []).filter((row) => row.child_id === childId), ids);
  const drafts = source ? draftsOf(source.id, sourceGuardians) : {};
  const current = draftsOf(target.id, targetGuardians.map((guardian) => guardian.userId));
  const isEmpty = (plan: CustodyDrafts) =>
    Object.values(plan).every((draft) => draft.days.length === 0);

  const daysLabel = (days: number[]) =>
    days.length === 7
      ? t("copy.everyDay")
      : [...days].sort((a, b) => a - b).map((day) => t(DAYS[day])).join(", ");

  const planLabel = (plan: CustodyDrafts) => {
    const rolling = getDraftsRolling(plan);
    return rolling ? describeRolling(rolling, nameOf) : weeklyLabel(plan);
  };

  const weeklyLabel = (plan: CustodyDrafts) =>
    Object.entries(plan)
      .filter(([, draft]) => draft.days.length > 0)
      .map(([id, draft]) => {
        const weeks =
          draft.weekPattern === "odd"
            ? t("custody.oddWeeks")
            : draft.weekPattern === "even"
              ? t("custody.evenWeeks")
              : null;
        const when = weeks && draft.days.length === 7 ? weeks : [daysLabel(draft.days), weeks].filter(Boolean).join(", ");
        return `${nameOf(id)}: ${when}`;
      })
      .join("\n");

  /** Why the schedule can't be copied, or null when it can. */
  const scheduleBlocked = (() => {
    if (!source) return null;
    if (isEmpty(drafts)) return t("copy.noSchedule", { name: source.name.trim() });
    const targetIds = targetGuardians.map((guardian) => guardian.userId);
    if (!sameGuardians(sourceGuardians, targetIds)) {
      const missing = sourceGuardians.filter((id) => !targetIds.includes(id));
      // A new child is only yours until the invited one accepts.
      return targetIds.length === 1 && targetIds[0] === userId && missing.length > 0
        ? t("copy.waitForInvite", { names: names(missing), name: target.name.trim() })
        : t("copy.otherGuardians");
    }
    if (sameDrafts(drafts, current)) return t("copy.sameSchedule");
    if ((proposals.data ?? []).some((proposal) => proposal.requested_by !== userId)) {
      return t("copy.answerFirst", { name: target.name.trim() });
    }
    return null;
  })();

  const activityLabel = (activity: RecurringActivity) =>
    [
      activity.recurrence === "monthly" ? t("calendar.monthly") : daysLabel(activity.days_of_week),
      activity.recurrence === "biweekly" ? t("calendar.biweekly") : null,
      `${activity.start_time.slice(0, 5)}–${activity.end_time.slice(0, 5)}`,
    ]
      .filter(Boolean)
      .join(" · ");

  const activityKeys = activities.map((activity) => `activity:${activity.id}`);
  const contactKeys = contacts.map((contact) => `contact:${contact.id}`);
  const possible = [...(scheduleBlocked ? [] : [SCHEDULE]), ...activityKeys, ...contactKeys];
  const chosen = ready ? ticked.filter((key) => possible.includes(key)) : [];

  const otherGuardians = targetGuardians.filter((guardian) => guardian.userId !== userId);
  // Somebody who knows nothing of the first child may get to see this.
  const newEyes = otherGuardians
    .map((guardian) => guardian.userId)
    .filter((id) => !sourceGuardians.includes(id));
  const needsAnswer =
    otherGuardians.length > 0 && chosen.some((key) => key === SCHEDULE || key.startsWith("activity:"));

  const save = () => {
    if (!source || !userId || chosen.length === 0 || copy.isPending) return;
    copy.mutate(
      {
        fromId: source.id,
        toId: target.id,
        schedule: chosen.includes(SCHEDULE),
        activities: activities.filter((activity) => chosen.includes(`activity:${activity.id}`)),
        contacts: contacts.filter((contact) => chosen.includes(`contact:${contact.id}`)),
      },
      {
        onSuccess: () => {
          close();
          showToast(t("copy.done", { name: target.name.trim() }));
        },
      },
    );
  };

  const heading = (title: string, keys: string[]) => (
    <View
      style={{ flexDirection: "row", alignItems: "center", marginTop: spacing.lg, marginBottom: spacing.sm }}
    >
      <AppText variant="label" tone="secondary" style={{ flex: 1 }}>
        {title}
      </AppText>
      {keys.length > 1 ? (
        <Pressable accessibilityRole="button" hitSlop={12} onPress={() => toggle(keys)}>
          <AppText variant="label" tone="primary">
            {keys.every((key) => ticked.includes(key)) ? t("copy.none") : t("copy.all")}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );

  const nothing = (hasSome: boolean) => (
    <AppText variant="footnote" tone="secondary" style={{ paddingVertical: spacing.sm }}>
      {t(hasSome ? "copy.allThere" : "copy.nothing", {
        name: (hasSome ? target.name : (source?.name ?? "")).trim(),
      })}
    </AppText>
  );

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={t("copy.title", { name: target.name.trim() })}
      subtitle={t("copy.subtitle")}
      footer={
        <>
          {copy.isError || offline || needsAnswer ? (
            <AppText
              variant="footnote"
              tone={copy.isError ? "danger" : "secondary"}
              style={{ marginBottom: spacing.sm }}
            >
              {copy.isError
                ? t("copy.failed")
                : offline
                  ? t("copy.offline")
                  : t("copy.needsAnswer", {
                      names: names(otherGuardians.map((guardian) => guardian.userId)),
                    })}
            </AppText>
          ) : null}
          <Button
            label={chosen.length > 0 ? t("copy.saveCount", { count: String(chosen.length) }) : t("copy.save")}
            size="lg"
            loading={copy.isPending}
            disabled={chosen.length === 0 || offline}
            onPress={save}
          />
        </>
      }
    >
      <AppText variant="label" tone="secondary" style={{ marginBottom: spacing.sm }}>
        {t("copy.from")}
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {others.map((child) => (
          <Chip
            key={child.id}
            label={child.name.trim()}
            selected={child.id === source?.id}
            onPress={() => {
              setChosenId(child.id);
              setTicked([]);
              copy.reset();
            }}
          />
        ))}
      </View>

      {failed ? (
        <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.lg }}>
          {t("copy.loadFailed")}
        </AppText>
      ) : !ready || !source ? (
        <View style={{ marginTop: spacing.lg }}>
          <SkeletonRow />
          <SkeletonRow />
        </View>
      ) : (
        <>
          {heading(t("child.custody"), [])}
          <Card>
            <CopyRow
              title={t("copy.sameAs", { name: source.name.trim() })}
              caption={
                scheduleBlocked ??
                [planLabel(drafts), isEmpty(current) ? null : t("copy.replaces")]
                  .filter(Boolean)
                  .join("\n")
              }
              checked={chosen.includes(SCHEDULE)}
              disabled={!!scheduleBlocked}
              onPress={() => toggle([SCHEDULE])}
            />
          </Card>

          {heading(t("child.activities"), activityKeys)}
          <Card>
            {activities.length === 0
              ? nothing((sourceActivities.data ?? []).length > 0)
              : activities.map((activity) => (
                  <CopyRow
                    key={activity.id}
                    title={activity.activity_name.trim()}
                    caption={activityLabel(activity)}
                    checked={chosen.includes(`activity:${activity.id}`)}
                    onPress={() => toggle([`activity:${activity.id}`])}
                  />
                ))}
          </Card>

          {heading(t("child.contacts"), contactKeys)}
          <Card>
            {contacts.length === 0
              ? nothing((sourceContacts.data ?? []).length > 0)
              : contacts.map((contact) => (
                  <CopyRow
                    key={contact.id}
                    title={contact.name.trim()}
                    caption={contact.role ?? undefined}
                    checked={chosen.includes(`contact:${contact.id}`)}
                    onPress={() => toggle([`contact:${contact.id}`])}
                  />
                ))}
          </Card>

          {newEyes.length > 0 ? (
            <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.lg }}>
              {t("copy.newEyes", { names: names(newEyes), name: source.name.trim() })}
            </AppText>
          ) : null}
        </>
      )}
    </Sheet>
  );
}
