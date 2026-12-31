import { alertFailed } from "@/lib/alertNotSaved";
import { DateRangeField } from "@/components/calendar/DateRangeField";
import { describeRequestDays } from "@/components/calendar/requestText";
import {
  AppText,
  Button,
  Chip,
  Field,
  Segmented,
  Sheet,
  showToast,
  TimeField,
} from "@/components/ui";
import { useRequestCare } from "@/hooks/queries/useCareRequests";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import { splitOverDays } from "@/lib/calendar/custodyRequests";
import type { OverrideRange } from "@/lib/calendar/overrideRange";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getCareSpan } from "@/lib/careRequests";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import type { Child } from "@/lib/types";
import React, { useState } from "react";
import { Alert, View } from "react-native";

/** Asks those in a chat who can have the children for a day or several. */
export function CareRequestSheet({
  onClose,
  conversationId,
  people,
  childList,
}: {
  onClose: () => void;
  conversationId: string;
  /** Everyone else in the chat. */
  people: { userId: string; name: string }[];
  /** Those this user may decide about. */
  childList: readonly Pick<Child, "id" | "name">[];
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [range, setRange] = useState<OverrideRange>(() => {
    const now = new Date();
    const tomorrow = formatLocalDateKey(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
    );
    return { from: tomorrow, to: tomorrow };
  });
  const [wholeDays, setWholeDays] = useState(true);
  const [start, setStart] = useState("16:00");
  const [end, setEnd] = useState("18:00");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const requestCare = useRequestCare();

  const { data: guardians = {} } = useChildGuardians(childList.map(({ id }) => id));
  // Most likely the one that everyone in the chat shares.
  const first =
    childList.find(({ id }) =>
      people.every((person) => guardians[id]?.some(({ userId }) => userId === person.userId)),
    ) ?? childList[0];
  const childIds = chosen ?? (first ? [first.id] : []);
  const all = childList.every(({ id }) => childIds.includes(id));
  const choose = (ids: string[]) => {
    setChosen(ids);
    setError(null);
  };
  const severalDays = range.from !== range.to;

  const send = () => {
    if (childIds.length === 0) return setError(t("personal.chooseWho"));
    if (range.to < formatLocalDateKey(new Date())) return setError(t("care.pastDays"));
    if (!wholeDays && !severalDays && start >= end) return setError(t("care.wrongTimes"));
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("care.needsInternet"));
      return;
    }
    const days = splitOverDays(range, wholeDays ? null : { start, end });
    const childNames = childList
      .filter(({ id }) => childIds.includes(id))
      .map(({ name }) => name.trim())
      .join(", ");
    const when = describeRequestDays(getCareSpan(days));
    requestCare.mutate(
      {
        conversationId,
        childIds,
        childNames,
        days,
        message: [
          t(people.length > 1 ? "care.whoCan" : "care.canYou", { child: childNames }),
          when.days,
          when.times,
          note.trim(),
        ]
          .filter(Boolean)
          .join(" · "),
        note: note.trim(),
      },
      {
        onSuccess: () => {
          showToast(t("care.sent"));
          onClose();
        },
        onError: (cause) =>
          isNotInstalled(cause)
            ? Alert.alert(t("care.notReady"), t("inbox.reminderUnavailableBody"))
            : alertFailed(t("care.sendFailed")),
      },
    );
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      title={t("care.title")}
      footer={
        <Button
          label={
            people.length === 1 ? t("care.ask", { name: people[0].name }) : t("care.askEveryone")
          }
          loading={requestCare.isPending}
          onPress={send}
        />
      }
    >
      {childList.length > 1 ? (
        <View style={{ marginBottom: spacing.sm }}>
          <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
            {t("personal.who")}
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            <Chip
              label={t("calendar.allChildren")}
              selected={all}
              onPress={() => choose(all ? [] : childList.map(({ id }) => id))}
            />
            {childList.map(({ id, name }) => (
              <Chip
                key={id}
                label={name.trim()}
                selected={childIds.includes(id)}
                onPress={() =>
                  choose(
                    childIds.includes(id)
                      ? childIds.filter((other) => other !== id)
                      : [...childIds, id],
                  )
                }
              />
            ))}
          </View>
        </View>
      ) : null}
      <DateRangeField
        label={t("custody.whichDays")}
        value={range}
        onChange={(value) => {
          setRange(value);
          setError(null);
        }}
      />
      <Segmented
        options={[
          { value: "whole", label: t(severalDays ? "custody.wholeDays" : "custody.wholeDay") },
          { value: "part", label: t(severalDays ? "custody.withTimes" : "custody.partOfDay") },
        ]}
        value={wholeDays ? "whole" : "part"}
        onChange={(value) => {
          setWholeDays(value === "whole");
          setError(null);
        }}
      />
      {wholeDays ? null : (
        <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.sm }}>
          <TimeField
            label={t("custody.fromTime")}
            value={start}
            onChange={setStart}
            style={{ flex: 1, marginBottom: 0 }}
          />
          <TimeField
            label={t("custody.toTime")}
            value={end}
            onChange={setEnd}
            style={{ flex: 1, marginBottom: 0 }}
          />
        </View>
      )}
      <Field
        label={t("care.note")}
        value={note}
        onChangeText={setNote}
        placeholder={t("care.notePlaceholder")}
        autoCapitalize="sentences"
        maxLength={200}
        containerStyle={{ marginTop: spacing.md, marginBottom: 0 }}
      />
      <AppText variant="caption" tone="secondary" style={{ marginTop: spacing.sm }}>
        {t(people.length > 1 ? "care.hintGroup" : "care.hint")}
      </AppText>
      {error ? (
        <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.sm }}>
          {error}
        </AppText>
      ) : null}
    </Sheet>
  );
}
