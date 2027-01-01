import { alertFailed, alertNotSaved } from "@/lib/alertNotSaved";
import { WaitingRows } from "@/components/WaitingRows";
import { ActivityDecision } from "@/components/calendar/ActivityDecision";
import { WhoToChange } from "@/components/calendar/EventPeople";
import { useFamilyCalendar } from "@/hooks/queries/useFamilyCalendar";
import { groupSentTogether, seriesKey } from "@/lib/sentTogether";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useIsKid } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import {
  useActivities,
  useActivityExceptions,
  useClearActivityExceptions,
  useSaveActivity,
  useToggleActivity,
} from "@/hooks/queries/useActivities";
import type { RecurringActivity } from "@/lib/types";
import { isOffline } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";
import { removeWithUndo, undoAdded } from "@/lib/undoable";
import {
  EVENT_ALERT_OPTIONS,
  formatAlertLabel,
  scheduleActivityAlert,
} from "@/lib/eventNotifications";
import {
  formatLocalDateKey, getDayOfWeekMondayIndex, parseLocalDateInput, nextOccurrence, suggestedEnd,
} from "@/lib/calendar/utils";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { confirmClashes, fetchClashes } from "@/lib/calendar/clashesApi";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  LinkedText,
  Button,
  EmptyState,
  ErrorState,
  Field,
  RowGroup,
  IconButton, Chip, DateField,
  ScreenHeader,
  Sheet,
  SHEET_DISMISS_MS,
  TimeField,
  formatTimeLabel,
  showToast,
} from "../../../components/ui";

interface ActivitiesProps {
  childName?: string;
  childId?: string;
  onBack?: () => void;
}

// Monday = 0 … Sunday = 6, matching calendar/utils.ts and useUpcomingEvents.
const DAYS_OF_WEEK = [
  { value: 0, labelKey: "day.mon" },
  { value: 1, labelKey: "day.tue" },
  { value: 2, labelKey: "day.wed" },
  { value: 3, labelKey: "day.thu" },
  { value: 4, labelKey: "day.fri" },
  { value: 5, labelKey: "day.sat" },
  { value: 6, labelKey: "day.sun" },
] as const;

const ACTIVITY_COLORS = [
  "#0072B2",
  "#D55E00",
  "#009E73",
  "#E69F00",
  "#CC79A7",
  "#7B2CBF",
  "#17A398",
  "#B2182B",
];

// Keep the activity sheet compact: the full alert ladder lives on events.
const ACTIVITY_REMINDER_OPTIONS = EVENT_ALERT_OPTIONS.filter(
  (option) =>
    option.minutesBefore === null ||
    [5, 15, 30, 60, 120, 1440].includes(option.minutesBefore),
);

export default function Activities({ childName, childId, onBack }: ActivitiesProps) {
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const params = useLocalSearchParams<{ childName?: string; childId?: string }>();
  const resolvedChildName =
    childName ?? (typeof params.childName === "string" ? params.childName : "");
  const resolvedChildId = childId ?? (typeof params.childId === "string" ? params.childId : "");
  const handleBack = onBack ?? (() => router.back());

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;

  const {
    data: activities = [],
    isLoading,
    isError: activitiesFailed,
    refetch: refetchActivities,
  } = useActivities(resolvedChildId);
  const saveActivity = useSaveActivity(resolvedChildId);
  const toggleActivity = useToggleActivity();

  // The same activity for other children, when it was added for several.
  const [today] = useState(() => new Date());
  const { data: family } = useFamilyCalendar(userId, undefined, today);
  const getPeople = (activity: RecurringActivity) => {
    const together =
      groupSentTogether(family?.recurringActivities ?? [], seriesKey).find((rows) =>
        rows.some(({ id }) => id === activity.id),
      ) ?? [];
    return together.length < 2
      ? [{ rowId: activity.id, childId: resolvedChildId, name: resolvedChildName }]
      : together.map((row) => ({
          rowId: row.id,
          childId: row.child_id,
          name: family?.children.find(({ id }) => id === row.child_id)?.name.trim() ?? "",
        }));
  };
  /** Rows this change is not for. */
  const [leftOut, setLeftOut] = useState<string[]>([]);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringActivity | null>(null);
  const [activityName, setActivityName] = useState("");
  const [activityType, setActivityType] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [recurrence, setRecurrence] = useState<"weekly" | "biweekly" | "monthly">("weekly");
  const [anchor, setAnchor] = useState(() => formatLocalDateKey(new Date()));
  const schedule = {
    days_of_week: recurrence === "monthly"
      ? [getDayOfWeekMondayIndex(parseLocalDateInput(anchor) ?? new Date())]
      : selectedDays,
    recurrence,
    recurrence_start: recurrence === "weekly" ? editing?.recurrence_start ?? null : anchor,
  };
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [selectedColor, setSelectedColor] = useState(ACTIVITY_COLORS[0]);
  // Reminder for this activity, editable after creation and per guardian:
  // each user's choice is stored in event_reminders against their own id
  // (DOP-163).
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null);
  const [reminderDirty, setReminderDirty] = useState(false);
  const editingIdRef = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showMore, setShowMore] = useState(false);

  const chosen = editing
    ? getPeople(editing).filter(({ rowId }) => !leftOut.includes(rowId))
    : [{ rowId: undefined, childId: resolvedChildId, name: resolvedChildName }];

  const { data: exceptions = [] } = useActivityExceptions(editing?.id);
  const clearExceptions = useClearActivityExceptions();

  const resetForm = () => {
    setActivityName("");
    setActivityType("");
    setLocation("");
    setNotes("");
    setSelectedDays([]);
    setRecurrence("weekly");
    setAnchor(formatLocalDateKey(new Date()));
    setStartTime("09:00");
    setEndTime("10:00");
    setSelectedColor(ACTIVITY_COLORS[0]);
    setReminderMinutes(null);
    setReminderDirty(false);
    editingIdRef.current = null;
    setEditing(null);
    setLeftOut([]);
    setError(null);
    setShowMore(false);
  };

  const isKid = useIsKid(resolvedChildId);
  const openAdd = () => {
    resetForm();
    setOpen(true);
  };

  const openEdit = (activity: RecurringActivity) => {
    setEditing(activity);
    setLeftOut([]);
    editingIdRef.current = activity.id;
    setActivityName(activity.activity_name);
    setActivityType(activity.activity_type || "");
    setLocation(activity.location || "");
    setNotes(activity.notes || "");
    setSelectedDays(activity.days_of_week);
    setRecurrence(
      activity.recurrence === "biweekly" || activity.recurrence === "monthly"
        ? activity.recurrence
        : "weekly",
    );
    setAnchor(activity.recurrence_start ?? formatLocalDateKey(new Date()));
    setStartTime(activity.start_time.slice(0, 5));
    setEndTime(activity.end_time.slice(0, 5));
    setSelectedColor(activity.color ?? ACTIVITY_COLORS[0]);
    setReminderDirty(false);
    setError(null);
    setOpen(true);

    // Load my current reminder for this activity (defaults to "None").
    const activityId = activity.id;
    setReminderMinutes(null);
    void (async () => {
      try {
        const { data } = await supabase
          .from("event_reminders")
          .select("minutes_before")
          .eq("activity_id", activityId)
          .maybeSingle();
        if (editingIdRef.current === activityId) {
          setReminderMinutes(data?.minutes_before ?? null);
        }
      } catch {
        // Sheet still works without the stored preference.
      }
    })();
  };

  const toggleDay = (day: number) => {
    setSelectedDays((current) =>
      current.includes(day)
        ? current.filter((value) => value !== day)
        : [...current, day].sort((a, b) => a - b),
    );
    setError(null);
  };

  const performSave = () => {
    if (!userId) return;

    saveActivity.mutate(
      {
        activity: {
          activity_name: activityName.trim(),
          activity_type: activityType.trim() || null,
          location: location.trim() || null,
          notes: notes.trim() || null,
          ...(recurrence === "weekly" && !editing?.recurrence
            ? { days_of_week: selectedDays }
            : schedule),
          start_time: `${startTime}:00`,
          end_time: `${endTime}:00`,
          // Each child keeps its own colour unless another one was picked.
          ...(editing && selectedColor === editing.color ? {} : { color: selectedColor }),
          is_active: true,
        },
        userId,
        editingIds: editing ? chosen.map(({ rowId }) => rowId!) : undefined,
      },
      {
        onSuccess: async (savedIds) => {
          const applyReminder = reminderDirty;
          const minutes = reminderMinutes;
          const time = startTime;
          const title = activityName.trim();

          setOpen(false);
          resetForm();
          showToast(
            t(isOffline() ? "offline.saved" : "common.saved"),
            editing ? undefined : undoAdded([{ table: "recurring_activities", ids: savedIds }]),
          );

          // Make the reminder choice stick after creation, and re-arm the
          // local notification for the next occurrence (DOP-163). Reminders
          // are stored per user, so the other guardian can set their own.
          for (const activityId of applyReminder ? savedIds : []) {
            await scheduleActivityAlert({
              activityId,
              title,
              startTimeISO: nextOccurrence(schedule, () => time)?.toISOString() ?? new Date().toISOString(),
              childName: chosen.find(({ rowId }) => rowId === activityId)?.name ?? resolvedChildName,
              minutesBefore: minutes,
            });
          }
        },
        onError: () => setError(t("activities.saveFailed")),
      },
    );
  };

  const handleSave = async () => {
    if (!activityName.trim()) {
      setError(t("activities.nameRequired"));
      return;
    }
    if (schedule.days_of_week.length === 0) {
      setError(t("activities.dayRequired"));
      return;
    }
    if (startTime >= endTime) {
      setError(t("activities.endAfterStart"));
      return;
    }
    if (!userId) return;

    // Warn about double-bookings before writing (DOP-111, DOP-194): any other
    // activity or one-off event for this child at an overlapping time.
    if (resolvedChildId) {
      const clashes = (
        await Promise.all(
          chosen.map(async ({ childId: id, rowId, name }) =>
            (
              await fetchClashes(
                id,
                { kind: "series", schedule, startTime, endTime },
                { seriesId: rowId },
              )
            ).map((clash) =>
              chosen.length > 1 ? { ...clash, name: `${name}: ${clash.name}` } : clash,
            ),
          ),
        )
      ).flat();
      if (!(await confirmClashes(clashes, t("activities.saveAnyway")))) return;
    }

    performSave();
  };

  const decision = (activity: RecurringActivity) => (
    <ActivityDecision
      id={activity.id}
      table="recurring_activities"
      authorId={activity.user_id}
      status={activity.approval_status}
      decidedBy={activity.decided_by}
      decidedAt={activity.decided_at}
      currentUserId={userId}
      canDecide={!isKid}
    />
  );

  const confirmDelete = (activity: RecurringActivity) => {
    const people = getPeople(activity);
    const remove = (rowIds: string[]) => {
      try {
        removeWithUndo("recurring_activities", rowIds);
        setOpen(false);
      } catch {
        alertNotSaved();
      }
    };
    Alert.alert(t("activities.deleteTitle"), t("activities.deleteBody", { name: activity.activity_name }), [
      { text: t("common.cancel"), style: "cancel" },
      ...(people.length > 1
        ? [
            {
              text: t("activities.deleteForOne", { name: resolvedChildName }),
              onPress: () => remove([activity.id]),
            },
          ]
        : []),
      {
        text:
          people.length > 1
            ? t("activities.deleteForAll", { names: people.map(({ name }) => name).join(", ") })
            : t("common.delete"),
        style: "destructive" as const,
        onPress: () => remove(people.map(({ rowId }) => rowId)),
      },
    ]);
  };

  const visibleActivities = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return activities;

    return activities.filter((activity) =>
      [activity.activity_name, activity.activity_type, activity.location, activity.notes]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query)),
    );
  }, [activities, search]);

  const daysLabel = (days: number[]) =>
    [...days]
      .sort((a, b) => a - b)
      .map((day) => (DAYS_OF_WEEK[day] ? t(DAYS_OF_WEEK[day].labelKey) : undefined))
      .filter(Boolean)
      .join(", ");

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("activities.title")}
        subtitle={resolvedChildName || undefined}
        showBack
        onBack={handleBack}
        right={
          isKid ? undefined : (
            <IconButton icon="add" label={t("activities.add")} onPress={openAdd} filled />
          )
        }
      />

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="callout" tone="secondary">
            {t("activities.loading")}
          </AppText>
        </View>
      ) : activitiesFailed && activities.length === 0 ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <ErrorState
            title={t("activities.loadError")}
            onRetry={() => refetchActivities()}
          />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.page,
            paddingBottom: tabBarHeight + 24,
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          {activities.length > 0 ? (
            <Field
              label=""
              value={search}
              onChangeText={setSearch}
              placeholder={t("activities.search")}
              icon="search-outline"
              autoCapitalize="none"
              containerStyle={{ marginBottom: spacing.md }}
            />
          ) : null}

          <WaitingRows
            table="recurring_activities"
            childId={resolvedChildId}
            loaded={activities}
            empty={
              activities.length === 0 ? (
                <EmptyState
                  icon="repeat-outline"
                  title={t("activities.emptyTitle")}
                  message={t("activities.emptyMessage")}
                  actionLabel={isKid ? undefined : t("activities.emptyAction")}
                  onAction={isKid ? undefined : openAdd}
                />
              ) : null
            }
          />
          {activities.length === 0 ? null : visibleActivities.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title={t("activities.noMatches")}
              message={t("activities.noMatchesMessage")}
            />
          ) : (
            <RowGroup>
              {visibleActivities.map((activity) => {
                // A child can take back what they suggested until it is approved.
                const mayEdit =
                  !isKid ||
                  (activity.user_id === userId && activity.approval_status !== "approved");
                const needsAttention =
                  activity.approval_status === "pending" || activity.approval_status === "declined";
                return (
                  <View key={activity.id} style={{ opacity: activity.is_active ? 1 : 0.55 }}>
                    <Pressable
                      accessibilityRole={mayEdit ? "button" : undefined}
                      disabled={!mayEdit}
                      onPress={() => openEdit(activity)}
                      style={({ pressed }) => ({
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing.md,
                        minHeight: 56,
                        padding: spacing.md,
                        opacity: pressed ? 0.6 : 1,
                      })}
                    >
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 5,
                          backgroundColor: activity.color ?? ACTIVITY_COLORS[0],
                        }}
                      />
                      <View style={{ flex: 1 }}>
                        <AppText variant="callout" weight="600" numberOfLines={1}>
                          {activity.activity_name}
                        </AppText>
                        <AppText variant="footnote" tone="secondary">
                          {[
                            !activity.is_active && t("activities.paused"),
                            activity.recurrence === "monthly"
                              ? `${t("calendar.monthly")} ${activity.recurrence_start}`
                              : daysLabel(activity.days_of_week),
                            activity.recurrence === "biweekly" && t("calendar.biweekly"),
                            `${formatTimeLabel(activity.start_time)}–${formatTimeLabel(activity.end_time)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </AppText>
                        {activity.activity_type || activity.location ? (
                          <AppText variant="caption" tone="secondary" numberOfLines={1}>
                            {[activity.activity_type, activity.location].filter(Boolean).join(" · ")}
                          </AppText>
                        ) : null}
                        {activity.notes ? (
                          <LinkedText
                            variant="caption"
                            tone="secondary"
                            numberOfLines={2}
                            text={activity.notes}
                          />
                        ) : null}
                      </View>
                      {mayEdit ? (
                        <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
                      ) : null}
                    </Pressable>
                    {/* Once it is settled, who approved it is said where it is opened. */}
                    {needsAttention || !mayEdit ? (
                      <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
                        {decision(activity)}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </RowGroup>
          )}
        </ScrollView>
      )}

      <Sheet
        visible={open}
        doneLabel={t("common.done")}
        onClose={() => setOpen(false)}
        title={editing ? t("activities.editTitle") : t("activities.newTitle")}
        subtitle={resolvedChildName || undefined}
        footer={
          <Button
            label={editing ? t("activities.saveChanges") : t("activities.save")}
            loading={saveActivity.isPending}
            onPress={() => void handleSave()}
          />
        }
      >
        {editing ? (
          <WhoToChange people={getPeople(editing)} leftOut={leftOut} onChange={setLeftOut} />
        ) : null}
        {editing && exceptions.length > 0 ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              padding: spacing.md,
              marginBottom: spacing.md,
              borderRadius: 12,
              backgroundColor: colors.surfaceSunken,
            }}
          >
            <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
              {t("activities.exceptions", { count: `${exceptions.length}` })}
            </AppText>
            <Button
              label={t("activities.reset")}
              size="sm"
              variant="ghost"
              loading={clearExceptions.isPending}
              onPress={() =>
                clearExceptions.mutate(chosen.map(({ rowId }) => rowId!), {
                  onError: () =>
                    alertFailed(t("activities.resetFailed")),
                })
              }
            />
          </View>
        ) : null}

        <Field
          label={t("activities.activity")}
          value={activityName}
          onChangeText={(value) => {
            setActivityName(value);
            setError(null);
          }}
          placeholder={t("activities.activityPlaceholder")}
          autoCapitalize="sentences"
        />
        <Field
          label={t("activities.type")}
          value={activityType}
          onChangeText={setActivityType}
          placeholder={t("activities.typePlaceholder")}
          autoCapitalize="sentences"
        />

        <AppText variant="label" tone="secondary">{t("calendar.repeat")}</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: spacing.sm }}>
          {(["weekly", "biweekly", "monthly"] as const).map((value) => (
            <Chip key={value} selected={value === recurrence}
              label={t(value === "weekly" ? "calendar.everyWeek" : value === "biweekly" ? "calendar.biweekly" : "calendar.monthly")}
              onPress={() => setRecurrence(value)} />
          ))}
        </View>
        {recurrence !== "weekly" && (
          <DateField label={t("calendar.repeatFrom")} value={anchor} onChange={setAnchor} />
        )}
        {recurrence !== "monthly" && <>
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {t("activities.days")}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: spacing.lg }}>
          {DAYS_OF_WEEK.map((day) => {
            const selected = selectedDays.includes(day.value);
            return (
              <Pressable
                key={day.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => toggleDay(day.value)}
                style={{
                  minWidth: 44,
                  paddingVertical: 10,
                  paddingHorizontal: 10,
                  borderRadius: radius.sm,
                  alignItems: "center",
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.line,
                }}
              >
                <AppText
                  variant="label"
                  style={{ color: selected ? colors.onPrimary : colors.inkSecondary }}
                >
                  {t(day.labelKey)}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        </>}
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <TimeField
            style={{ flex: 1 }}
            label={t("activities.starts")}
            value={startTime}
            onChange={(value) => {
              setStartTime(value);
              setEndTime(suggestedEnd(value, startTime, endTime));
              setError(null);
            }}
          />
          <TimeField
            style={{ flex: 1 }}
            label={t("activities.ends")}
            value={endTime}
            onChange={(value) => {
              setEndTime(value);
              setError(null);
            }}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showMore }}
          onPress={() => setShowMore((previous) => !previous)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingVertical: 10,
            marginBottom: 8,
          }}
        >
          <AppText variant="callout">{t("common.moreOptions")}</AppText>
          <Ionicons
            name={showMore ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.inkTertiary}
          />
        </Pressable>

        {showMore ? (
          <>
            <Field
              label={t("activities.location")}
              opens="place"
              value={location}
              onChangeText={setLocation}
              placeholder={t("common.optional")}
              autoCapitalize="words"
            />
            <Field
              label={t("activities.notes")}
              opens="links"
              value={notes}
              onChangeText={setNotes}
              placeholder={t("activities.notesPlaceholder")}
              multiline
            />
          </>
        ) : null}

        <AppText variant="label" tone="secondary" style={{ marginBottom: 8 }}>
          {t("activities.colour")}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
          {ACTIVITY_COLORS.map((color) => (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={t("activities.colour")}
              accessibilityState={{ selected: selectedColor === color }}
              onPress={() => setSelectedColor(color)}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: color,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: selectedColor === color ? 3 : 0,
                borderColor: colors.ink,
              }}
            >
              {selectedColor === color ? (
                <Ionicons name="checkmark" size={18} color="#FFFFFF" />
              ) : null}
            </Pressable>
          ))}
        </View>

        <AppText variant="label" tone="secondary" style={{ marginBottom: 8 }}>
          {editing ? t("activities.reminder") : t("activities.reminderOptional")}
        </AppText>
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: spacing.lg }}
        >
          {ACTIVITY_REMINDER_OPTIONS.map((option) => {
            const selected = reminderMinutes === option.minutesBefore;
            return (
              <Pressable
                key={`${option.minutesBefore}`}
                accessibilityRole="button"
                accessibilityLabel={formatAlertLabel(option.minutesBefore)}
                accessibilityState={{ selected }}
                onPress={() => {
                  setReminderMinutes(option.minutesBefore);
                  setReminderDirty(true);
                  setError(null);
                }}
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: radius.sm,
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.line,
                }}
              >
                <AppText
                  variant="caption"
                  style={{ color: selected ? colors.onPrimary : colors.inkSecondary }}
                >
                  {formatAlertLabel(option.minutesBefore)}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.md }}>
            {error}
          </AppText>
        ) : null}
        {editing ? (
          <View style={{ gap: spacing.sm, marginTop: spacing.xl }}>
            {editing.approval_status === "approved" || !editing.approval_status
              ? decision(editing)
              : null}
            <Button
              label={t(editing.is_active ? "activities.pause" : "activities.resume")}
              icon={editing.is_active ? "pause-circle-outline" : "play-circle-outline"}
              variant="secondary"
              onPress={() => {
                if (isOffline()) return alertNotSaved();
                setOpen(false);
                toggleActivity.mutate(
                  { activityId: editing.id, isActive: editing.is_active ?? true },
                  // Not while the sheet is closing: it would be lost.
                  { onError: (error) => setTimeout(() => alertNotSaved(error), SHEET_DISMISS_MS) },
                );
              }}
            />
            <Button
              label={t("common.delete")}
              icon="trash-outline"
              variant="ghost"
              onPress={() => confirmDelete(editing)}
            />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
