import { AppText, Button, Chip, DateField, Field, Sheet, TimeField, showToast } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { confirmClashes, fetchClashes } from "@/lib/calendar/clashesApi";
import type { EventPerson } from "@/lib/calendar/eventsTogether";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { translate, useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { removeWithUndo } from "@/lib/undoable";
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { WhoToChange } from "./EventPeople";

// Monday = 0 … Sunday = 6, as in the database.
const DAYS = ["day.mon", "day.tue", "day.wed", "day.thu", "day.fri", "day.sat", "day.sun"] as const;

type Draft = {
  name: string;
  location: string;
  days: number[];
  recurrence: string;
  /** The first day, which also says which week or date it is. */
  from: string | null;
  start: string;
  end: string;
};

/**
 * Every time of something that repeats, when it is for yourself: it is on no
 * child's page. The children it was added for together with you can be along.
 */
export function SeriesSheet({
  people,
  onClose,
  onChanged,
}: {
  people: Pick<EventPerson, "rowId" | "childId" | "name">[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const chosen = people.filter(({ rowId }) => !leftOut.includes(rowId));
  const firstId = people[0]?.rowId;

  useEffect(() => {
    let cancelled = false;
    void supabase
      .from("recurring_activities")
      .select("*")
      .eq("id", firstId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        if (!data) {
          Alert.alert(translate("common.error"), translate("common.tryAgain"));
          return onClose();
        }
        setDraft({
          name: data.activity_name,
          location: data.location ?? "",
          days: data.days_of_week,
          recurrence: data.recurrence,
          from: data.recurrence_start,
          start: data.start_time.slice(0, 5),
          end: data.end_time.slice(0, 5),
        });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstId]);

  const change = (next: Partial<Draft>) => setDraft((now) => now && { ...now, ...next });

  const toggleDay = (day: number) =>
    setDraft((now) => {
      if (!now) return now;
      const days = now.days.includes(day)
        ? now.days.filter((value) => value !== day)
        : [...now.days, day].sort((a, b) => a - b);
      // There has to be a day for it.
      return days.length > 0 ? { ...now, days } : now;
    });

  const save = async () => {
    if (!draft || saving) return;
    if (!draft.name.trim()) {
      Alert.alert(t("calendar.nameNeeded"), t("calendar.nameNeededBody"));
      return;
    }
    if (draft.end <= draft.start) {
      Alert.alert(t("activities.endAfterStart"));
      return;
    }
    setSaving(true);
    try {
      const schedule = {
        days_of_week: draft.days,
        recurrence: draft.recurrence,
        recurrence_start: draft.from,
      };
      const clashes = (
        await Promise.all(
          chosen
            .filter(({ childId }) => childId !== PERSONAL_ID)
            .map(async ({ childId, rowId, name }) =>
              (
                await fetchClashes(
                  childId,
                  { kind: "series", schedule, startTime: draft.start, endTime: draft.end },
                  { seriesId: rowId },
                )
              ).map((clash) => ({ ...clash, name: `${name}: ${clash.name}` })),
            ),
        )
      ).flat();
      if (!(await confirmClashes(clashes, t("activities.saveAnyway")))) return;

      const { data, error } = await supabase
        .from("recurring_activities")
        .update({
          ...schedule,
          activity_name: draft.name.trim(),
          location: draft.location.trim(),
          start_time: `${draft.start}:00`,
          end_time: `${draft.end}:00`,
        })
        .in("id", chosen.map(({ rowId }) => rowId))
        .select("id");
      if (error) throw error;
      if (data.length === 0) throw new Error("the series is gone");
      showToast(t("common.saved"));
      onClose();
      onChanged();
    } catch (error) {
      console.error("Error updating series:", error);
      Alert.alert(t("common.saveFailed"), t("common.tryAgain"));
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    try {
      removeWithUndo("recurring_activities", chosen.map(({ rowId }) => rowId), onChanged);
      onClose();
    } catch {
      Alert.alert(t("common.deleteFailed"), t("common.tryAgain"));
    }
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      title={t("calendar.wholeSeries")}
      subtitle={t("calendar.wholeSeriesHint")}
      footer={
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <Button
            label={t("common.delete")}
            variant="danger"
            style={{ flex: 1 }}
            disabled={!draft || saving}
            onPress={remove}
          />
          <Button
            label={t("common.save")}
            style={{ flex: 2 }}
            loading={saving}
            disabled={!draft}
            onPress={() => void save()}
          />
        </View>
      }
    >
      <WhoToChange people={people} leftOut={leftOut} onChange={setLeftOut} />
      <Field
        label={t("common.name")}
        value={draft?.name ?? ""}
        onChangeText={(name) => change({ name })}
      />
      {draft?.recurrence === "monthly" ? (
        <DateField
          label={t("calendar.repeatFrom")}
          value={draft.from ?? ""}
          onChange={(from) => change({ from })}
        />
      ) : (
        <View style={{ marginBottom: spacing.md }}>
          <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
            {t("activities.days")}
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {DAYS.map((label, day) => (
              <Chip
                key={label}
                label={t(label)}
                selected={!!draft?.days.includes(day)}
                onPress={() => toggleDay(day)}
              />
            ))}
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <TimeField
            label={t("custody.fromTime")}
            value={draft?.start ?? "00:00"}
            onChange={(start) => change({ start })}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TimeField
            label={t("custody.toTime")}
            value={draft?.end ?? "00:00"}
            onChange={(end) => change({ end })}
          />
        </View>
      </View>
      <Field
        label={t("calendar.location")}
        value={draft?.location ?? ""}
        onChangeText={(location) => change({ location })}
        placeholder={t("common.optional")}
      />
    </Sheet>
  );
}
