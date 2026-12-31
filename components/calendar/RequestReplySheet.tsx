import { alertFailed } from "@/lib/alertNotSaved";
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { AppText, Button, Chip, Field, Segmented, Sheet, TimeField, showToast } from "@/components/ui";
import type { ChildGuardian } from "@/hooks/queries/useChildInvites";
import { shortDay } from "@/components/calendar/requestText";
import {
  getHandoverText,
  HandoverEditor,
  readRequestHandover,
} from "@/components/calendar/HandoverEditor";
import { useChildrenCustody } from "@/hooks/queries/useChildrenCustody";
import { useOverrideRequestActions } from "@/hooks/queries/useCustodyOverrideRequests";
import { useTheme } from "@/hooks/useTheme";
import { AlreadyDecidedError } from "@/lib/calendar/custodyRequestsApi";
import { splitOverDays, type OverrideRequestGroup } from "@/lib/calendar/custodyRequests";
import { getCurrentHolders, getGivers, NO_ONE_ID, OTHER_PREFIX } from "@/lib/calendar/custodyDay";
import { getRangeDates } from "@/lib/calendar/overrideRange";
import { addHandoverToNote, DEFAULT_HANDOVER, sameHandover } from "@/lib/calendar/handover";
import { useLanguage } from "@/lib/i18n";

export type RequestReply = {
  /** `time`: suggest another time back. `person`: ask somebody else instead. */
  mode: "time" | "person";
  /** The request that is replaced. */
  request: OverrideRequestGroup;
  /** The times to start from; the sender's own when a new time was suggested. */
  from: OverrideRequestGroup;
};

interface RequestReplySheetProps {
  reply: RequestReply;
  visible: boolean;
  onClose: () => void;
  userId: string;
  childName: string;
  /** The day and what was asked, as the card shows it. */
  summary: string;
  /** Who takes over in the request, as they are shown. */
  assignee: string;
  nameOf: (userId: string) => string;
  /** Adults who can be asked, for `person`. */
  people: ChildGuardian[];
  /** Everyone who can approve what is sent. */
  approvers: string;
}

/** Answers a day-change request with a new one. Mount with a key per reply. */
export function RequestReplySheet({
  reply: { mode, request, from },
  visible,
  onClose,
  userId,
  childName,
  summary,
  assignee,
  nameOf,
  people,
  approvers,
}: RequestReplySheetProps) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { replace } = useOverrideRequestActions();

  const asked = request.requests[0];
  const severalDays = request.range.from !== request.range.to;
  const askedStart = from.times?.start ?? null;
  const askedEnd = from.times?.end ?? null;
  const askedAllDay = !from.times;
  const [allDay, setAllDay] = useState(askedAllDay);
  const [start, setStart] = useState(askedStart ?? "08:00");
  const [end, setEnd] = useState(askedEnd ?? "17:00");
  const askedNote = from.requests[0].note ?? "";
  const [askedHandover] = useState(() => readRequestHandover(askedNote));
  const [handover, setHandover] = useState(askedHandover?.rule ?? DEFAULT_HANDOVER);
  const [note, setNote] = useState(askedHandover?.rest ?? askedNote);
  const [personId, setPersonId] = useState<string | null>(null);
  const [name, setName] = useState("");

  const send = () => {
    if (!allDay && !severalDays && start === end) {
      Alert.alert(t("custody.sameTimeTitle"), t("custody.sameTimeBody"));
      return;
    }
    if (
      mode === "time" &&
      (allDay ? askedAllDay : !askedAllDay && start === askedStart && end === askedEnd) &&
      // With times of its own it hands over when it starts.
      (allDay
        ? sameHandover(handover, askedHandover?.rule ?? null)
        : handover.kind === (askedHandover?.rule.kind ?? "none"))
    ) {
      Alert.alert(t("inbox.suggestTime"), t("inbox.sameTimeAsAsked"));
      return;
    }
    if (mode === "person" && !personId && !name.trim()) {
      Alert.alert(t("custody.addName"), t("custody.addNameBody"));
      return;
    }

    const wholeNote = addHandoverToNote(
      note,
      t("custody.handoverInNote"),
      handover.kind === "none" ? null : getHandoverText(handover, allDay, start),
    );
    replace.mutate(
      {
        old: request.requests,
        userId,
        next: request.childIds.flatMap((childId) =>
          splitOverDays(request.range, allDay ? null : { start, end }).map((day) => ({
            ...day,
            child_id: childId,
            is_removal: false,
            assigned_user_id: mode === "time" ? asked.assigned_user_id : personId,
            assigned_label:
              mode === "time" ? asked.assigned_label : personId ? null : name.trim(),
            note: wholeNote || null,
          })),
        ),
      },
      {
        onSuccess: ({ waiting }) => {
          onClose();
          showToast(
            t(
              !waiting
                ? "changes.appliedAtOnce"
                : mode === "time"
                  ? "inbox.suggestionSent"
                  : "custody.requestSent",
            ),
          );
        },
        onError: (error) => {
          if (error instanceof AlreadyDecidedError) {
            onClose();
            Alert.alert(t("inbox.alreadyAnswered"));
          } else if ((error as { code?: string }).code === "23505") {
            Alert.alert(t("custody.alreadyWaiting"), t("custody.alreadyWaitingBody"));
          } else {
            alertFailed(t("common.error"), t("custody.requestFailed"));
          }
        },
      },
    );
  };

  const { data: custody } = useChildrenCustody(request.childIds, request.range, visible);
  const givers = custody
    ? getGivers(
        request.childIds.map((id) =>
          getCurrentHolders(id, getRangeDates(request.range), custody.schedules, custody.overrides),
        ),
        mode === "time" ? asked.assigned_user_id : personId,
      )
        .map((id) =>
          id === NO_ONE_ID
            ? t("custody.nobodyScheduled")
            : id.startsWith(OTHER_PREFIX)
              ? id.slice(OTHER_PREFIX.length)
              : nameOf(id),
        )
        .join(", ")
    : "–";
  const takesOver =
    mode === "time"
      ? assignee
      : (people.find((person) => person.userId === personId)?.name ?? name.trim());

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t(mode === "time" ? "inbox.suggestTime" : "inbox.askSomeoneElse")}
      subtitle={summary}
      footer={
        <Button
          label={t(mode === "time" ? "inbox.sendSuggestion" : "custody.sendRequest")}
          loading={replace.isPending}
          onPress={send}
        />
      }
    >
      <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
        {t(mode === "time" ? "inbox.counterHint" : "inbox.askHint", { names: approvers })}
      </AppText>

      {mode === "person" ? (
        <View style={{ marginBottom: spacing.sm }}>
          <AppText variant="label" tone="secondary">
            {t("inbox.whoToAsk")}
          </AppText>
          <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
            {people.length > 0
              ? t("inbox.whoToAskHint")
              : t("inbox.nobodyElse", { child: childName })}
          </AppText>
          {people.length > 0 ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: spacing.sm,
                marginBottom: spacing.md,
              }}
            >
              {people.map((person) => (
                <Chip
                  key={person.userId}
                  label={person.name || t("child.guardian")}
                  color={person.color ?? undefined}
                  selected={personId === person.userId}
                  onPress={() => {
                    setPersonId(person.userId);
                    setName("");
                  }}
                />
              ))}
            </View>
          ) : null}
          <Field
            label={people.length > 0 ? t("inbox.orWriteName") : undefined}
            value={name}
            onChangeText={(value) => {
              setName(value);
              if (value.trim()) setPersonId(null);
            }}
            placeholder={t("custody.orSomeoneElsePlaceholder")}
            autoCapitalize="words"
            maxLength={60}
            containerStyle={{ marginBottom: 0 }}
          />
        </View>
      ) : null}

      <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
        {t(severalDays ? "custody.whichTimes" : "custody.howLong")}
      </AppText>
      <Segmented
        options={[
          { value: "whole", label: t(severalDays ? "custody.wholeDays" : "custody.wholeDay") },
          { value: "part", label: t(severalDays ? "custody.withTimes" : "custody.partOfDay") },
        ]}
        value={allDay ? "whole" : "part"}
        onChange={(value) => setAllDay(value === "whole")}
      />
      {allDay ? null : (
        <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.md }}>
          <TimeField
            label={
              severalDays
                ? t("custody.fromTimeOn", { date: shortDay(request.range.from) })
                : t("custody.fromTime")
            }
            value={start}
            onChange={setStart}
            style={{ flex: 1, marginBottom: 0 }}
          />
          <TimeField
            label={
              severalDays
                ? t("custody.toTimeOn", { date: shortDay(request.range.to) })
                : t("custody.toTime")
            }
            value={end}
            onChange={setEnd}
            style={{ flex: 1, marginBottom: 0 }}
          />
        </View>
      )}

      <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
        <HandoverEditor
          rule={allDay ? handover : { ...handover, time: start }}
          timeGiven={!allDay}
          // Keep the time chosen for whole days for when they come back.
          onChange={(rule) => setHandover(allDay ? rule : { ...rule, time: handover.time })}
          from={{ name: givers, color: colors.inkSecondary }}
          to={{ name: takesOver || t("custody.takesOverUnset"), color: colors.primary }}
          withNote={false}
        />
        {handover.kind !== "none" && allDay ? (
          <AppText variant="footnote" tone="secondary">
            {t("custody.handoverBack")}
          </AppText>
        ) : null}
      </View>

      <View style={{ marginTop: spacing.lg }}>
        <Field
          label={t("inbox.message")}
          value={note}
          onChangeText={setNote}
          placeholder={t("inbox.messagePlaceholder")}
          multiline
          style={{ minHeight: 72, textAlignVertical: "top" }}
          containerStyle={{ marginBottom: 0 }}
        />
      </View>
    </Sheet>
  );
}
