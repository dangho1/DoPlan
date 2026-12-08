import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import {
  useActivities,
  useActivityExceptions,
  useClearActivityExceptions,
  useDeleteActivity,
  useSaveActivity,
  useToggleActivity,
} from "@/hooks/queries/useActivities";
import type { RecurringActivity } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import {
  EVENT_ALERT_OPTIONS,
  scheduleActivityAlert,
} from "@/lib/eventNotifications";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  ScreenHeader,
  Sheet,
  TimeField,
  formatTimeLabel,
} from "../../../components/ui";

interface ActivitiesProps {
  childName?: string;
  childId?: string;
  onBack?: () => void;
}

// Monday = 0 … Sunday = 6, matching calendar/utils.ts and useUpcomingEvents.
const DAYS_OF_WEEK = [
  { value: 0, label: "Mon" },
  { value: 1, label: "Tue" },
  { value: 2, label: "Wed" },
  { value: 3, label: "Thu" },
  { value: 4, label: "Fri" },
  { value: 5, label: "Sat" },
  { value: 6, label: "Sun" },
];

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

/** ISO of the next Monday-indexed occurrence of a weekly slot, or null. */
const nextOccurrenceISO = (days: number[], timeHHMM: string) => {
  const now = new Date();
  for (let offset = 0; offset <= 21; offset++) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
    );
    if (!days.includes((candidate.getDay() + 6) % 7)) continue;
    const [hour, minute] = timeHHMM.split(":").map(Number);
    candidate.setHours(hour || 0, minute || 0, 0, 0);
    if (candidate.getTime() > now.getTime()) return candidate.toISOString();
  }
  return null;
};

export default function Activities({ childName, childId, onBack }: ActivitiesProps) {
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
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
  const deleteActivity = useDeleteActivity(resolvedChildId);
  const toggleActivity = useToggleActivity(resolvedChildId);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringActivity | null>(null);
  const [activityName, setActivityName] = useState("");
  const [activityType, setActivityType] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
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

  const { data: exceptions = [] } = useActivityExceptions(editing?.id);
  const clearExceptions = useClearActivityExceptions(resolvedChildId);

  const resetForm = () => {
    setActivityName("");
    setActivityType("");
    setLocation("");
    setNotes("");
    setSelectedDays([]);
    setStartTime("09:00");
    setEndTime("10:00");
    setSelectedColor(ACTIVITY_COLORS[0]);
    setReminderMinutes(null);
    setReminderDirty(false);
    editingIdRef.current = null;
    setEditing(null);
    setError(null);
  };

  const openAdd = () => {
    resetForm();
    setOpen(true);
  };

  const openEdit = (activity: RecurringActivity) => {
    setEditing(activity);
    editingIdRef.current = activity.id;
    setActivityName(activity.activity_name);
    setActivityType(activity.activity_type || "");
    setLocation(activity.location || "");
    setNotes(activity.notes || "");
    setSelectedDays(activity.days_of_week);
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
          days_of_week: selectedDays,
          start_time: `${startTime}:00`,
          end_time: `${endTime}:00`,
          color: selectedColor,
          is_active: true,
        },
        userId,
        editingId: editing?.id,
      },
      {
        onSuccess: (savedId) => {
          const applyReminder = reminderDirty;
          const minutes = reminderMinutes;
          const days = [...selectedDays];
          const time = startTime;
          const title = activityName.trim();

          setOpen(false);
          resetForm();

          // Make the reminder choice stick after creation, and re-arm the
          // local notification for the next occurrence (DOP-163). Reminders
          // are stored per user, so the other guardian can set their own.
          if (savedId && applyReminder) {
            void scheduleActivityAlert({
              activityId: savedId,
              title,
              startTimeISO: nextOccurrenceISO(days, time) ?? new Date().toISOString(),
              childName: resolvedChildName,
              minutesBefore: minutes,
            });
          }
        },
        onError: () => setError("Couldn't save this activity. Try again."),
      },
    );
  };

  const handleSave = () => {
    if (!activityName.trim()) {
      setError("Give the activity a name.");
      return;
    }
    if (selectedDays.length === 0) {
      setError("Pick at least one day.");
      return;
    }
    if (startTime >= endTime) {
      setError("The end time must be after the start time.");
      return;
    }
    if (!userId) return;

    // Warn about double-bookings before writing (DOP-111): same child, shared
    // day and overlapping time with another active activity.
    const conflicts = activities.filter(
      (activity) =>
        activity.id !== editing?.id &&
        activity.is_active &&
        activity.days_of_week.some((day) => selectedDays.includes(day)) &&
        activity.start_time.slice(0, 5) < endTime &&
        activity.end_time.slice(0, 5) > startTime,
    );

    if (conflicts.length > 0) {
      Alert.alert(
        "That time is already taken",
        `${conflicts
          .map((activity) => activity.activity_name)
          .join(", ")} ${conflicts.length === 1 ? "runs" : "run"} at the same time.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Save anyway", onPress: performSave },
        ],
      );
      return;
    }

    performSave();
  };

  const confirmDelete = (activity: RecurringActivity) => {
    Alert.alert("Delete activity?", `${activity.activity_name} will be removed from the weekly schedule.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => deleteActivity.mutate(activity.id),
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
      .map((day) => DAYS_OF_WEEK[day]?.label)
      .filter(Boolean)
      .join(", ");

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title="Activities"
        subtitle={resolvedChildName || undefined}
        showBack
        onBack={handleBack}
        right={<IconButton icon="add" label="Add activity" onPress={openAdd} filled />}
      />

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="callout" tone="secondary">
            Loading activities…
          </AppText>
        </View>
      ) : activitiesFailed && activities.length === 0 ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <ErrorState
            title="Couldn't load activities"
            onRetry={() => refetchActivities()}
          />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.xl,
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
              placeholder="Search activities"
              icon="search-outline"
              autoCapitalize="none"
              containerStyle={{ marginBottom: spacing.md }}
            />
          ) : null}

          {activities.length === 0 ? (
            <EmptyState
              icon="repeat-outline"
              title="No weekly activities"
              message="Add swimming, football or piano and they'll repeat on the calendar automatically."
              actionLabel="Add an activity"
              onAction={openAdd}
            />
          ) : visibleActivities.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title="No matches"
              message="Try a different name, type or place."
            />
          ) : (
            visibleActivities.map((activity) => {
              const color = activity.color ?? ACTIVITY_COLORS[0];
              return (
                <View
                  key={activity.id}
                  style={{
                    backgroundColor: colors.surface,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    borderColor: colors.line,
                    padding: spacing.lg,
                    marginBottom: spacing.md,
                    opacity: activity.is_active ? 1 : 0.55,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.md }}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: color,
                        marginTop: 6,
                      }}
                    />
                    <View style={{ flex: 1 }}>
                      <AppText variant="subhead" numberOfLines={1}>
                        {activity.activity_name}
                      </AppText>
                      <AppText variant="footnote" tone="secondary">
                        {activity.activity_type ? `${activity.activity_type} · ` : ""}
                        {daysLabel(activity.days_of_week)}
                      </AppText>
                    </View>
                    <IconButton
                      icon={activity.is_active ? "pause-circle-outline" : "play-circle-outline"}
                      label={activity.is_active ? "Pause activity" : "Resume activity"}
                      onPress={() =>
                        toggleActivity.mutate({
                          activityId: activity.id,
                          isActive: activity.is_active ?? true,
                        })
                      }
                      size={20}
                    />
                    <IconButton
                      icon="pencil"
                      label={`Edit ${activity.activity_name}`}
                      onPress={() => openEdit(activity)}
                      size={18}
                    />
                    <IconButton
                      icon="trash-outline"
                      label={`Delete ${activity.activity_name}`}
                      onPress={() => confirmDelete(activity)}
                      size={18}
                      tint={colors.danger}
                    />
                  </View>

                  <View
                    style={{
                      marginTop: spacing.md,
                      paddingTop: spacing.md,
                      borderTopWidth: 1,
                      borderTopColor: colors.line,
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
                      <Ionicons name="time-outline" size={15} color={colors.inkTertiary} />
                      <AppText variant="footnote">
                        {formatTimeLabel(activity.start_time)} – {formatTimeLabel(activity.end_time)}
                      </AppText>
                    </View>
                    {activity.location ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
                        <Ionicons name="location-outline" size={15} color={colors.inkTertiary} />
                        <AppText variant="footnote" tone="secondary" numberOfLines={1}>
                          {activity.location}
                        </AppText>
                      </View>
                    ) : null}
                    {activity.notes ? (
                      <View style={{ flexDirection: "row", gap: spacing.sm }}>
                        <Ionicons
                          name="document-text-outline"
                          size={15}
                          color={colors.inkTertiary}
                          style={{ marginTop: 2 }}
                        />
                        <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
                          {activity.notes}
                        </AppText>
                      </View>
                    ) : null}
                  </View>

                  {!activity.is_active ? (
                    <AppText variant="caption" tone="muted" style={{ marginTop: spacing.sm }}>
                      Paused
                    </AppText>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={editing ? "Edit activity" : "New activity"}
        subtitle={resolvedChildName || undefined}
        footer={
          <Button
            label={editing ? "Save changes" : "Add activity"}
            loading={saveActivity.isPending}
            onPress={handleSave}
          />
        }
      >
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
              {exceptions.length} changed or skipped{" "}
              {exceptions.length === 1 ? "date" : "dates"} for this activity.
            </AppText>
            <Button
              label="Reset"
              size="sm"
              variant="ghost"
              loading={clearExceptions.isPending}
              onPress={() =>
                clearExceptions.mutate(editing.id, {
                  onError: () =>
                    Alert.alert("Couldn't reset", "Please try again."),
                })
              }
            />
          </View>
        ) : null}

        <Field
          label="Activity"
          value={activityName}
          onChangeText={(value) => {
            setActivityName(value);
            setError(null);
          }}
          placeholder="e.g. Football practice"
          autoCapitalize="sentences"
          autoFocus={!editing}
        />
        <Field
          label="Type"
          value={activityType}
          onChangeText={setActivityType}
          placeholder="Sport, music, tutoring…"
          autoCapitalize="sentences"
        />

        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          Days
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
                  {day.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <TimeField
            label="Starts"
            value={startTime}
            onChange={(value) => {
              setStartTime(value);
              setError(null);
            }}
            hint=""
          />
          <TimeField
            label="Ends"
            value={endTime}
            onChange={(value) => {
              setEndTime(value);
              setError(null);
            }}
          />
        </View>

        <Field
          label="Location"
          value={location}
          onChangeText={setLocation}
          placeholder="Optional"
          autoCapitalize="words"
        />
        <Field
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          placeholder="Anything to remember"
          multiline
        />

        <AppText variant="label" tone="secondary" style={{ marginBottom: 8 }}>
          Colour
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
          {ACTIVITY_COLORS.map((color) => (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${color}`}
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
          {editing ? "Reminder" : "Reminder (optional)"}
        </AppText>
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: spacing.lg }}
        >
          {ACTIVITY_REMINDER_OPTIONS.map((option) => {
            const selected = reminderMinutes === option.minutesBefore;
            return (
              <Pressable
                key={option.label}
                accessibilityRole="button"
                accessibilityLabel={`Reminder: ${option.label}`}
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
                  {option.label}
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
      </Sheet>
    </View>
  );
}
