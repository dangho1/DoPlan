import { ActivityApprovals } from "@/components/calendar/ActivityApprovals";
import { Colors } from "@/constants/Colors";
import { getLocale, translate } from "@/lib/i18n";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useChild } from "@/hooks/queries/useChildren";
import { useQueryClient } from "@tanstack/react-query";
import { useColorScheme } from "@/hooks/useColorScheme";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View,
  type GestureResponderEvent,
} from "react-native";
import {
  PanGestureHandler,
  State,
  type PanGestureHandlerStateChangeEvent,
} from "react-native-gesture-handler";
import {
  cancelEventAlert,
  EVENT_ALERT_OPTIONS,
  formatAlertLabel,
  getPersistedReminders,
  rescheduleEventAlertFromPreference,
  scheduleActivityAlert,
  scheduleEventAlert,
} from "@/lib/eventNotifications";
import {
  CUSTODY_OVERRIDE_NO_ONE_COLOR,
  CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
  PARENT_COLOR_FALLBACKS,
} from "@/constants/ParentColors";
import { rpcUntyped, supabase } from "@/lib/supabase";
import { eventLink } from "@/lib/appLinks";
import { getHolidayForDate } from "@/lib/holidays";
import { parseIcs } from "@/lib/icsImport";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Chip,
  DateField,
  Field,
  Sheet,
  Segmented,
  TimeField,
} from "../../../components/ui";
import { spacing } from "@/constants/theme";
import { DayTimeline } from "@/components/calendar/DayTimeline";
import { OverrideRequestCard } from "@/components/calendar/OverrideRequestCard";
import { needsOverrideApproval } from "@/lib/calendar/custodyRequests";
import { indexOccurrenceExceptions, resolveOccurrence } from "@/lib/calendar/exceptions";
import {
  cancelOverrideRequest,
  createOverrideRequest,
  decideOverrideRequest,
  fetchPendingOverrideRequests,
} from "@/lib/calendar/custodyRequestsApi";
import type {
  CalendarEvent,
  CustodyDraft,
  CustodyOverride,
  CustodyOverrideAssignment,
  CustodyOverrideDraft,
  CustodyOverrideRequest,
  CustodySchedule,
  CustodyScheduleChangeRequest,
  CustodyTemplate,
  RecurringActivity,
  WeekPattern,
} from "@/lib/calendar/types";
import {
  activityOccursOnDate, nextOccurrence, suggestedEnd,
  buildCustodyTemplate,
  formatLocalDateInput,
  formatLocalDateKey,
  formatLocalTimeOfDay,
  getDayOfWeekMondayIndex,
  getDaysInMonth,
  getShiftedDate,
  getWeekPatternForDate,
  parseDayTimeRanges,
  parseLocalDateInput,
  parseMinutes,
} from "@/lib/calendar/utils";

type RecurringActivityException = {
  id: string;
  activity_id: string;
  occurrence_date: string;
  is_cancelled: boolean;
  activity_name: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  notes: string | null;
};

const TIME_WHEEL_ITEM_HEIGHT = 44;
const TIME_WHEEL_VISIBLE_ITEMS = 5;
const TIME_WHEEL_VERTICAL_PADDING =
  (TIME_WHEEL_ITEM_HEIGHT * (TIME_WHEEL_VISIBLE_ITEMS - 1)) / 2;

const MINUTES_PER_DAY = 24 * 60;
const CUSTODY_BAR_ROW_HEIGHT = 4;
const CUSTODY_BAR_MAX_ROWS = 4;

const EMPTY_OVERRIDE_DRAFT: CustodyOverrideDraft = {
  assignment: "parent",
  parentId: null,
  label: "",
  allDay: true,
  startTime: "09:00",
  endTime: "17:00",
  note: "",
};

const formatTimeUnit = (value: number) => value.toString().padStart(2, "0");

/** Monday 00:00 of the week containing `date`. */
const startOfWeek = (date: Date) => {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - getDayOfWeekMondayIndex(monday));
  return monday;
};

const normalizeClockTime = (value: string) => {
  const [rawHour = "0", rawMinute = "0"] = value.split(":");
  const hour = Number.parseInt(rawHour, 10);
  const minute = Number.parseInt(rawMinute, 10);

  return `${formatTimeUnit(Number.isFinite(hour) ? Math.min(Math.max(hour, 0), 23) : 0)}:${formatTimeUnit(
    Number.isFinite(minute) ? Math.min(Math.max(minute, 0), 59) : 0,
  )}`;
};


interface CalendarProps {
  childName?: string;
  childId?: string;
  onCancel?: () => void;
}

export default function Calendar({
  childName,
  childId,
  onCancel,
}: CalendarProps) {
  const router = useRouter();
  const params = useLocalSearchParams<{
    childName?: string;
    childId?: string;
    date?: string;
    mode?: "day" | "add" | "week" | "custody";
  }>();
  const initialDate = parseLocalDateInput(params.date ?? "") ?? new Date();
  const resolvedChildName =
    childName ?? (typeof params.childName === "string" ? params.childName : "");
  const resolvedChildId =
    childId ?? (typeof params.childId === "string" ? params.childId : "");
  const { data: child } = useChild(resolvedChildId || undefined);
  const childColor = getChildCalendarColor(resolvedChildId, child?.color);
  const queryClient = useQueryClient();
  const handleCancel = onCancel ?? (() => router.back());
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? "light"];
  // `theme` carries both the new tokens and the legacy aliases; expose the new
  // names used by the migrated form-kit sections.
  const colors = theme;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const isDarkMode = (colorScheme ?? "light") === "dark";
  const [currentMonth, setCurrentMonth] = useState(initialDate);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [custodySchedules, setCustodySchedules] = useState<CustodySchedule[]>(
    [],
  );
  const [recurringActivities, setRecurringActivities] = useState<
    RecurringActivity[]
  >([]);
  const [recurringExceptions, setRecurringExceptions] = useState<
    RecurringActivityException[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [addEventModalVisible, setAddEventModalVisible] = useState(params.mode === "add");
  const [dayViewModalVisible, setDayViewModalVisible] = useState(params.mode === "day");
  const [editEventModalVisible, setEditEventModalVisible] = useState(false);
  const [custodyModalVisible, setCustodyModalVisible] = useState(false);
  const [fabMenuVisible, setFabMenuVisible] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(initialDate);
  const [calendarMode, setCalendarMode] = useState<"month" | "week">(
    params.mode === "week" ? "week" : "month",
  );
  const [weekStart, setWeekStart] = useState<Date>(() =>
    startOfWeek(initialDate),
  );
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [occurrenceDraft, setOccurrenceDraft] = useState<{
    activityId: string;
    date: string;
    name: string;
    start: string;
    end: string;
  } | null>(null);
  const [newEventName, setNewEventName] = useState("");
  const [newEventLocation, setNewEventLocation] = useState("");
  const [newEventNotes, setNewEventNotes] = useState("");
  const [newEventAllDay, setNewEventAllDay] = useState(false);
  const [newEventRepeat, setNewEventRepeat] = useState<"none" | "weekly" | "biweekly" | "monthly">(
    "none",
  );
  const [newEventAlertMinutes, setNewEventAlertMinutes] = useState<
    number | null
  >(null);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [showMore, setShowMore] = useState(false);
  const [editDateInputText, setEditDateInputText] = useState("");
  const [parents, setParents] = useState<
    { id: string; name: string; color: string }[]
  >([]);
  const [transitionDate, setTransitionDate] = useState<Date | null>(null);
  const [custodyDrafts, setCustodyDrafts] = useState<
    Record<string, CustodyDraft>
  >({});
  const [custodyChangeRequests, setCustodyChangeRequests] = useState<
    CustodyScheduleChangeRequest[]
  >([]);
  const [ownPendingProposal, setOwnPendingProposal] = useState(false);
  const [custodyRequestBusy, setCustodyRequestBusy] = useState(false);
  const [custodyOverrides, setCustodyOverrides] = useState<CustodyOverride[]>(
    [],
  );
  // Day changes waiting for the other guardian (DOP-139).
  const [overrideRequests, setOverrideRequests] = useState<
    CustodyOverrideRequest[]
  >([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [overrideRequestBusy, setOverrideRequestBusy] = useState(false);
  const [custodyOverridesUnavailable, setCustodyOverridesUnavailable] =
    useState(false);
  const [overrideModalVisible, setOverrideModalVisible] = useState(false);
  const [overrideDraft, setOverrideDraft] = useState<CustodyOverrideDraft>(
    EMPTY_OVERRIDE_DRAFT,
  );
  const [overrideSaving, setOverrideSaving] = useState(false);

  // Search on the calendar page itself, not just on Home (DOP-162).
  const [calendarSearchOpen, setCalendarSearchOpen] = useState(false);
  const [calendarSearchTerm, setCalendarSearchTerm] = useState("");
  const [calendarContactHits, setCalendarContactHits] = useState<
    { id: string; name: string; role: string | null }[]
  >([]);
  const calendarSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runCalendarSearch = (term: string) => {
    setCalendarSearchTerm(term);
    if (calendarSearchTimer.current) clearTimeout(calendarSearchTimer.current);

    const trimmed = term.trim();
    if (trimmed.length < 2) {
      setCalendarContactHits([]);
      return;
    }

    calendarSearchTimer.current = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from("contacts")
          .select("id, name, role")
          .eq("child_id", resolvedChildId)
          .ilike("name", `%${trimmed}%`)
          .limit(6);
        setCalendarContactHits(
          (data ?? []) as { id: string; name: string; role: string | null }[],
        );
      } catch {
        setCalendarContactHits([]);
      }
    }, 250);
  };

  const jumpCalendarToDate = (date: Date) => {
    setCalendarSearchOpen(false);
    setCalendarSearchTerm("");
    setCalendarContactHits([]);
    setSelectedDate(date);
    setCurrentMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setWeekStart(startOfWeek(date));
  };

  const dayContentTranslateX = useRef(new Animated.Value(0)).current;
  const transitionContentTranslateX = useRef(new Animated.Value(0)).current;
  const isDayTransitioningRef = useRef(false);
  const touchStartXRef = useRef(0);
  const touchStartYRef = useRef(0);



  useEffect(() => {
    if (
      Platform.OS === "android" &&
      UIManager.setLayoutAnimationEnabledExperimental
    ) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [resolvedChildId, currentMonth]);

  // The old fetch-only-on-mount model left this calendar showing stale
  // custody weeks after the other guardian approved a proposal, and made
  // incoming proposals invisible until a full remount (DOP-159, DOP-164,
  // DOP-165). Mirror the realtime invalidations CombinedCalendar already
  // gets by refetching the affected slices as their rows change.
  useEffect(() => {
    if (!resolvedChildId) return;

    const channel = supabase
      .channel(`child-calendar-${resolvedChildId}-${Date.now()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "custody_schedule_change_requests",
          filter: `child_id=eq.${resolvedChildId}`,
        },
        () => {
          void fetchCustodyChangeRequests();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "custody_schedules",
          filter: `child_id=eq.${resolvedChildId}`,
        },
        () => {
          void fetchCustodySchedules();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "custody_overrides",
          filter: `child_id=eq.${resolvedChildId}`,
        },
        () => {
          void fetchCustodyOverrides();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "calendar_events",
          filter: `child_id=eq.${resolvedChildId}`,
        },
        () => {
          void fetchEvents();
        },
      )
      .on("postgres_changes", {
        event: "*", schema: "public", table: "recurring_activities",
        filter: `child_id=eq.${resolvedChildId}`,
      }, () => { void fetchRecurringActivities(); })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedChildId, currentMonth]);

  // Opened straight from the child page (DOP-153) instead of digging through
  // the calendar's add menu.
  const [custodyParamHandled, setCustodyParamHandled] = useState(false);
  useEffect(() => {
    if (params.mode !== "custody" || loading || custodyParamHandled) return;
    setCustodyParamHandled(true);
    if (parents.length > 0) {
      setCustodyModalVisible(true);
    } else {
      Alert.alert(
        "No guardians yet",
        "Add a guardian to this child before setting a custody schedule.",
      );
    }
  }, [custodyParamHandled, loading, params.mode, parents.length]);

  const loadData = async () => {
    await Promise.all([
      fetchEvents(),
      fetchCustodySchedules(),
      fetchCustodyOverrides(),
      fetchRecurringActivities(),
      fetchParents(),
      fetchCustodyChangeRequests(),
      fetchOverrideRequests(),
    ]);
    setLoading(false);
  };

  const isMissingWeekPatternColumnError = (error: unknown) => {
    if (!error || typeof error !== "object") return false;
    const maybeMessage = (error as { message?: string }).message || "";
    return (
      maybeMessage.includes("week_pattern") &&
      maybeMessage.includes("schema cache")
    );
  };

  const isMissingProfileColorColumnError = (error: unknown) => {
    if (!error || typeof error !== "object") return false;
    const maybeMessage = (error as { message?: string }).message || "";
    return (
      maybeMessage.includes("color") && maybeMessage.includes("schema cache")
    );
  };

  const isMissingCustodyOverridesTableError = (error: unknown) => {
    if (!error || typeof error !== "object") return false;
    const maybeMessage = (error as { message?: string }).message || "";
    return (
      maybeMessage.includes("custody_overrides") ||
      maybeMessage.includes("schema cache")
    );
  };

  const fetchParents = async () => {
    try {
      const { data: userChildrenData, error: userChildrenError } =
        await supabase
          .from("user_children")
          .select("user_id")
          .eq("child_id", resolvedChildId);

      if (userChildrenError) {
        console.error("Error fetching user_children:", userChildrenError);
        return;
      }

      if (!userChildrenData || userChildrenData.length === 0) {
        console.log("No parents found for child:", resolvedChildId);
        setParents([]);
        return;
      }

      // Get the user IDs
      const userIds = userChildrenData.map((uc) => uc.user_id);

      // Fetch user profiles for those user IDs. `color` is the guardian's own
      // personal calendar colour and is only present once
      // supabase/user_profiles_color.sql has been applied, so fall back to a
      // query without it when the column is missing.
      let { data: profilesData, error: profilesError } = await supabase
        .from("user_profiles")
        .select("user_id, email, display_name, first_name, last_name, color")
        .in("user_id", userIds);

      if (profilesError && isMissingProfileColorColumnError(profilesError)) {
        const fallback = await supabase
          .from("user_profiles")
          .select("user_id, email, display_name, first_name, last_name")
          .in("user_id", userIds);
        profilesData = fallback.data as typeof profilesData;
        profilesError = fallback.error;
      }

      if (profilesError) {
        console.error("Error fetching profiles:", profilesError);
        return;
      }

      // Get current user to add "(You)" indicator
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const parentList = (profilesData || []).map(
        (profile: any, index: number) => {
          // Get name from profile - prefer display_name
          let name = "";
          if (profile.display_name) {
            name = profile.display_name;
          } else if (profile.first_name && profile.last_name) {
            name = `${profile.first_name} ${profile.last_name}`;
          } else if (profile.email) {
            name = profile.email;
          } else {
            name = `Guardian ${index + 1}`;
          }

          // If this is the current user, add "(You)" indicator
          if (user && profile.user_id === user.id) {
            name = `${name} (You)`;
          }

          // A guardian's own colour wins over the positional fallback palette,
          // so two similar-looking parents can be told apart on the calendar.
          const personalColor =
            typeof profile.color === "string" && profile.color.trim()
              ? profile.color.trim()
              : null;

          return {
            id: profile.user_id,
            name: name,
            color:
              personalColor ??
              PARENT_COLOR_FALLBACKS[index % PARENT_COLOR_FALLBACKS.length],
          };
        },
      );

      console.log("Parent list created:", parentList);
      setParents(parentList);
    } catch (error) {
      console.error("Error fetching parents:", error);
    }
  };

  const fetchEvents = async () => {
    try {
      const year = currentMonth.getFullYear();
      const month = currentMonth.getMonth();
      const firstDay = new Date(year, month, 1);
      const lastDay = new Date(year, month + 1, 0, 23, 59, 59, 999);

      const { data, error } = await supabase
        .from("calendar_events")
        .select("*")
        .eq("child_id", resolvedChildId)
        .gte("start_time", firstDay.toISOString())
        .lte("start_time", lastDay.toISOString());

      if (error) {
        console.error("Error fetching events:", error);
        return;
      }

      const loadedEvents = (data || []).map((event) => ({
        ...event,
        activity_name: event.activity_name ?? "",
        child_id: event.child_id ?? "",
        notes: event.notes ?? undefined,
        location: event.location ?? undefined,
      }));
      setEvents(loadedEvents);

      // Re-arm reminders stored in the database (DOP-98) for future events.
      const reminders = await getPersistedReminders();
      for (const event of loadedEvents) {
        if (reminders.events[event.id] === undefined) continue;
        if (new Date(event.start_time).getTime() <= Date.now()) continue;

        await rescheduleEventAlertFromPreference({
          eventId: event.id,
          title: event.activity_name,
          startTimeISO: event.start_time,
          childName: resolvedChildName,
        });
      }
    } catch (error) {
      console.error("Error fetching events:", error);
    }
  };

  const fetchCustodySchedules = async () => {
    try {
      let { data, error } = await supabase
        .from("custody_schedules")
        .select(
          "id, days_of_week, color, user_id, day_time_ranges, week_pattern",
        )
        .eq("child_id", resolvedChildId);

      if (error && isMissingWeekPatternColumnError(error)) {
        const fallback = await supabase
          .from("custody_schedules")
          .select("id, days_of_week, color, user_id, day_time_ranges")
          .eq("child_id", resolvedChildId);
        data = fallback.data as typeof data;
        error = fallback.error;
      }

      if (error) {
        console.error("Error fetching custody schedules:", error);
        return;
      }

      // Map the data to include parent_name for backward compatibility
      const schedulesWithNames =
        data?.map((schedule, index) => ({
          ...schedule,
          parent_name: `Parent ${index + 1}`, // Simple name since we don't have profile table
          day_time_ranges: parseDayTimeRanges(schedule.day_time_ranges),
          week_pattern: (schedule.week_pattern === "odd" ||
          schedule.week_pattern === "even"
            ? schedule.week_pattern
            : "all") as WeekPattern,
        })) || [];

      setCustodySchedules(schedulesWithNames);
    } catch (error) {
      console.error("Error fetching custody schedules:", error);
    }
  };

  const fetchCustodyOverrides = async () => {
    try {
      const year = currentMonth.getFullYear();
      const month = currentMonth.getMonth();
      // The month grid renders up to six weeks, so pull a week of slack on
      // either side to cover the leading/trailing days and day-view swiping.
      const rangeStart = new Date(year, month, 1 - 7);
      const rangeEnd = new Date(year, month + 1, 7);

      const { data, error } = await supabase
        .from("custody_overrides")
        .select(
          "id, child_id, date, assigned_user_id, assigned_label, start_time, end_time, note",
        )
        .eq("child_id", resolvedChildId)
        .gte("date", formatLocalDateKey(rangeStart))
        .lte("date", formatLocalDateKey(rangeEnd));

      if (error) {
        if (isMissingCustodyOverridesTableError(error)) {
          setCustodyOverrides([]);
          setCustodyOverridesUnavailable(true);
          return;
        }
        console.error("Error fetching custody overrides:", error);
        return;
      }

      setCustodyOverridesUnavailable(false);
      setCustodyOverrides((data || []) as CustodyOverride[]);
    } catch (error) {
      console.error("Error fetching custody overrides:", error);
    }
  };

  const fetchCustodyChangeRequests = async () => {
    try {
      const { data, error } = await supabase
        .from("custody_schedule_change_requests")
        .select(
          "id, child_id, requested_by, proposed_schedules, status, created_at",
        )
        .eq("child_id", resolvedChildId)
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (error) {
        if (
          error.message?.includes("custody_schedule_change_requests") ||
          error.message?.includes("schema cache")
        ) {
          setCustodyChangeRequests([]);
          return;
        }
        console.error("Error fetching custody change requests:", error);
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData?.user?.id;

      const rows = (data || []) as any[];
      // The sender sees a "waiting for approval" note instead of nothing at
      // all (DOP-159: "han får ingen förfrågan" was only half the story — the
      // proposer saw no trace of their own proposal either).
      setOwnPendingProposal(rows.some((request) => request.requested_by === currentUserId));

      setCustodyChangeRequests(
        rows
          .filter((request) => request.requested_by !== currentUserId)
          .map((request) => ({
          ...request,
          proposed_schedules:
            request.proposed_schedules &&
            typeof request.proposed_schedules === "object"
              ? request.proposed_schedules
              : {},
          })),
      );
    } catch (error) {
      console.error("Error fetching custody change requests:", error);
    }
  };

  const fetchRecurringActivities = async () => {
    try {
      const { data, error } = await supabase
        .from("recurring_activities")
        .select("*")
        .eq("child_id", resolvedChildId)
        .eq("is_active", true);

      if (error) {
        console.error("Error fetching recurring activities:", error);
        return;
      }

      const activities = (data || []).map((activity) => ({
        ...activity,
        color: activity.color ?? theme.tint,
      }));
      setRecurringActivities(activities);

      if (activities.length === 0) {
        setRecurringExceptions([]);
        return;
      }

      const { data: exceptionRows, error: exceptionError } = await supabase
        .from("recurring_activity_exceptions")
        .select(
          "id, activity_id, occurrence_date, is_cancelled, activity_name, start_time, end_time, location, notes",
        )
        .in(
          "activity_id",
          activities.map((activity) => activity.id),
        );

      if (exceptionError) {
        console.error("Error fetching recurring exceptions:", exceptionError);
      }
      setRecurringExceptions(
        (exceptionRows ?? []) as RecurringActivityException[],
      );

      // Re-arm persisted alerts for the next occurrence that still takes place.
      const exceptions = indexOccurrenceExceptions(exceptionRows);
      const reminders = await getPersistedReminders();
      for (const activity of activities) {
        const minutesBefore = reminders.activities[activity.id];
        if (minutesBefore === undefined) continue;

        const forDate = (date: Date) => resolveOccurrence(activity.id, formatLocalDateKey(date), {
          name: activity.activity_name,
          start: activity.start_time,
          end: activity.end_time,
        }, exceptions);
        const occurrence = nextOccurrence(activity, (date) => forDate(date)?.start ?? null);
        if (!occurrence) {
          await cancelEventAlert(`activity:${activity.id}`);
          continue;
        }

        await scheduleActivityAlert({
          activityId: activity.id,
          title: forDate(occurrence)?.name ?? activity.activity_name,
          startTimeISO: occurrence.toISOString(),
          childName: resolvedChildName,
          minutesBefore,
        });
      }
    } catch (error) {
      console.error("Error fetching recurring activities:", error);
    }
  };

  const getEventsForDate = (date: Date) => {
    const dateStr = formatLocalDateKey(date);

    // Get regular events
    const regularEvents = events.filter((event) => {
      const eventDate = formatLocalDateKey(new Date(event.start_time));
      return eventDate === dateStr;
    });

    // Get recurring activities for this day of week, applying single-date
    // exceptions (renamed, moved or skipped occurrences).
    const recurringEvents = recurringActivities
      .filter((activity) => activityOccursOnDate(activity, date))
      .flatMap((activity) => {
        const exception = recurringExceptions.find(
          (item) =>
            item.activity_id === activity.id &&
            item.occurrence_date === dateStr,
        );

        if (exception?.is_cancelled) return [];

        return [
          {
            id: `recurring-${activity.id}-${dateStr}`,
            start_time: exception?.start_time ?? activity.start_time,
            end_time: exception?.end_time ?? activity.end_time,
            activity_name:
              exception?.activity_name ?? activity.activity_name,
            child_id: resolvedChildId,
            isRecurring: true,
            color: activity.color,
            recurringActivityId: activity.id,
            recurrenceDate: dateStr,
            location: exception?.location ?? activity.location ?? undefined,
            notes: exception?.notes ?? activity.notes ?? undefined,
          },
        ];
      });

    const holiday = getHolidayForDate(date);
    const holidayEvents = holiday
      ? [
          {
            id: `holiday-${dateStr}`,
            start_time: `${dateStr}T00:00:00`,
            end_time: `${dateStr}T23:59:00`,
            activity_name: holiday,
            child_id: resolvedChildId,
            isRecurring: false,
            isHoliday: true,
            color: theme.warning,
          },
        ]
      : [];

    return [
      ...[...regularEvents, ...recurringEvents].map((event) => ({ ...event, color: childColor })),
      ...holidayEvents,
    ];
  };

  const getParentColorForUser = (userId: string | null) =>
    userId ? parents.find((parent) => parent.id === userId)?.color : undefined;

  const getParentNameForUser = (userId: string | null) =>
    (userId ? parents.find((parent) => parent.id === userId)?.name : undefined) ??
    "Guardian";

  const getCustodyOverrideForDate = (date: Date | null) => {
    if (!date) return null;
    const dateKey = formatLocalDateKey(date);
    return (
      custodyOverrides.find((override) => override.date === dateKey) ?? null
    );
  };

  const getCustodyOverrideColor = (override: CustodyOverride) => {
    if (override.assigned_user_id) {
      return (
        getParentColorForUser(override.assigned_user_id) ??
        custodySchedules.find((s) => s.user_id === override.assigned_user_id)
          ?.color ??
        theme.tint
      );
    }
    if (override.assigned_label?.trim()) {
      return CUSTODY_OVERRIDE_THIRD_PARTY_COLOR;
    }
    return CUSTODY_OVERRIDE_NO_ONE_COLOR;
  };

  const getCustodyOverrideAssigneeLabel = (override: CustodyOverride) => {
    if (override.assigned_user_id) {
      return getParentNameForUser(override.assigned_user_id);
    }
    const label = override.assigned_label?.trim();
    if (label) return label;
    return "No one has responsibility";
  };

  const formatCustodyOverrideWindow = (override: CustodyOverride) =>
    override.start_time && override.end_time
      ? `${override.start_time} – ${override.end_time}`
      : "All day";

  type CustodyRange = {
    startMinutes: number;
    endMinutes: number;
    color: string;
    isOverride: boolean;
  };

  // Turns an optional HH:MM window into the day segments it occupies. A missing
  // or empty window covers the whole day; an overnight window is split in two.
  const buildCustodyRanges = (
    startMinutes: number | null,
    endMinutes: number | null,
    color: string,
    isOverride: boolean,
  ): CustodyRange[] => {
    if (
      startMinutes === null ||
      endMinutes === null ||
      startMinutes === endMinutes
    ) {
      return [
        { startMinutes: 0, endMinutes: MINUTES_PER_DAY, color, isOverride },
      ];
    }

    if (endMinutes > startMinutes) {
      return [{ startMinutes, endMinutes, color, isOverride }];
    }

    return [
      { startMinutes: 0, endMinutes, color, isOverride },
      { startMinutes, endMinutes: MINUTES_PER_DAY, color, isOverride },
    ];
  };

  // Removes `cut` from every range, keeping the parts that fall outside it.
  const subtractCustodyRange = (
    ranges: CustodyRange[],
    cut: { startMinutes: number; endMinutes: number },
  ): CustodyRange[] =>
    ranges.flatMap((range) => {
      const overlapStart = Math.max(range.startMinutes, cut.startMinutes);
      const overlapEnd = Math.min(range.endMinutes, cut.endMinutes);
      if (overlapStart >= overlapEnd) return [range];

      const remainder: CustodyRange[] = [];
      if (range.startMinutes < overlapStart) {
        remainder.push({ ...range, endMinutes: overlapStart });
      }
      if (overlapEnd < range.endMinutes) {
        remainder.push({ ...range, startMinutes: overlapEnd });
      }
      return remainder;
    });

  const getRecurringCustodySchedulesForDate = (date: Date) => {
    const dayOfWeek = getDayOfWeekMondayIndex(date);
    const weekPattern = getWeekPatternForDate(date);

    return custodySchedules.filter((schedule) => {
      if (!schedule.days_of_week.includes(dayOfWeek)) return false;
      const scheduleWeekPattern = schedule.week_pattern || "all";
      return (
        scheduleWeekPattern === "all" || scheduleWeekPattern === weekPattern
      );
    });
  };

  const getCustodyRangesForDate = (date: Date): CustodyRange[] => {
    const dayOfWeek = getDayOfWeekMondayIndex(date);

    const recurringRanges = getRecurringCustodySchedulesForDate(date).flatMap(
      (schedule) => {
        const dayRange = (schedule.day_time_ranges || {})[dayOfWeek];
        // The guardian's own colour wins so a colour change takes effect
        // immediately, even before the schedule row is rewritten.
        const color = getParentColorForUser(schedule.user_id) ?? schedule.color;

        return buildCustodyRanges(
          dayRange?.start ? parseMinutes(dayRange.start) : null,
          dayRange?.end ? parseMinutes(dayRange.end) : null,
          color,
          false,
        );
      },
    );

    const override = getCustodyOverrideForDate(date);
    if (!override) return recurringRanges;

    const overrideRanges = buildCustodyRanges(
      override.start_time ? parseMinutes(override.start_time) : null,
      override.end_time ? parseMinutes(override.end_time) : null,
      getCustodyOverrideColor(override),
      true,
    );

    const coversWholeDay =
      overrideRanges.length === 1 &&
      overrideRanges[0].startMinutes === 0 &&
      overrideRanges[0].endMinutes === MINUTES_PER_DAY;

    // An all-day exception replaces the recurring pattern outright. A timed one
    // only replaces the hours it covers, so the rest of the day keeps the
    // regular schedule.
    if (coversWholeDay) return overrideRanges;

    const clippedRecurring = overrideRanges.reduce(
      (ranges, overrideRange) => subtractCustodyRange(ranges, overrideRange),
      recurringRanges,
    );

    return [...clippedRecurring, ...overrideRanges];
  };

  const getCustodyBarSegmentsForDate = (date: Date) =>
    getCustodyRangesForDate(date).map((segment, index) => ({
      id: `${segment.color}-${segment.startMinutes}-${segment.endMinutes}-${index}`,
      leftPercent: (segment.startMinutes / MINUTES_PER_DAY) * 100,
      widthPercent: Math.max(
        1,
        ((segment.endMinutes - segment.startMinutes) / MINUTES_PER_DAY) * 100,
      ),
      color: segment.color,
      isOverride: segment.isOverride,
      rowIndex: index,
    }));

  const buildInitialCustodyDrafts = () => {
    const drafts: Record<string, CustodyDraft> = {};

    parents.forEach((parent) => {
      const existing = custodySchedules.find((s) => s.user_id === parent.id);
      const days = [...(existing?.days_of_week || [])].sort((a, b) => a - b);
      const dayTimeRanges: Record<number, { start: string; end: string }> = {};

      days.forEach((day) => {
        const existingRange = existing?.day_time_ranges?.[day];
        dayTimeRanges[day] = {
          start: existingRange?.start || "00:00",
          end: existingRange?.end || "23:59",
        };
      });

      drafts[parent.id] = {
        days,
        dayTimeRanges,
        weekPattern: existing?.week_pattern || "all",
      };
    });

    return drafts;
  };

  const normalizeCustodyDraftsForComparison = (
    drafts: Record<string, CustodyDraft>,
  ) =>
    parents.reduce(
      (acc, parent) => {
        const draft = drafts[parent.id] || {
          days: [],
          dayTimeRanges: {},
          weekPattern: "all" as WeekPattern,
        };
        const days = [...new Set(draft.days)].sort((a, b) => a - b);

        acc[parent.id] = {
          days,
          dayTimeRanges: days.reduce(
            (ranges, day) => {
              ranges[day] = draft.dayTimeRanges[day] || {
                start: "00:00",
                end: "23:59",
              };
              return ranges;
            },
            {} as Record<number, { start: string; end: string }>,
          ),
          weekPattern:
            draft.weekPattern === "odd" || draft.weekPattern === "even"
              ? draft.weekPattern
              : "all",
        };

        return acc;
      },
      {} as Record<string, CustodyDraft>,
    );

  const hasUnsavedCustodyChanges = () =>
    JSON.stringify(normalizeCustodyDraftsForComparison(custodyDrafts)) !==
    JSON.stringify(
      normalizeCustodyDraftsForComparison(buildInitialCustodyDrafts()),
    );

  const closeCustodyModal = () => {
    if (!hasUnsavedCustodyChanges()) {
      setCustodyModalVisible(false);
      return;
    }

    Alert.alert(
      "Unsaved changes",
      "Do you want to continue editing or save your custody schedule changes?",
      [
        { text: "Continue editing", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => setCustodyModalVisible(false),
        },
        { text: "Save", onPress: saveCustodySchedules },
      ],
    );
  };

  const initializeCustodyDrafts = () => {
    setCustodyDrafts(buildInitialCustodyDrafts());
  };

  useEffect(() => {
    if (!custodyModalVisible) return;
    initializeCustodyDrafts();
  }, [custodyModalVisible, custodySchedules, parents]);

  const updateCustodyDraft = (
    parentId: string,
    updater: (draft: CustodyDraft) => CustodyDraft,
  ) => {
    setCustodyDrafts((prev) => {
      const baseDraft =
        prev[parentId] ||
        ({
          days: [],
          dayTimeRanges: {},
          weekPattern: "all",
        } as CustodyDraft);
      return {
        ...prev,
        [parentId]: updater(baseDraft),
      };
    });
  };

  const toggleCustodyDay = (parentId: string, dayIndex: number) => {
    updateCustodyDraft(parentId, (draft) => {
      const isSelected = draft.days.includes(dayIndex);
      if (isSelected) {
        const nextRanges = { ...draft.dayTimeRanges };
        delete nextRanges[dayIndex];
        return {
          ...draft,
          days: draft.days.filter((d) => d !== dayIndex),
          dayTimeRanges: nextRanges,
        };
      }

      return {
        ...draft,
        days: [...draft.days, dayIndex].sort((a, b) => a - b),
        dayTimeRanges: {
          ...draft.dayTimeRanges,
          [dayIndex]: draft.dayTimeRanges[dayIndex] || {
            start: "00:00",
            end: "23:59",
          },
        },
      };
    });
  };

  const updateDraftTime = (
    parentId: string,
    dayIndex: number,
    field: "start" | "end",
    value: string,
  ) => {
    updateCustodyDraft(parentId, (draft) => {
      const dayRange =
        draft.dayTimeRanges[dayIndex] ||
        ({ start: "00:00", end: "23:59" } as const);
      return {
        ...draft,
        dayTimeRanges: {
          ...draft.dayTimeRanges,
          [dayIndex]: {
            ...dayRange,
            [field]: value,
          },
        },
      };
    });
  };

  const dayLabelForIndex = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(getLocale(), { weekday: "short" }).format(
      new Date(2024, 0, 1 + index),
    ),
  );

  const setDraftWeekPattern = (parentId: string, pattern: WeekPattern) => {
    updateCustodyDraft(parentId, (draft) => ({
      ...draft,
      weekPattern: pattern,
    }));
  };

  const getReadableTextColor = (hexColor: string) => {
    const normalized = hexColor.replace("#", "");
    const fullHex =
      normalized.length === 3
        ? normalized
            .split("")
            .map((c) => c + c)
            .join("")
        : normalized;

    const r = Number.parseInt(fullHex.slice(0, 2), 16);
    const g = Number.parseInt(fullHex.slice(2, 4), 16);
    const b = Number.parseInt(fullHex.slice(4, 6), 16);

    if ([r, g, b].some((value) => Number.isNaN(value))) {
      return "#FFFFFF";
    }

    // Relative luminance approximation to choose readable text on custom colors.
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.6 ? "#1A1A1A" : "#FFFFFF";
  };

  /**
   * One tap for the common "every other week" swap (DOP-153): give both
   * guardians all seven days and put them on opposite ISO weeks.
   */
  const applyAlternatingWeeks = (parentId: string) => {
    const allDays = [0, 1, 2, 3, 4, 5, 6];
    setCustodyDrafts((prev) => {
      const next = { ...prev };
      const twoGuardians = parents.length === 2;

      parents.forEach((parent) => {
        if (parent.id !== parentId && !twoGuardians) return;
        const base =
          next[parent.id] ||
          ({ days: [], dayTimeRanges: {}, weekPattern: "all" } as CustodyDraft);
        const dayTimeRanges: Record<number, { start: string; end: string }> = {};
        allDays.forEach((day) => {
          dayTimeRanges[day] = base.dayTimeRanges[day] || {
            start: "00:00",
            end: "23:59",
          };
        });
        const weekPattern: WeekPattern = twoGuardians
          ? parent.id === parentId
            ? "odd"
            : "even"
          : "odd";

        next[parent.id] = {
          ...base,
          days: allDays,
          dayTimeRanges,
          weekPattern,
        };
      });

      return next;
    });
  };

  const applyCustodyTemplate = (
    parentId: string,
    template: CustodyTemplate,
  ) => {
    const { days: templateDays, range: templateRange } =
      buildCustodyTemplate(template);

    updateCustodyDraft(parentId, (draft) => {
      const dayTimeRanges: Record<number, { start: string; end: string }> = {};
      templateDays.forEach((day) => {
        dayTimeRanges[day] = {
          start: templateRange.start,
          end: templateRange.end,
        };
      });

      return {
        ...draft,
        days: templateDays,
        dayTimeRanges,
      };
    });
  };

  const isValidTimeInput = (value: string) =>
    /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);

  const validateCustodyDrafts = (drafts: Record<string, CustodyDraft>) => {
    for (const parent of parents) {
      const draft = drafts[parent.id] || {
        days: [],
        dayTimeRanges: {},
        weekPattern: "all" as WeekPattern,
      };
      const normalizedDays = [...new Set(draft.days)].sort((a, b) => a - b);

      for (const day of normalizedDays) {
        const range = draft.dayTimeRanges[day];
        if (
          !range ||
          !isValidTimeInput(range.start) ||
          !isValidTimeInput(range.end)
        ) {
          Alert.alert(
            "Invalid time",
            `Use HH:MM format for ${parent.name} on ${dayLabelForIndex[day]}.`,
          );
          return false;
        }
      }
    }

    return true;
  };

  const applyCustodyDrafts = async (drafts: Record<string, CustodyDraft>) => {
    for (const parent of parents) {
      const draft = drafts[parent.id] || {
        days: [],
        dayTimeRanges: {},
        weekPattern: "all" as WeekPattern,
      };
      const normalizedWeekPattern: WeekPattern =
        draft.weekPattern === "odd" || draft.weekPattern === "even"
          ? draft.weekPattern
          : "all";
      const normalizedDays = [...new Set(draft.days)].sort((a, b) => a - b);
      const existingSchedule = custodySchedules.find(
        (s) => s.user_id === parent.id,
      );
      const dayTimeRangesPayload = normalizedDays.reduce(
        (acc, day) => {
          acc[day] = draft.dayTimeRanges[day] || {
            start: "00:00",
            end: "23:59",
          };
          return acc;
        },
        {} as Record<number, { start: string; end: string }>,
      );

      if (normalizedDays.length === 0) {
        if (existingSchedule) {
          const { error } = await supabase
            .from("custody_schedules")
            .delete()
            .eq("id", existingSchedule.id);
          if (error) throw error;
        }
        continue;
      }

      if (existingSchedule) {
        const { error } = await supabase
          .from("custody_schedules")
          .update({
            // Keep the stored colour in sync with the guardian's personal
            // colour so other views reading the schedule row agree with us.
            color: parent.color,
            days_of_week: normalizedDays,
            day_time_ranges: dayTimeRangesPayload,
            week_pattern: normalizedWeekPattern,
          })
          .eq("id", existingSchedule.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("custody_schedules").insert({
          user_id: parent.id,
          child_id: resolvedChildId,
          color: parent.color,
          days_of_week: normalizedDays,
          day_time_ranges: dayTimeRangesPayload,
          week_pattern: normalizedWeekPattern,
        });
        if (error) throw error;
      }
    }
  };

  // The combined calendar and Home summaries cache custody separately from this
  // screen, so refresh them as soon as a schedule actually changes (DOP-153).
  const refreshFamilyViews = () => {
    void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
    void queryClient.invalidateQueries({ queryKey: ["todayFamily"] });
    void queryClient.invalidateQueries({ queryKey: ["upcomingEvents"] });
    void queryClient.invalidateQueries({ queryKey: ["children"] });
  };

  const saveCustodySchedules = async () => {
    try {
      if (!validateCustodyDrafts(custodyDrafts)) return;

      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData?.user?.id;
      if (!currentUserId) {
        Alert.alert(
          "Error",
          "You must be signed in to change custody schedules.",
        );
        return;
      }

      const requiresApproval =
        parents.length > 1 &&
        parents.some((parent) => parent.id !== currentUserId);

      if (requiresApproval) {
        // Replace any proposal I still have pending, so the other guardian
        // only ever sees my latest plan (DOP-164).
        await supabase
          .from("custody_schedule_change_requests")
          .delete()
          .eq("child_id", resolvedChildId)
          .eq("requested_by", currentUserId)
          .eq("status", "pending");

        const { error } = await supabase
          .from("custody_schedule_change_requests")
          .insert({
            child_id: resolvedChildId,
            requested_by: currentUserId,
            proposed_schedules: custodyDrafts as any,
            status: "pending",
          });

        if (error) throw error;

        await fetchCustodyChangeRequests();
        setCustodyModalVisible(false);
        Alert.alert(
          "Proposal sent",
          "The custody schedule change has been sent to the other guardian for approval.",
        );
        return;
      }

      await applyCustodyDrafts(custodyDrafts);
      await fetchCustodySchedules();
      refreshFamilyViews();
      setCustodyModalVisible(false);
    } catch (error) {
      console.error("Error saving custody schedules:", error);
      if (isMissingWeekPatternColumnError(error)) {
        Alert.alert(
          "Database update needed",
          "Run the custody schedule migration SQL first to enable every-other-week settings.",
        );
        return;
      }
      Alert.alert("Error", "Failed to save custody schedule changes.");
    }
  };

  const approveCustodyChangeRequest = async (
    request: CustodyScheduleChangeRequest,
  ) => {
    if (custodyRequestBusy) return;
    setCustodyRequestBusy(true);
    try {
      if (!validateCustodyDrafts(request.proposed_schedules)) return;

      // Apply atomically on the server: one transaction that claims the
      // request and rewrites custody_schedules together, so a failure can
      // never leave a proposal pending with a half-applied schedule (the
      // "approve again and it still doesn't land in the calendar" loop,
      // DOP-164). Falls back to the previous client-side sequence if the
      // function has not been deployed yet.
      const { data: outcome, error: rpcError } = await rpcUntyped<{
        status?: string;
      }>(
        "approve_custody_schedule_change_request",
        { p_request: request.id },
      );

      if (rpcError) {
        const message = rpcError.message ?? "";
        const missingFunction =
          rpcError.code === "PGRS-2" ||
          message.includes("approve_custody_schedule_change_request") ||
          message.includes("schema cache");
        if (!missingFunction) throw rpcError;

        await applyCustodyDrafts(request.proposed_schedules);
        const { error } = await supabase
          .from("custody_schedule_change_requests")
          .update({ status: "approved", reviewed_at: new Date().toISOString() })
          .eq("id", request.id)
          .eq("status", "pending");
        if (error) throw error;
      } else {
        const status = (outcome as { status?: string } | null)?.status;
        if (status === "not_found") {
          // Already reviewed (double tap or the other guardian got there
          // first): resync and say nothing alarming.
          await Promise.all([
            fetchCustodySchedules(),
            fetchCustodyChangeRequests(),
          ]);
          refreshFamilyViews();
          return;
        }
        if (status !== "approved") {
          throw new Error(`approve status ${status ?? "error"}`);
        }
      }

      await Promise.all([fetchCustodySchedules(), fetchCustodyChangeRequests()]);
      refreshFamilyViews();
      Alert.alert("Approved", "The custody schedule has been updated.");
    } catch (error) {
      console.error("Error approving custody change request:", error);
      if (isMissingWeekPatternColumnError(error)) {
        Alert.alert(
          "Database update needed",
          "Run the custody schedule migration SQL first to enable every-other-week settings.",
        );
        return;
      }
      Alert.alert("Error", "Failed to approve custody schedule change.");
    } finally {
      setCustodyRequestBusy(false);
    }
  };

  const rejectCustodyChangeRequest = async (requestId: string) => {
    if (custodyRequestBusy) return;
    setCustodyRequestBusy(true);
    try {
      const { error } = await supabase
        .from("custody_schedule_change_requests")
        .update({ status: "rejected", reviewed_at: new Date().toISOString() })
        .eq("id", requestId)
        .eq("status", "pending");
      if (error) throw error;
      await fetchCustodyChangeRequests();
    } catch (error) {
      console.error("Error rejecting custody change request:", error);
      Alert.alert("Error", "Failed to reject custody schedule change.");
    } finally {
      setCustodyRequestBusy(false);
    }
  };

  const fetchOverrideRequests = async () => {
    try {
      const { data: userData } = await supabase.auth.getUser();
      setCurrentUserId(userData?.user?.id ?? null);
      setOverrideRequests(await fetchPendingOverrideRequests([resolvedChildId]));
    } catch (error) {
      console.error("Error fetching custody override requests:", error);
    }
  };

  const getPendingRequestForDate = (date: Date | null) => {
    if (!date) return null;
    const dateKey = formatLocalDateKey(date);
    return (
      overrideRequests.find(
        (request) => request.date.slice(0, 10) === dateKey,
      ) ?? null
    );
  };

  const approvalNeeded = needsOverrideApproval(parents.length);

  const otherGuardianNames = () =>
    parents
      .filter((parent) => parent.id !== currentUserId)
      .map((parent) => parent.name)
      .join(", ") || "The other guardian";

  const runOverrideRequestAction = async (action: () => Promise<void>) => {
    setOverrideRequestBusy(true);
    try {
      await action();
      await Promise.all([
        fetchCustodyOverrides(),
        fetchOverrideRequests(),
        fetchCustodySchedules(),
      ]);
    } catch (error) {
      console.error("Error updating custody override request:", error);
      Alert.alert(
        "Error",
        error instanceof Error ? error.message : "Failed to update the request.",
      );
    } finally {
      setOverrideRequestBusy(false);
    }
  };

  const openCustodyOverrideModal = () => {
    const date = transitionDate ?? selectedDate;
    if (!date) return;

    if (custodyOverridesUnavailable) {
      Alert.alert(
        "Database update needed",
        "Run supabase/custody_overrides_schema.sql in the Supabase SQL editor to enable one-off day changes.",
      );
      return;
    }

    const existing = getCustodyOverrideForDate(date);

    if (!existing) {
      setOverrideDraft({
        ...EMPTY_OVERRIDE_DRAFT,
        parentId: parents[0]?.id ?? null,
        assignment: parents.length > 0 ? "parent" : "other",
      });
      setOverrideModalVisible(true);
      return;
    }

    const assignment: CustodyOverrideAssignment = existing.assigned_user_id
      ? "parent"
      : existing.assigned_label?.trim()
        ? "other"
        : "none";

    setOverrideDraft({
      assignment,
      parentId: existing.assigned_user_id ?? parents[0]?.id ?? null,
      label: existing.assigned_label ?? "",
      allDay: !existing.start_time || !existing.end_time,
      startTime: existing.start_time || EMPTY_OVERRIDE_DRAFT.startTime,
      endTime: existing.end_time || EMPTY_OVERRIDE_DRAFT.endTime,
      note: existing.note ?? "",
    });
    setOverrideModalVisible(true);
  };

  const updateOverrideDraft = (patch: Partial<CustodyOverrideDraft>) => {
    setOverrideDraft((previous) => ({ ...previous, ...patch }));
  };

  const saveCustodyOverride = async () => {
    const date = transitionDate ?? selectedDate;
    if (!date) return;

    if (overrideDraft.assignment === "parent" && !overrideDraft.parentId) {
      Alert.alert("Pick a guardian", "Choose who has the child on this day.");
      return;
    }

    if (overrideDraft.assignment === "other" && !overrideDraft.label.trim()) {
      Alert.alert(
        "Add a name",
        "Enter who is taking care of the child on this day.",
      );
      return;
    }

    if (
      !overrideDraft.allDay &&
      (!isValidTimeInput(overrideDraft.startTime) ||
        !isValidTimeInput(overrideDraft.endTime))
    ) {
      Alert.alert("Invalid time", "Use HH:MM format for the time window.");
      return;
    }

    setOverrideSaving(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData?.user?.id;
      if (!currentUserId) {
        Alert.alert("Error", "You must be signed in to change a day.");
        return;
      }

      const proposal = {
        child_id: resolvedChildId,
        date: formatLocalDateKey(date),
        assigned_user_id:
          overrideDraft.assignment === "parent" ? overrideDraft.parentId : null,
        assigned_label:
          overrideDraft.assignment === "other"
            ? overrideDraft.label.trim()
            : null,
        start_time: overrideDraft.allDay ? null : overrideDraft.startTime,
        end_time: overrideDraft.allDay ? null : overrideDraft.endTime,
        note: overrideDraft.note.trim() ? overrideDraft.note.trim() : null,
      };

      // With another guardian involved the change is a request they approve
      // (DOP-139); it only takes effect once they do.
      const sendRequest = async () => {
        await createOverrideRequest(
          { ...proposal, is_removal: false },
          currentUserId,
        );
        await fetchOverrideRequests();
        setOverrideModalVisible(false);
        Alert.alert(
          "Request sent",
          `${otherGuardianNames()} needs to approve this change before it takes effect.`,
        );
      };

      if (approvalNeeded) {
        await sendRequest();
        return;
      }

      const { error } = await supabase
        .from("custody_overrides")
        .upsert(
          { ...proposal, created_by: currentUserId },
          { onConflict: "child_id,date" },
        );

      if (error) {
        // 42501: the database knows of another guardian we haven't listed, so
        // direct changes are closed for this child. Ask for approval instead.
        if ((error as { code?: string }).code === "42501") {
          await sendRequest();
          return;
        }
        throw error;
      }

      await fetchCustodyOverrides();
      setOverrideModalVisible(false);
    } catch (error) {
      console.error("Error saving custody override:", error);
      if ((error as { code?: string })?.code === "23505") {
        Alert.alert(
          "Already waiting",
          "A change for this day is already waiting for approval. Decide on it first.",
        );
        return;
      }
      if (isMissingCustodyOverridesTableError(error)) {
        Alert.alert(
          "Database update needed",
          "Run supabase/custody_overrides_schema.sql in the Supabase SQL editor to enable one-off day changes.",
        );
        return;
      }
      Alert.alert("Error", "Failed to save the change for this day.");
    } finally {
      setOverrideSaving(false);
    }
  };

  const removeCustodyOverride = async () => {
    const date = transitionDate ?? selectedDate;
    if (!date) return;

    const existing = getCustodyOverrideForDate(date);
    if (!existing) {
      setOverrideModalVisible(false);
      return;
    }

    try {
      const requestRemoval = async () => {
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData?.user?.id;
        if (!userId) throw new Error("You must be signed in to change a day.");

        await createOverrideRequest(
          {
            child_id: resolvedChildId,
            date: formatLocalDateKey(date),
            is_removal: true,
            assigned_user_id: null,
            assigned_label: null,
            start_time: null,
            end_time: null,
            note: null,
          },
          userId,
        );
        await fetchOverrideRequests();
        setOverrideModalVisible(false);
        Alert.alert(
          "Request sent",
          `${otherGuardianNames()} needs to approve going back to the regular schedule.`,
        );
      };

      if (approvalNeeded) {
        await requestRemoval();
        return;
      }

      const { error } = await supabase
        .from("custody_overrides")
        .delete()
        .eq("id", existing.id);
      if (error) {
        if ((error as { code?: string }).code === "42501") {
          await requestRemoval();
          return;
        }
        throw error;
      }

      await fetchCustodyOverrides();
      setOverrideModalVisible(false);
    } catch (error) {
      console.error("Error removing custody override:", error);
      if ((error as { code?: string })?.code === "23505") {
        Alert.alert(
          "Already waiting",
          "A change for this day is already waiting for approval. Decide on it first.",
        );
        return;
      }
      Alert.alert("Error", "Failed to remove the change for this day.");
    }
  };

  const monthTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const monthFade = useRef(new Animated.Value(1)).current;

  const animateMonthChange = (direction: "prev" | "next") => {
    Animated.timing(monthFade, {
      toValue: 0.35,
      duration: 80,
      useNativeDriver: true,
    }).start(() => {
      navigateMonth(direction);
      Animated.timing(monthFade, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }).start();
    });
  };

  const handleMonthTouchStart = (event: GestureResponderEvent) => {
    monthTouchStartRef.current = {
      x: event.nativeEvent.pageX,
      y: event.nativeEvent.pageY,
    };
  };

  const handleMonthTouchEnd = (event: GestureResponderEvent) => {
    const start = monthTouchStartRef.current;
    monthTouchStartRef.current = null;
    if (!start) return;

    const dx = event.nativeEvent.pageX - start.x;
    const dy = event.nativeEvent.pageY - start.y;

    // Horizontal swipes change month; vertical drags stay with the grid scroll.
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      animateMonthChange(dx < 0 ? "next" : "prev");
    }
  };

  const navigateWeek = (direction: "prev" | "next") => {
    setWeekStart((previous) => {
      const next = new Date(previous);
      next.setDate(next.getDate() + (direction === "next" ? 7 : -7));
      return next;
    });
  };

  const navigateMonth = (direction: "prev" | "next") => {
    const newMonth = new Date(currentMonth);
    if (direction === "prev") {
      newMonth.setMonth(newMonth.getMonth() - 1);
    } else {
      newMonth.setMonth(newMonth.getMonth() + 1);
    }
    setCurrentMonth(newMonth);
  };

  const animateDaySwipe = (swipeDirection: "left" | "right") => {
    if (!selectedDate || isDayTransitioningRef.current) return;

    const dayDirection = swipeDirection === "left" ? "next" : "prev";
    const incomingDate = getShiftedDate(selectedDate, dayDirection);
    const screenWidth = Dimensions.get("window").width;
    const exitToX = swipeDirection === "left" ? -screenWidth : screenWidth;
    const enterFromX = swipeDirection === "left" ? screenWidth : -screenWidth;

    isDayTransitioningRef.current = true;
    setTransitionDate(incomingDate);
    dayContentTranslateX.setValue(0);
    transitionContentTranslateX.setValue(enterFromX);

    Animated.parallel([
      Animated.timing(dayContentTranslateX, {
        toValue: exitToX,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(transitionContentTranslateX, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setSelectedDate(incomingDate);
      setCurrentMonth(incomingDate);
      setTransitionDate(null);
      dayContentTranslateX.setValue(0);
      transitionContentTranslateX.setValue(0);
      isDayTransitioningRef.current = false;
    });
  };

  // Swiping between days must not fire while a sheet is open on top of the
  // day view, otherwise the date changes underneath the open form.
  const isDayViewOverlayOpen = () =>
    editEventModalVisible || overrideModalVisible;

  const handleDayViewPanStateChange = (
    event: PanGestureHandlerStateChangeEvent,
  ) => {
    if (!dayViewModalVisible || !selectedDate) return;
    if (isDayViewOverlayOpen()) return;

    const { state, translationX, translationY, velocityX } = event.nativeEvent;
    if (state !== State.END) return;

    const isHorizontalSwipe =
      Math.abs(translationX) > 35 &&
      Math.abs(translationX) > Math.abs(translationY) * 1.15;
    const isFastHorizontalSwipe =
      Math.abs(velocityX) > 700 &&
      Math.abs(translationX) > Math.abs(translationY);

    if (!isHorizontalSwipe && !isFastHorizontalSwipe) return;

    if (isDayTransitioningRef.current) return;

    // User-requested direction mapping: left -> next day, right -> previous day.
    if (translationX < 0) {
      animateDaySwipe("left");
    } else {
      animateDaySwipe("right");
    }
  };

  const handleDayViewTouchStart = (event: GestureResponderEvent) => {
    const touch = event.nativeEvent.changedTouches[0];
    if (!touch) return;
    touchStartXRef.current = touch.pageX;
    touchStartYRef.current = touch.pageY;
  };

  const handleDayViewTouchEnd = (event: GestureResponderEvent) => {
    if (!dayViewModalVisible || !selectedDate) return;
    if (isDayTransitioningRef.current) return;
    if (isDayViewOverlayOpen()) return;

    const touch = event.nativeEvent.changedTouches[0];
    if (!touch) return;

    const dx = touch.pageX - touchStartXRef.current;
    const dy = touch.pageY - touchStartYRef.current;
    if (Math.abs(dx) < 35 || Math.abs(dx) <= Math.abs(dy) * 1.15) return;

    if (dx < 0) {
      animateDaySwipe("left");
    } else {
      animateDaySwipe("right");
    }
  };

  const handleDayEventPress = (event: CalendarEvent) => {
    if ((event as { isHoliday?: boolean }).isHoliday) {
      Alert.alert(event.activity_name || "Public holiday", "Swedish public holiday.", [
        { text: "OK" },
      ]);
      return;
    }

    if (event.isRecurring || event.id?.toString().startsWith("recurring-")) {
      const activityId = (event as { recurringActivityId?: string })
        .recurringActivityId;
      const dateKey = (event as { recurrenceDate?: string }).recurrenceDate;

      if (!activityId || !dateKey) return;

      Alert.alert(
        event.activity_name || "Recurring activity",
        "This event repeats. Change only this date, or edit the whole series.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Edit series",
            onPress: () =>
              router.push({
                pathname: "/child/activities",
                params: {
                  childId: resolvedChildId,
                  childName: resolvedChildName,
                },
              }),
          },
          {
            text: "This date",
            onPress: () => openOccurrenceEditor(event, activityId, dateKey),
          },
        ],
      );
      return;
    }

    setSelectedEvent(event);
    setEditEventModalVisible(true);
  };

  const openOccurrenceEditor = (
    event: CalendarEvent,
    activityId: string,
    dateKey: string,
  ) => {
    const activity = recurringActivities.find((item) => item.id === activityId);
    const exception = recurringExceptions.find(
      (item) =>
        item.activity_id === activityId && item.occurrence_date === dateKey,
    );

    setOccurrenceDraft({
      activityId,
      date: dateKey,
      name: exception?.activity_name ?? activity?.activity_name ?? event.activity_name ?? "",
      start: (exception?.start_time ?? activity?.start_time ?? "09:00:00").slice(0, 5),
      end: (exception?.end_time ?? activity?.end_time ?? "10:00:00").slice(0, 5),
    });
  };

  const saveOccurrence = async (skip: boolean) => {
    if (!occurrenceDraft) return;

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id;
    if (!userId) return;

    const { error } = await supabase
      .from("recurring_activity_exceptions")
      .upsert(
        {
          activity_id: occurrenceDraft.activityId,
          occurrence_date: occurrenceDraft.date,
          user_id: userId,
          is_cancelled: skip,
          activity_name: skip ? null : occurrenceDraft.name.trim(),
          start_time: skip ? null : `${occurrenceDraft.start}:00`,
          end_time: skip ? null : `${occurrenceDraft.end}:00`,
          location: null,
          notes: null,
        },
        { onConflict: "activity_id,occurrence_date" },
      );

    if (error) {
      console.error("Error saving recurring exception:", error);
      Alert.alert("Couldn't update this date", "Please try again.");
      return;
    }

    refreshOccurrences();
  };

  const refreshOccurrences = () => {
    setOccurrenceDraft(null);
    void fetchRecurringActivities();
    void queryClient.invalidateQueries({ queryKey: ["todayFamily"] });
    void queryClient.invalidateQueries({ queryKey: ["upcomingEvents", resolvedChildId] });
    void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
  };

  const resetOccurrence = async () => {
    if (!occurrenceDraft) return;

    const { error } = await supabase
      .from("recurring_activity_exceptions")
      .delete()
      .eq("activity_id", occurrenceDraft.activityId)
      .eq("occurrence_date", occurrenceDraft.date);

    if (error) {
      Alert.alert("Couldn't reset this date", "Please try again.");
      return;
    }

    refreshOccurrences();
  };

  const resetAddEventForm = () => {
    setNewEventName("");
    setNewEventLocation("");
    setNewEventNotes("");
    setNewEventAllDay(false);
    setNewEventRepeat("none");
    setNewEventAlertMinutes(null);
    setStartTime("09:00");
    setEndTime("10:00");
    setShowMore(false);
  };

  /**
   * Default the event to a one-hour block: when the start moves, keep the end
   * just after it (DOP-167). Caps at 23:59 so the end never rolls into the
   * next day.
   */
  const handleStartTimeChange = (value: string) => {
    setStartTime(value);
    setEndTime(suggestedEnd(value, startTime, endTime));
  };

  const handleDaySlotPress = (date: Date, hour: number) => {
    resetAddEventForm();
    setDayViewModalVisible(false);
    setSelectedDate(date);
    setStartTime(`${String(hour).padStart(2, "0")}:00`);
    setEndTime(
      hour === 23 ? "23:59" : `${String(hour + 1).padStart(2, "0")}:00`,
    );
    setAddEventModalVisible(true);
  };

  const handleEventMove = async (
    event: CalendarEvent,
    deltaMinutes: number,
  ) => {
    if (event.isRecurring || String(event.id).startsWith("recurring-")) return;

    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return;

    start.setMinutes(start.getMinutes() + deltaMinutes);
    end.setMinutes(end.getMinutes() + deltaMinutes);
    const startIso = start.toISOString();
    const endIso = end.toISOString();

    setEvents((previous) =>
      previous.map((item) =>
        item.id === event.id
          ? { ...item, start_time: startIso, end_time: endIso }
          : item,
      ),
    );

    const { error } = await supabase
      .from("calendar_events")
      .update({ start_time: startIso, end_time: endIso })
      .eq("id", event.id);

    if (error) {
      Alert.alert("Couldn't move the event", "Please try again.");
      fetchEvents();
      return;
    }

    await rescheduleEventAlertFromPreference({
      eventId: event.id,
      title: event.activity_name,
      startTimeISO: startIso,
      childName: resolvedChildName,
    });
  };

  const handleImportCalendar = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/calendar", "application/octet-stream", "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets[0]) return;

      const response = await fetch(result.assets[0].uri);
      const text = await response.text();
      const imported = parseIcs(text).slice(0, 300);

      if (imported.length === 0) {
        Alert.alert(
          "Nothing to import",
          "No events with a start date were found in that file.",
        );
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      const userId = userData?.user?.id;
      if (!userId) return;

      Alert.alert(
        "Import calendar?",
        `${imported.length} event${imported.length === 1 ? "" : "s"} will be added to ${resolvedChildName}'s calendar. Recurring entries cover the next ${120} days.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Import",
            onPress: async () => {
              const { error } = await supabase.from("calendar_events").insert(
                imported.map((event) => ({
                  child_id: resolvedChildId,
                  user_id: userId,
                  activity_name: event.name,
                  location: event.location,
                  notes: event.notes,
                  start_time: event.start.toISOString(),
                  end_time: event.end.toISOString(),
                  event_type: "imported",
                })),
              );

              if (error) {
                console.error("ICS import failed:", error);
                Alert.alert("Import failed", "Please try again.");
                return;
              }

              await fetchEvents();
              Alert.alert("Calendar imported", `${imported.length} events added.`);
            },
          },
        ],
      );
    } catch (error) {
      console.error("Could not read the calendar file:", error);
      Alert.alert("Couldn't read that file", "Export an .ics file and try again.");
    }
  };

  const handleAddEvent = async () => {
    if (!selectedDate || !newEventName.trim()) {
      Alert.alert("Error", "Please enter an event name");
      return;
    }

    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user?.id) return;

      // Parse time strings (HH:MM format); all-day events use full-day bounds.
      const [parsedStartHour, parsedStartMinute] = startTime
        .split(":")
        .map(Number);
      const [parsedEndHour, parsedEndMinute] = endTime.split(":").map(Number);

      const startHour = newEventAllDay ? 0 : parsedStartHour;
      const startMinute = newEventAllDay ? 0 : parsedStartMinute;
      const endHour = newEventAllDay ? 23 : parsedEndHour;
      const endMinute = newEventAllDay ? 59 : parsedEndMinute;

      if (!newEventAllDay && endTime <= startTime) {
        Alert.alert(translate("activities.endAfterStart"));
        return;
      }

      let error: { message?: string } | null = null;

      if (newEventRepeat !== "none") {
        const recurringStartTime = `${String(startHour).padStart(2, "0")}:${String(startMinute).padStart(2, "0")}:00`;
        const recurringEndTime = `${String(endHour).padStart(2, "0")}:${String(endMinute).padStart(2, "0")}:00`;
        const schedule = {
          days_of_week: [getDayOfWeekMondayIndex(selectedDate)],
          recurrence: newEventRepeat,
          recurrence_start: formatLocalDateKey(selectedDate),
        };

        const insertResult = await supabase
          .from("recurring_activities")
          .insert({
            child_id: resolvedChildId,
            user_id: userData.user.id,
            activity_name: newEventName,
            ...schedule,
            location: newEventLocation.trim(),
            notes: newEventNotes.trim(),
            start_time: recurringStartTime,
            end_time: recurringEndTime,
            color: childColor,
            is_active: true,
          })
          .select("id, activity_name, start_time")
          .single();
        error = insertResult.error as { message?: string } | null;

        if (!error && insertResult.data?.id) {
          const occurrence = nextOccurrence(
            schedule,
            () => recurringStartTime,
          );

          if (occurrence) {
            await scheduleActivityAlert({
              activityId: insertResult.data.id,
              title: insertResult.data.activity_name || newEventName,
              startTimeISO: occurrence.toISOString(),
              childName: resolvedChildName,
              minutesBefore: newEventAlertMinutes,
            });
          }
        }
      } else {
        const startTimeISO = new Date(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate(),
          startHour,
          startMinute,
        ).toISOString();
        const endTimeISO = new Date(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate(),
          endHour,
          endMinute,
        ).toISOString();

        const insertResult = await supabase
          .from("calendar_events")
          .insert({
            child_id: resolvedChildId,
            user_id: userData.user.id,
            start_time: startTimeISO,
            end_time: endTimeISO,
            event_type: "scheduled",
            activity_name: newEventName,
            location: newEventLocation.trim(),
            notes: newEventNotes.trim(),
          })
          .select("id, start_time, activity_name")
          .single();
        error = insertResult.error as { message?: string } | null;

        if (!error && insertResult.data?.id) {
          await scheduleEventAlert({
            eventId: insertResult.data.id,
            title: insertResult.data.activity_name || newEventName,
            startTimeISO: insertResult.data.start_time || startTimeISO,
            childName: resolvedChildName,
            minutesBefore: newEventAlertMinutes,
          });
        }
      }

      if (error) {
        console.error("Error adding event:", error);
        Alert.alert("Error", "Failed to add event");
        return;
      }

      setAddEventModalVisible(false);
      resetAddEventForm();
      if (params.mode === "add") {
        router.back();
        return;
      }
      if (!dayViewModalVisible) setSelectedDate(null);
      await Promise.all([fetchEvents(), fetchRecurringActivities()]);
    } catch (error) {
      console.error("Error adding event:", error);
      Alert.alert("Error", "Failed to add event");
    }
  };

  const getTimeFromEventValue = (value?: string | null) => {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return normalizeClockTime(formatLocalTimeOfDay(date).substring(0, 5));
  };

  const setSelectedEventTime = (field: "start" | "end", value: string) => {
    setSelectedEvent((previous: CalendarEvent | null) => {
      if (!previous) return previous;
      const key = field === "start" ? "start_time" : "end_time";
      const currentDate = previous[key]
        ? new Date(previous[key])
        : new Date();
      const [hour, minute] = value.split(":").map(Number);
      const nextDate = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        currentDate.getDate(),
        hour,
        minute,
      );
      return { ...previous, [key]: nextDate.toISOString() };
    });
  };

  const closeEditEvent = () => {
    setEditEventModalVisible(false);
    setSelectedEvent(null);
    setEditDateInputText("");
  };

  const shiftEventDate = (value: string, iso: string) => {
    const nextDate = parseLocalDateInput(value);
    const current = new Date(iso);
    if (!nextDate || Number.isNaN(current.getTime())) return iso;

    return new Date(
      nextDate.getFullYear(),
      nextDate.getMonth(),
      nextDate.getDate(),
      current.getHours(),
      current.getMinutes(),
      current.getSeconds(),
    ).toISOString();
  };

  const handleEditEventDateChange = (value: string) => {
    setEditDateInputText(value);
    setSelectedEvent((previous: CalendarEvent | null) =>
      previous
        ? {
            ...previous,
            start_time: shiftEventDate(value, previous.start_time),
            end_time: shiftEventDate(value, previous.end_time),
          }
        : previous,
    );
  };

  const handleDeleteEvent = async () => {
    if (!selectedEvent) return;

    try {
      const { error } = await supabase
        .from("calendar_events")
        .delete()
        .eq("id", selectedEvent.id);
      if (error) throw error;

      await cancelEventAlert(selectedEvent.id);
      closeEditEvent();
      fetchEvents();
    } catch (error) {
      console.error("Error deleting event:", error);
      Alert.alert("Couldn't delete", "Please try again.");
    }
  };

  const handleSaveEditedEvent = async () => {
    if (!selectedEvent) return;
    if (!selectedEvent.activity_name?.trim()) {
      Alert.alert("Name needed", "Give this event a name.");
      return;
    }

    try {
      const { error } = await supabase
        .from("calendar_events")
        .update({
          activity_name: selectedEvent.activity_name.trim(),
          location: selectedEvent.location?.trim() ?? "",
          notes: selectedEvent.notes?.trim() ?? "",
          start_time: selectedEvent.start_time,
          end_time: selectedEvent.end_time,
        })
        .eq("id", selectedEvent.id);
      if (error) throw error;

      await rescheduleEventAlertFromPreference({
        eventId: selectedEvent.id,
        title: selectedEvent.activity_name,
        startTimeISO: selectedEvent.start_time,
        childName: resolvedChildName,
      });

      closeEditEvent();
      fetchEvents();
    } catch (error) {
      console.error("Error updating event:", error);
      Alert.alert("Couldn't save", "Please try again.");
    }
  };

  const renderEditEventOverlay = () => (
    <Sheet
      visible={editEventModalVisible}
      onClose={closeEditEvent}
      title={translate("calendar.editEvent")}
      subtitle={translate("calendar.editEventSubtitle")}
      footer={
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <Button
            label={translate("common.delete")}
            variant="danger"
            style={{ flex: 1 }}
            onPress={handleDeleteEvent}
          />
          <Button
            label={translate("common.save")}
            style={{ flex: 2 }}
            onPress={handleSaveEditedEvent}
          />
        </View>
      }
    >
      <DateField
        label={translate("calendar.date")}
        value={
          editDateInputText ||
          (selectedEvent?.start_time
            ? formatLocalDateInput(new Date(selectedEvent.start_time))
            : "")
        }
        onChange={handleEditEventDateChange}
      />
      <Field
        label={translate("calendar.event")}
        value={selectedEvent?.activity_name ?? ""}
        onChangeText={(text) =>
          setSelectedEvent((previous: CalendarEvent | null) =>
            previous ? { ...previous, activity_name: text } : previous,
          )
        }
        placeholder={translate("calendar.eventName")}
      />
      <Field
        label={translate("calendar.location")}
        value={selectedEvent?.location ?? ""}
        onChangeText={(text) =>
          setSelectedEvent((previous: CalendarEvent | null) =>
            previous ? { ...previous, location: text } : previous,
          )
        }
        placeholder={translate("common.optional")}
      />
      <Field
        label={translate("calendar.notes")}
        value={selectedEvent?.notes ?? ""}
        onChangeText={(text) =>
          setSelectedEvent((previous: CalendarEvent | null) =>
            previous ? { ...previous, notes: text } : previous,
          )
        }
        placeholder={translate("calendar.anythingToRemember")}
        multiline
        style={{ minHeight: 72, textAlignVertical: "top" }}
      />
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <TimeField
            label={translate("activities.starts")}
            value={getTimeFromEventValue(selectedEvent?.start_time) ?? "09:00"}
            onChange={(value) => setSelectedEventTime("start", value)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TimeField
            label={translate("activities.ends")}
            value={getTimeFromEventValue(selectedEvent?.end_time) ?? "17:00"}
            onChange={(value) => setSelectedEventTime("end", value)}
          />
        </View>
      </View>

      {selectedEvent?.id && !String(selectedEvent.id).startsWith("recurring-") ? (
        <Button
          label="Share event link"
          variant="ghost"
          icon="share-outline"
          onPress={() =>
            Share.share({
              message: `${selectedEvent.activity_name || "Event"}: ${eventLink(
                selectedEvent.id,
              )}`,
            })
          }
        />
      ) : null}
    </Sheet>
  );

  const renderDayCustodyBanner = () => {
    const date = transitionDate ?? selectedDate;
    if (!date) return null;

    const override = getCustodyOverrideForDate(date);
    const pendingRequest = getPendingRequestForDate(date);
    const recurringNames = getRecurringCustodySchedulesForDate(date).map(
      (schedule) => getParentNameForUser(schedule.user_id),
    );

    const accentColor = override
      ? getCustodyOverrideColor(override)
      : (getParentColorForUser(
          getRecurringCustodySchedulesForDate(date)[0]?.user_id ?? null,
        ) ?? theme.textLight);

    const summary = override
      ? `${getCustodyOverrideAssigneeLabel(override)} · ${formatCustodyOverrideWindow(override)}`
      : recurringNames.length > 0
        ? recurringNames.join(" · ")
        : "No one is scheduled";

    return (
      <View
        style={[
          styles.dayCustodyBanner,
          { backgroundColor: theme.cardBackground, borderColor: theme.border },
        ]}
      >
        <View style={styles.dayCustodyBannerRow}>
          <View
            style={[
              styles.dayCustodyDot,
              { backgroundColor: accentColor },
              override ? styles.dayCustodyDotOverride : null,
            ]}
          />
          <View style={styles.dayCustodyBannerTextGroup}>
            <Text
              style={[
                styles.dayCustodyBannerLabel,
                { color: isDarkMode ? theme.textSecondary : theme.textLight },
              ]}
            >
              {override ? "One-off change" : "Responsibility"}
            </Text>
            <Text
              style={[styles.dayCustodyBannerValue, { color: theme.text }]}
              numberOfLines={2}
            >
              {summary}
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.dayCustodyOverrideButton,
              { borderColor: theme.tint },
            ]}
            onPress={openCustodyOverrideModal}
            accessibilityRole="button"
            accessibilityLabel={
              override
                ? "Edit this day's change"
                : approvalNeeded
                  ? "Request a change for this day"
                  : "Override this day"
            }
          >
            <Text
              style={[
                styles.dayCustodyOverrideButtonText,
                { color: theme.tint },
              ]}
            >
              {override ? "Edit day" : approvalNeeded ? "Request change" : "Override day"}
            </Text>
          </TouchableOpacity>
        </View>

        {override && override.start_time && override.end_time ? (
          <Text
            style={[
              styles.dayCustodyBannerHint,
              { color: isDarkMode ? theme.textSecondary : theme.textLight },
            ]}
          >
            Outside {override.start_time}–{override.end_time} the regular
            schedule still applies.
          </Text>
        ) : null}

        {override?.note?.trim() ? (
          <View
            style={[
              styles.dayCustodyNote,
              {
                backgroundColor: theme.warningSoft,
                borderColor: theme.warning,
              },
            ]}
          >
            <Text style={[styles.dayCustodyNoteText, { color: theme.text }]}>
              {override.note.trim()}
            </Text>
          </View>
        ) : null}

        {pendingRequest ? (
          <View style={{ marginTop: spacing.sm }}>
            {renderPendingRequestCard(pendingRequest)}
          </View>
        ) : null}
      </View>
    );
  };

  const renderOccurrenceSheet = () => {
    if (!occurrenceDraft) return null;

    const hasException = recurringExceptions.some(
      (item) =>
        item.activity_id === occurrenceDraft.activityId &&
        item.occurrence_date === occurrenceDraft.date,
    );

    return (
      <Sheet
        visible
        onClose={() => setOccurrenceDraft(null)}
        title="This date only"
        subtitle={`Only ${new Date(
          `${occurrenceDraft.date}T12:00:00`,
        ).toLocaleDateString(getLocale(), {
          weekday: "long",
          month: "long",
          day: "numeric",
        })} changes. The rest of the series stays the same.`}
        footer={
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <Button
              label="Skip this day"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => saveOccurrence(true)}
            />
            <Button
              label="Save"
              style={{ flex: 2 }}
              onPress={() => saveOccurrence(false)}
            />
          </View>
        }
      >
        <Field
          label="Name"
          value={occurrenceDraft.name}
          onChangeText={(name) =>
            setOccurrenceDraft((draft) => (draft ? { ...draft, name } : draft))
          }
        />
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <TimeField
              label="From"
              value={occurrenceDraft.start}
              onChange={(start) =>
                setOccurrenceDraft((draft) =>
                  draft ? { ...draft, start } : draft,
                )
              }
            />
          </View>
          <View style={{ flex: 1 }}>
            <TimeField
              label="To"
              value={occurrenceDraft.end}
              onChange={(end) =>
                setOccurrenceDraft((draft) =>
                  draft ? { ...draft, end } : draft,
                )
              }
            />
          </View>
        </View>
        {hasException ? (
          <Button
            label="Reset to the series"
            variant="ghost"
            onPress={resetOccurrence}
          />
        ) : null}
      </Sheet>
    );
  };

  const renderPendingRequestCard = (request: CustodyOverrideRequest) => {
    const mine = request.requested_by === currentUserId;
    return (
      <OverrideRequestCard
        request={request}
        mode={mine ? "outgoing" : "incoming"}
        childName={resolvedChildName}
        requesterName={
          request.requested_by
            ? getParentNameForUser(request.requested_by)
            : "Guardian"
        }
        nameOf={(userId) => parents.find((parent) => parent.id === userId)?.name}
        busy={overrideRequestBusy}
        onApprove={() =>
          runOverrideRequestAction(() =>
            decideOverrideRequest(request.id, "approved"),
          )
        }
        onDecline={() =>
          runOverrideRequestAction(() =>
            decideOverrideRequest(request.id, "rejected"),
          )
        }
        onWithdraw={() =>
          runOverrideRequestAction(() => cancelOverrideRequest(request.id))
        }
      />
    );
  };

  const renderCustodyOverrideOverlay = () => {
    const date = transitionDate ?? selectedDate;
    const existingOverride = getCustodyOverrideForDate(date);
    const pendingRequest = getPendingRequestForDate(date);
    // The other guardian already proposed something for this day: decide on it
    // before sending a competing one.
    const blockedByOtherRequest =
      !!pendingRequest && pendingRequest.requested_by !== currentUserId;

    const assignmentOptions: {
      value: CustodyOverrideAssignment;
      label: string;
    }[] = [
      { value: "parent", label: "A guardian" },
      { value: "other", label: "Someone else" },
      { value: "none", label: "No one" },
    ];

    return (
      <Sheet
        visible={overrideModalVisible}
        onClose={() => setOverrideModalVisible(false)}
        title={approvalNeeded ? "Request a change" : "Change this day"}
        subtitle={
          date
            ? `${date.toLocaleDateString(getLocale(), {
                weekday: "long",
                month: "long",
                day: "numeric",
              })} — a one-off exception that only affects this date.`
            : "A one-off exception that only affects this date."
        }
        footer={
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            {existingOverride ? (
              <Button
                label="Remove"
                variant="danger"
                style={{ flex: 1 }}
                loading={overrideSaving}
                disabled={blockedByOtherRequest}
                onPress={removeCustodyOverride}
              />
            ) : null}
            <Button
              label="Cancel"
              variant="secondary"
              style={{ flex: 1 }}
              disabled={overrideSaving}
              onPress={() => setOverrideModalVisible(false)}
            />
            <Button
              label={approvalNeeded ? "Send request" : "Save"}
              style={{ flex: 2 }}
              loading={overrideSaving}
              disabled={blockedByOtherRequest}
              onPress={saveCustodyOverride}
            />
          </View>
        }
      >
        {approvalNeeded ? (
          <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.md }}>
            {otherGuardianNames()} has to approve this before it takes effect.
          </AppText>
        ) : null}
        {pendingRequest ? (
          <View style={{ marginBottom: spacing.md }}>
            {renderPendingRequestCard(pendingRequest)}
          </View>
        ) : null}
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          Who has the child?
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {assignmentOptions.map((option) => {
            const isActive = overrideDraft.assignment === option.value;
            return (
              <Chip
                key={option.value}
                label={option.label}
                selected={isActive}
                onPress={() => updateOverrideDraft({ assignment: option.value })}
              />
            );
          })}
        </View>

        {overrideDraft.assignment === "parent" ? (
          parents.length === 0 ? (
            <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.md }}>
              No guardians found for this child.
            </AppText>
          ) : (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: spacing.sm,
                marginTop: spacing.md,
              }}
            >
              {parents.map((parent) => (
                <Chip
                  key={parent.id}
                  label={parent.name}
                  color={parent.color}
                  selected={overrideDraft.parentId === parent.id}
                  onPress={() => updateOverrideDraft({ parentId: parent.id })}
                />
              ))}
            </View>
          )
        ) : null}

        {overrideDraft.assignment === "other" ? (
          <View style={{ marginTop: spacing.md }}>
            <Field
              label="Who is it?"
              value={overrideDraft.label}
              onChangeText={(text) => updateOverrideDraft({ label: text })}
              placeholder="e.g. Aunt Lisa"
              containerStyle={{ marginBottom: 0 }}
            />
          </View>
        ) : null}

        {overrideDraft.assignment === "none" ? (
          <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.md }}>
            Neither guardian has the child on this date.
          </AppText>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: spacing.lg,
          }}
        >
          <AppText variant="label" tone="secondary">
            All day
          </AppText>
          <Chip
            label={overrideDraft.allDay ? "On" : "Off"}
            selected={overrideDraft.allDay}
            onPress={() => updateOverrideDraft({ allDay: !overrideDraft.allDay })}
          />
        </View>

        {overrideDraft.allDay ? null : (
          <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.lg }}>
            <View style={{ flex: 1 }}>
              <TimeField
                label="From"
                value={overrideDraft.startTime}
                onChange={(value) => updateOverrideDraft({ startTime: value })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TimeField
                label="To"
                value={overrideDraft.endTime}
                onChange={(value) => updateOverrideDraft({ endTime: value })}
              />
            </View>
          </View>
        )}

        <View style={{ marginTop: spacing.lg }}>
          <Field
            label="Handover note"
            value={overrideDraft.note}
            onChangeText={(text) => updateOverrideDraft({ note: text })}
            placeholder="e.g. If she gets sick at school, Andy picks her up"
            multiline
            style={{ minHeight: 72, textAlignVertical: "top" }}
            containerStyle={{ marginBottom: 0 }}
          />
        </View>
      </Sheet>
    );
  };

  const renderWeekView = () => {
    const weekDays = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(weekStart);
      day.setDate(weekStart.getDate() + index);
      return day;
    });
    const todayKey = formatLocalDateKey(new Date());

    return (
      <ScrollView
        style={styles.calendarScroll}
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: tabBarHeight + 140,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        {weekDays.map((date) => {
          const dayEvents = getEventsForDate(date);
          const override = getCustodyOverrideForDate(date);
          const isToday = formatLocalDateKey(date) === todayKey;

          return (
            <Pressable
              key={formatLocalDateKey(date)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${date.toLocaleDateString(getLocale(), {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}`}
              onPress={() => {
                setSelectedDate(date);
                setDayViewModalVisible(true);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                gap: spacing.md,
                padding: spacing.md,
                marginBottom: spacing.sm,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: isToday ? theme.tint : theme.border,
                backgroundColor: pressed ? theme.primarySoft : theme.cardBackground,
              })}
            >
              <View style={{ width: 48, alignItems: "center" }}>
                <AppText variant="caption" tone="secondary">
                  {date.toLocaleDateString(getLocale(), { weekday: "short" })}
                </AppText>
                <AppText
                  variant="headline"
                  tone={isToday ? "primary" : "default"}
                >
                  {date.getDate()}
                </AppText>
                {override ? (
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      marginTop: 4,
                      backgroundColor: getCustodyOverrideColor(override),
                    }}
                  />
                ) : null}
              </View>

              <View style={{ flex: 1, gap: 4 }}>
                {dayEvents.length === 0 ? (
                  <AppText variant="footnote" tone="muted">
                    Nothing planned
                  </AppText>
                ) : (
                  dayEvents.slice(0, 3).map((event) => {
                    const eventColor = event.color;
                    const time = getTimeFromEventValue(event.start_time);

                    return (
                      <View
                        key={event.id}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <View
                          style={{
                            width: 3,
                            height: 16,
                            borderRadius: 2,
                            backgroundColor: eventColor,
                          }}
                        />
                        <AppText
                          variant="footnote"
                          numberOfLines={1}
                          style={{ flex: 1 }}
                        >
                          {event.activity_name}
                        </AppText>
                        {time ? (
                          <AppText variant="caption" tone="muted">
                            {time}
                          </AppText>
                        ) : null}
                      </View>
                    );
                  })
                )}
                {dayEvents.length > 3 ? (
                  <AppText variant="caption" tone="muted">
                    +{dayEvents.length - 3} more
                  </AppText>
                ) : null}
                {override ? (
                  <AppText variant="caption" tone="secondary" numberOfLines={1}>
                    One-off change · {getCustodyOverrideAssigneeLabel(override)}
                  </AppText>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  };

  const monthNames = Array.from({ length: 12 }, (_, index) =>
    new Date(2000, index, 1).toLocaleDateString(getLocale(), { month: "long" }),
  );

  const dayNames = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(getLocale(), { weekday: "short" }).format(
      new Date(2024, 0, 1 + index),
    ),
  );
  const days = getDaysInMonth(currentMonth);

  if (loading) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: Colors[colorScheme ?? "light"].background },
        ]}
      >
        <View style={styles.loadingContainer}>
          <Text
            style={[
              styles.loadingText,
              { color: Colors[colorScheme ?? "light"].text },
            ]}
          >
            {translate("calendar.loading")}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: Colors[colorScheme ?? "light"].background },
      ]}
    >
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <View style={styles.headerTop}>
          <TouchableOpacity
            onPress={handleCancel}
            style={styles.backButton}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 4 }}>
            <AppText variant="title">{translate("tab.calendar")}</AppText>
            {resolvedChildName ? (
              <AppText variant="footnote" tone="secondary">
                {resolvedChildName}
              </AppText>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={() => {
              setCalendarSearchOpen((open) => !open);
              setCalendarSearchTerm("");
              setCalendarContactHits([]);
            }}
            style={[styles.todayButton, { backgroundColor: theme.primarySoft }]}
            accessibilityRole="button"
            accessibilityLabel={calendarSearchOpen ? "Close calendar search" : "Search the calendar"}
          >
            <Ionicons
              name={calendarSearchOpen ? "close-outline" : "search-outline"}
              size={18}
              color={theme.tint}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setCurrentMonth(new Date());
              setWeekStart(startOfWeek(new Date()));
            }}
            style={[styles.todayButton, { backgroundColor: theme.primarySoft }]}
            accessibilityRole="button"
            accessibilityLabel="Jump to today"
          >
            <Ionicons name="locate-outline" size={15} color={theme.tint} />
            <AppText variant="caption" tone="primary">
              {translate("date.today")}
            </AppText>
          </TouchableOpacity>
        </View>

        <View style={styles.monthControls}>
          <TouchableOpacity
            onPress={() => navigateMonth("prev")}
            hitSlop={8}
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
          >
            <Ionicons name="chevron-back" size={20} color={theme.text} />
          </TouchableOpacity>
          <AppText variant="headline">
            {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
          </AppText>
          <TouchableOpacity
            onPress={() => navigateMonth("next")}
            hitSlop={8}
            style={styles.navButton}
            accessibilityRole="button"
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>

        <View style={{ marginTop: spacing.md }}>
          {/* Month + week cover the shared-calendar use cases. A year view was
              considered for v1 and deliberately left out: the grid would show
              no event detail on a phone and the month view already jumps by
              month. Revisit if usage data asks for it. */}
          <Segmented
            compact
            options={[
              { value: "month", label: translate("calendar.month") },
              { value: "week", label: translate("calendar.week") },
            ]}
            value={calendarMode}
            onChange={(mode) => {
              setCalendarMode(mode);
              if (mode === "week") {
                setWeekStart(startOfWeek(selectedDate ?? new Date()));
              }
            }}
          />
        </View>

        {calendarMode === "week" ? (
          <View style={styles.monthControls}>
            <TouchableOpacity
              onPress={() => navigateWeek("prev")}
              hitSlop={8}
              style={styles.navButton}
              accessibilityRole="button"
              accessibilityLabel="Previous week"
            >
              <Ionicons name="chevron-back" size={20} color={theme.text} />
            </TouchableOpacity>
            <AppText variant="subhead">
              {weekStart.toLocaleDateString(getLocale(), {
                day: "numeric",
                month: "short",
              })}
              {" – "}
              {new Date(
                weekStart.getFullYear(),
                weekStart.getMonth(),
                weekStart.getDate() + 6,
              ).toLocaleDateString(getLocale(), {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </AppText>
            <TouchableOpacity
              onPress={() => navigateWeek("next")}
              hitSlop={8}
              style={styles.navButton}
              accessibilityRole="button"
              accessibilityLabel="Next week"
            >
              <Ionicons name="chevron-forward" size={20} color={theme.text} />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {calendarSearchOpen ? (
        <View
          style={{
            marginHorizontal: spacing.lg,
            marginBottom: spacing.sm,
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
            gap: spacing.sm,
          }}
        >
          <Field
            label=""
            value={calendarSearchTerm}
            onChangeText={runCalendarSearch}
            placeholder="Search events, activities and contacts"
            icon="search-outline"
            autoCapitalize="none"
            autoFocus
            containerStyle={{ marginBottom: 0 }}
          />
          {calendarSearchTerm.trim().length >= 2 ? (
            <View
              style={{
                gap: 2,
                padding: spacing.sm,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: theme.border,
                backgroundColor: theme.background,
              }}
            >
              {events
                .filter((event) =>
                  (event.activity_name ?? "")
                    .toLowerCase()
                    .includes(calendarSearchTerm.trim().toLowerCase()),
                )
                .slice(0, 8)
                .map((event) => (
                  <TouchableOpacity
                    key={event.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to event ${event.activity_name}`}
                    onPress={() => jumpCalendarToDate(new Date(event.start_time))}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: spacing.sm,
                      paddingVertical: 8,
                    }}
                  >
                    <Ionicons name="calendar-outline" size={16} color={theme.tint} />
                    <AppText variant="footnote" style={{ flex: 1 }} numberOfLines={1}>
                      {event.activity_name}
                    </AppText>
                    <AppText variant="caption" tone="secondary">
                      {new Date(event.start_time).toLocaleDateString(getLocale(), {
                        month: "short",
                        day: "numeric",
                      })}
                    </AppText>
                  </TouchableOpacity>
                ))}
              {recurringActivities
                .filter((activity) =>
                  (activity.activity_name ?? "")
                    .toLowerCase()
                    .includes(calendarSearchTerm.trim().toLowerCase()),
                )
                .slice(0, 6)
                .map((activity) => (
                  <TouchableOpacity
                    key={`activity-${activity.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to next ${activity.activity_name}`}
                    onPress={() => {
                      const next = nextOccurrence(
                        activity,
                        () => (activity.start_time ?? "").slice(0, 5),
                      );
                      if (next) jumpCalendarToDate(next);
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: spacing.sm,
                      paddingVertical: 8,
                    }}
                  >
                    <Ionicons name="repeat-outline" size={16} color={theme.tint} />
                    <AppText variant="footnote" style={{ flex: 1 }} numberOfLines={1}>
                      {activity.activity_name}
                    </AppText>
                    <AppText variant="caption" tone="secondary">
                      {translate(activity.recurrence === "monthly" ? "calendar.monthly" : activity.recurrence === "biweekly" ? "calendar.biweekly" : "calendar.everyWeek")}
                    </AppText>
                  </TouchableOpacity>
                ))}
              {calendarContactHits.map((contact) => (
                <TouchableOpacity
                  key={`contact-${contact.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Open contact ${contact.name}`}
                  onPress={() =>
                    router.push({
                      pathname: "/child/contacts",
                      params: {
                        childId: resolvedChildId,
                        childName: resolvedChildName,
                      },
                    })
                  }
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.sm,
                    paddingVertical: 8,
                  }}
                >
                  <Ionicons name="people-outline" size={16} color={theme.tint} />
                  <AppText variant="footnote" style={{ flex: 1 }} numberOfLines={1}>
                    {contact.name}
                  </AppText>
                  <AppText variant="caption" tone="secondary" numberOfLines={1}>
                    {contact.role ?? "Contact"}
                  </AppText>
                </TouchableOpacity>
              ))}
              {(() => {
                const needle = calendarSearchTerm.trim().toLowerCase();
                const hasEventHit = events.some((event) =>
                  (event.activity_name ?? "").toLowerCase().includes(needle),
                );
                const hasActivityHit = recurringActivities.some((activity) =>
                  (activity.activity_name ?? "").toLowerCase().includes(needle),
                );
                return !hasEventHit && !hasActivityHit && calendarContactHits.length === 0 ? (
                  <AppText variant="footnote" tone="secondary" style={{ paddingVertical: 8 }}>
                    No matches.
                  </AppText>
                ) : null;
              })()}
            </View>
          ) : null}
        </View>
      ) : null}

      <ActivityApprovals events={events} series={recurringActivities}
        onApproved={() => { void fetchEvents(); void fetchRecurringActivities(); }} />
      {/* Pending proposals surfaced on the calendar itself, not only deep
          inside the custody modal (DOP-159). */}
      {custodyChangeRequests.length > 0 ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Review a proposed custody schedule change"
          onPress={() => setCustodyModalVisible(true)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            marginHorizontal: spacing.lg,
            marginBottom: spacing.sm,
            padding: spacing.md,
            borderRadius: 12,
            backgroundColor: colors.primarySoft,
            borderWidth: 1,
            borderColor: colors.primary,
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
          }}
        >
          <Ionicons name="clipboard-outline" size={20} color={colors.primary} />
          <AppText variant="footnote" style={{ flex: 1 }}>
            {custodyChangeRequests.length === 1
              ? "A guardian proposed a new custody schedule."
              : `${custodyChangeRequests.length} custody proposals are waiting for you.`}
          </AppText>
          <AppText variant="caption" tone="primary" weight="600">
            Review
          </AppText>
        </TouchableOpacity>
      ) : null}

      {/* Calendar Grid */}
      {calendarMode === "month" ? (
        <>
      <Animated.View
        onTouchStart={handleMonthTouchStart}
        onTouchEnd={handleMonthTouchEnd}
        style={[
          styles.calendarWrapper,
          { opacity: monthFade, maxWidth: 760, width: "100%", alignSelf: "center" },
        ]}
      >
        {/* Day Names */}
        <View
          style={[
            styles.dayNamesRow,
            { borderBottomColor: Colors[colorScheme ?? "light"].border },
          ]}
        >
          {dayNames.map((day) => (
            <View key={day} style={styles.dayNameCell}>
              <Text
                style={[
                  styles.dayNameText,
                  { color: Colors[colorScheme ?? "light"].textSecondary },
                ]}
              >
                {day}
              </Text>
            </View>
          ))}
        </View>

        {/* Calendar Days */}
        <ScrollView
          style={styles.calendarScroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.calendarGrid}>
            {Array.from({ length: 6 }).map((_, weekIndex) => (
              <View key={weekIndex} style={styles.weekRow}>
                {days
                  .slice(weekIndex * 7, (weekIndex + 1) * 7)
                  .map((dayObj, dayIndex) => {
                    const dayEvents = getEventsForDate(dayObj.date);
                    const custodySegments = getCustodyBarSegmentsForDate(
                      dayObj.date,
                    );
                    const dayOverride = getCustodyOverrideForDate(dayObj.date);
                    const isToday =
                      dayObj.date.toDateString() === new Date().toDateString();

                    return (
                      <TouchableOpacity
                        key={`${weekIndex}-${dayIndex}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${dayObj.date.toLocaleDateString(
                          getLocale(),
                          { weekday: "long", month: "long", day: "numeric" },
                        )}, ${
                          dayEvents.length === 1
                            ? translate("calendar.oneEvent")
                            : translate("calendar.eventsCount", {
                                count: `${dayEvents.length}`,
                              })
                        }`}
                        style={[
                          styles.dayCell,
                          {
                            borderColor: Colors[colorScheme ?? "light"].border,
                          },
                          !dayObj.isCurrentMonth && styles.otherMonthDay,
                        ]}
                        onPress={() => {
                          setSelectedDate(dayObj.date);
                          setDayViewModalVisible(true);
                        }}
                      >
                        {/* Custody Bar */}
                        {custodySegments.length > 0 && (
                          <View
                            style={[
                              styles.custodyBarContainer,
                              {
                                height: Math.min(
                                  custodySegments.length *
                                    CUSTODY_BAR_ROW_HEIGHT,
                                  CUSTODY_BAR_MAX_ROWS *
                                    CUSTODY_BAR_ROW_HEIGHT,
                                ),
                              },
                            ]}
                            pointerEvents="none"
                          >
                            {custodySegments.map((segment) => (
                              <View
                                key={segment.id}
                                style={[
                                  styles.custodyBar,
                                  // A one-off exception is drawn as an outlined
                                  // bar so it reads differently from the solid
                                  // bars of the recurring pattern.
                                  segment.isOverride
                                    ? styles.custodyBarOverride
                                    : null,
                                  {
                                    backgroundColor: segment.isOverride
                                      ? `${segment.color}4D`
                                      : segment.color,
                                    borderColor: segment.color,
                                    left: `${segment.leftPercent}%`,
                                    top:
                                      (segment.rowIndex %
                                        CUSTODY_BAR_MAX_ROWS) *
                                      CUSTODY_BAR_ROW_HEIGHT,
                                    width: `${segment.widthPercent}%`,
                                  },
                                ]}
                              />
                            ))}
                          </View>
                        )}

                        {/* One-off exception marker */}
                        {dayOverride ? (
                          <View
                            style={[
                              styles.custodyOverrideMarker,
                              {
                                backgroundColor:
                                  getCustodyOverrideColor(dayOverride),
                                borderColor:
                                  Colors[colorScheme ?? "light"]
                                    .cardBackground,
                              },
                            ]}
                            pointerEvents="none"
                          />
                        ) : null}

                        {/* Date Number */}
                        <View
                          style={[
                            styles.dateNumberContainer,
                            isToday && {
                              backgroundColor:
                                Colors[colorScheme ?? "light"].tint,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.dateNumber,
                              {
                                color: dayObj.isCurrentMonth
                                  ? Colors[colorScheme ?? "light"].text
                                  : Colors[colorScheme ?? "light"].textLight,
                              },
                              isToday && styles.todayText,
                            ]}
                          >
                            {dayObj.date.getDate()}
                          </Text>
                        </View>

                        {/* Events */}
                        <View style={styles.eventsContainer}>
                          {dayEvents.slice(0, 3).map((event) => {
                            const eventColor = event.color;

                            return (
                              <View
                                key={event.id}
                                style={[
                                  styles.eventDot,
                                  { backgroundColor: eventColor },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.eventText,
                                    { color: getReadableTextColor(eventColor) },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {event.activity_name}
                                </Text>
                              </View>
                            );
                          })}
                          {dayEvents.length > 3 && (
                            <Text
                              style={[
                                styles.moreEvents,
                                {
                                  color:
                                    Colors[colorScheme ?? "light"].textLight,
                                },
                              ]}
                            >
                              +{dayEvents.length - 3} more
                            </Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
              </View>
            ))}
          </View>
        </ScrollView>
      </Animated.View>
        </>
      ) : (
        renderWeekView()
      )}

        {/* Floating Action Button */}
        <View style={[styles.fabContainer, { bottom: tabBarHeight + 16 }]}>
          {fabMenuVisible && (
            <View style={styles.fabMenu}>
              <TouchableOpacity
                style={[styles.fabMenuItem, { backgroundColor: theme.cardBackground }]}
                onPress={() => {
                  setFabMenuVisible(false);
                  setSelectedDate(new Date());
                  setAddEventModalVisible(true);
                }}
              >
                <Ionicons name="add-circle-outline" size={20} color={theme.text} />
                <Text style={[styles.fabMenuText, { color: theme.text }]}>
                  {translate("calendar.add")}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.fabMenuItem, { backgroundColor: theme.cardBackground }]}
                onPress={() => {
                  setFabMenuVisible(false);
                  setCustodyModalVisible(true);
                }}
              >
                <Ionicons name="people-outline" size={20} color={theme.text} />
                <Text style={[styles.fabMenuText, { color: theme.text }]}>Custody schedule</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.fabMenuItem, { backgroundColor: theme.cardBackground }]}
                onPress={() => {
                  setFabMenuVisible(false);
                  handleImportCalendar();
                }}
              >
                <Ionicons name="download-outline" size={20} color={theme.text} />
                <Text style={[styles.fabMenuText, { color: theme.text }]}>Import .ics</Text>
              </TouchableOpacity>
            </View>
          )}
          <TouchableOpacity
            style={[styles.fab, { backgroundColor: theme.tint }]}
            onPress={() => setFabMenuVisible(!fabMenuVisible)}
            accessibilityRole="button"
            accessibilityLabel={fabMenuVisible ? "Close actions" : "Add to calendar"}
          >
            <Ionicons name={fabMenuVisible ? "close" : "add"} size={28} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

      {/* Day View Modal */}
      <Modal
        visible={dayViewModalVisible}
        animationType="slide"
        transparent={false}
      >
        <PanGestureHandler
          activeOffsetX={[-20, 20]}
          onHandlerStateChange={handleDayViewPanStateChange}
        >
          <View
            onTouchStart={handleDayViewTouchStart}
            onTouchEnd={handleDayViewTouchEnd}
            style={[
              styles.container,
              { backgroundColor: Colors[colorScheme ?? "light"].background },
            ]}
          >
            <View
              style={[
                styles.dayViewHeader,
                {
                  paddingTop: insets.top + 8,
                  backgroundColor:
                    Colors[colorScheme ?? "light"].cardBackground,
                },
              ]}
            >
              <TouchableOpacity
                style={styles.backButton}
                onPress={() => setDayViewModalVisible(false)}
              >
                <Text
                  style={[
                    styles.backButtonText,
                    { color: Colors[colorScheme ?? "light"].tint },
                  ]}
                >
                  ← Back
                </Text>
              </TouchableOpacity>
              <Text
                style={[
                  styles.dayViewTitle,
                  { color: Colors[colorScheme ?? "light"].text },
                ]}
              >
                {(transitionDate ?? selectedDate)
                  ? (transitionDate ?? selectedDate)?.toLocaleDateString(
                      "en-US",
                      {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      },
                    )
                  : ""}
              </Text>
              <TouchableOpacity
                style={[
                  styles.addEventButton,
                  { backgroundColor: Colors[colorScheme ?? "light"].tint },
                ]}
                onPress={() => {
                  if (isDayTransitioningRef.current) return;
                  setDayViewModalVisible(false);
                  setAddEventModalVisible(true);
                }}
              >
                <Text style={styles.addEventButtonText}>+ Add</Text>
              </TouchableOpacity>
            </View>
            {renderDayCustodyBanner()}
            <View style={styles.dayViewContentViewport}>
              <Animated.View
                style={[
                  styles.dayViewPage,
                  { transform: [{ translateX: dayContentTranslateX }] },
                ]}
              >
                <DayTimeline
                  colorScheme={colorScheme}
                  date={selectedDate}
                  getEventsForDate={getEventsForDate}
                  onEventPress={handleDayEventPress}
                  onSlotPress={handleDaySlotPress}
                  onEventMove={handleEventMove}
                />
              </Animated.View>
              {transitionDate ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.dayViewPage,
                    {
                      transform: [{ translateX: transitionContentTranslateX }],
                    },
                  ]}
                >
                  <DayTimeline
                    colorScheme={colorScheme}
                    date={transitionDate}
                    getEventsForDate={getEventsForDate}
                    onEventPress={handleDayEventPress}
                  />
                </Animated.View>
              ) : null}
            </View>

          </View>
        </PanGestureHandler>
        {renderCustodyOverrideOverlay()}
      </Modal>

      {/* Add Event Modal */}
      <Sheet
        visible={addEventModalVisible}
        doneLabel={translate("common.done")}
        onClose={() => {
          setAddEventModalVisible(false);
          resetAddEventForm();
        }}
        title={translate("calendar.newEvent")}
        subtitle={
          selectedDate
            ? selectedDate.toLocaleDateString(getLocale(), {
                weekday: "long",
                month: "long",
                day: "numeric",
              })
            : undefined
        }
        footer={<Button label={translate("calendar.add")} onPress={handleAddEvent} />}
      >
        <DateField
          label={translate("calendar.date")}
          value={selectedDate ? formatLocalDateInput(selectedDate) : ""}
          onChange={(value) => {
            const parsed = parseLocalDateInput(value);
            if (parsed) setSelectedDate(parsed);
          }}
        />

        <Field
          label={translate("calendar.event")}
          value={newEventName}
          onChangeText={setNewEventName}
          placeholder={translate("calendar.eventPlaceholder")}
          autoCapitalize="sentences"
        />

        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: newEventAllDay }}
          onPress={() => setNewEventAllDay((previous) => !previous)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingVertical: 10,
            marginBottom: 8,
          }}
        >
          <View style={{ flex: 1 }}>
            <AppText variant="callout">{translate("calendar.allDay")}</AppText>
            <AppText variant="caption" tone="secondary">
              {translate("calendar.allDayHint")}
            </AppText>
          </View>
          <View
            style={{
              width: 48,
              height: 28,
              borderRadius: 14,
              padding: 3,
              backgroundColor: newEventAllDay ? theme.primary : theme.lineStrong,
              alignItems: newEventAllDay ? "flex-end" : "flex-start",
            }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: theme.cardBackground,
              }}
            />
          </View>
        </Pressable>

        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {translate("calendar.repeat")}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {([
            { value: "none", label: translate("calendar.once") },
            { value: "weekly", label: translate("calendar.everyWeek") },
            { value: "biweekly", label: translate("calendar.biweekly") },
            { value: "monthly", label: translate("calendar.monthly") },
          ] as const).map((option) => {
            const selected = newEventRepeat === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setNewEventRepeat(option.value)}
                style={{
                  flexBasis: "47%", flexGrow: 1,
                  alignItems: "center",
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: selected ? theme.primary : theme.line,
                  backgroundColor: selected ? theme.primarySoft : theme.surface,
                }}
              >
                <AppText variant="label" tone={selected ? "primary" : "secondary"}>
                  {option.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        {newEventRepeat === "weekly" && selectedDate ? (
          <AppText variant="caption" tone="muted" style={{ marginBottom: 12 }}>
            {translate("calendar.repeatsEvery", {
              day: dayLabelForIndex[getDayOfWeekMondayIndex(selectedDate)],
            })}
          </AppText>
        ) : null}

        {!newEventAllDay ? (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <TimeField
                label={translate("activities.starts")}
                value={startTime}
                onChange={handleStartTimeChange}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TimeField
                label={translate("activities.ends")}
                value={endTime}
                onChange={setEndTime}
              />
            </View>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showMore }}
          onPress={() => setShowMore((previous) => !previous)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingVertical: 10,
            marginTop: 4,
            marginBottom: 8,
          }}
        >
          <AppText variant="callout">{translate("common.moreOptions")}</AppText>
          <Ionicons
            name={showMore ? "chevron-up" : "chevron-down"}
            size={16}
            color={theme.textSecondary}
          />
        </Pressable>

        {showMore ? (
          <>
            <Field
              label={translate("calendar.location")}
              value={newEventLocation}
              onChangeText={setNewEventLocation}
              placeholder={translate("common.optional")}
              autoCapitalize="sentences"
            />
            <Field
              label={translate("calendar.notes")}
              value={newEventNotes}
              onChangeText={setNewEventNotes}
              placeholder={translate("common.optional")}
              multiline
            />
          </>
        ) : null}

        <AppText variant="label" tone="secondary" style={{ marginTop: 16, marginBottom: 6 }}>
          {translate("calendar.reminder")}
        </AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingRight: 12 }}
              style={{ marginBottom: 8 }}
            >
              {EVENT_ALERT_OPTIONS.map((option) => {
                const selected = option.minutesBefore === newEventAlertMinutes;
                return (
                  <Pressable
                    key={option.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setNewEventAlertMinutes(option.minutesBefore)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 9,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: selected ? theme.primary : theme.line,
                      backgroundColor: selected ? theme.primarySoft : theme.surface,
                    }}
                  >
                    <AppText variant="caption" tone={selected ? "primary" : "secondary"}>
                      {formatAlertLabel(option.minutesBefore)}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
      </Sheet>

      {renderOccurrenceSheet()}
      {renderEditEventOverlay()}

      {/* Custody Schedule Modal */}
      <Sheet
        visible={custodyModalVisible}
        onClose={closeCustodyModal}
        title={translate("calendar.custodyTitle")}
        subtitle={
          parents.length === 0
            ? translate("calendar.noGuardians")
            : parents.length > 1
              ? translate("calendar.proposalsInfo")
              : translate("calendar.assignDays")
        }
        footer={
          <Button
            label={
              parents.length > 1
                ? translate("calendar.sendProposal")
                : translate("calendar.saveSchedule")
            }
            onPress={saveCustodySchedules}
          />
        }
      >

            {ownPendingProposal && custodyChangeRequests.length === 0 ? (
              <View
                style={[
                  styles.changeRequestPanel,
                  {
                    backgroundColor: colors.surfaceSunken ?? colors.primarySoft,
                    borderColor: colors.line,
                  },
                ]}
              >
                <Text style={[styles.changeRequestTitle, { color: theme.text }]}>
                  Proposal waiting
                </Text>
                <Text
                  style={[
                    styles.changeRequestText,
                    { color: isDarkMode ? theme.textSecondary : theme.textLight },
                  ]}
                >
                  Your latest custody proposal has been sent and is waiting for
                  the other guardian to approve it.
                </Text>
              </View>
            ) : null}

            {custodyChangeRequests.length > 0 && (
              <View
                style={[
                  styles.changeRequestPanel,
                  {
                    backgroundColor: colors.primarySoft,
                    borderColor: colors.primary,
                  },
                ]}
              >
                <Text style={[styles.changeRequestTitle, { color: theme.text }]}>
                  Pending custody change proposals
                </Text>
                <Text
                  style={[
                    styles.changeRequestText,
                    { color: isDarkMode ? theme.textSecondary : theme.textLight },
                  ]}
                >
                  Review proposed week distribution changes before they are applied.
                </Text>
                {custodyChangeRequests.map((request) => (
                  <View key={request.id} style={styles.changeRequestActions}>
                    <Text style={[styles.changeRequestDate, { color: theme.text }]}>
                      {request.created_at
                        ? new Date(request.created_at).toLocaleDateString()
                        : "New proposal"}
                    </Text>
                    <TouchableOpacity
                      style={[styles.requestActionButton, { backgroundColor: colors.primary }]}
                      onPress={() => approveCustodyChangeRequest(request)}
                    >
                      <Text style={styles.requestActionButtonText}>Approve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.requestActionButton,
                        { backgroundColor: colors.danger },
                      ]}
                      onPress={() => rejectCustodyChangeRequest(request.id)}
                    >
                      <Text style={styles.requestActionButtonText}>Reject</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {parents.length === 0 ? (
              <View style={styles.emptyState}>
                <Text
                  style={[
                    styles.emptyStateText,
                    {
                      color: isDarkMode ? theme.textSecondary : theme.textLight,
                    },
                  ]}
                >
                  Add guardians to this child in the profile settings to manage
                  custody schedules.
                </Text>
              </View>
            ) : (
              <View>
                {parents.map((parent) => {
                  const draft = custodyDrafts[parent.id] || {
                    days: [],
                    dayTimeRanges: {},
                    weekPattern: "all" as WeekPattern,
                  };
                  const selectedDays = draft.days;

                  return (
                    <View
                      key={parent.id}
                      style={[
                        styles.parentSection,
                        {
                          backgroundColor: colors.surfaceSunken,
                          borderColor: colors.line,
                        },
                      ]}
                    >
                      <View style={styles.parentHeader}>
                        <View
                          style={[
                            styles.parentColorDot,
                            { backgroundColor: parent.color },
                          ]}
                        />
                        <Text
                          style={[
                            styles.parentName,
                            { color: Colors[colorScheme ?? "light"].text },
                          ]}
                        >
                          {parent.name}
                        </Text>
                      </View>

                      <View style={styles.weekPatternRow}>
                        {[
                          { value: "all", label: "Every week" },
                          {
                            value: "odd",
                            label: "Every other week · odd",
                          },
                          {
                            value: "even",
                            label: "Every other week · even",
                          },
                        ].map((option) => {
                          const isActive = draft.weekPattern === option.value;
                          return (
                            <TouchableOpacity
                              key={`${parent.id}-${option.value}`}
                              style={[
                                styles.weekPatternChip,
                                {
                                  borderColor: parent.color,
                                  backgroundColor: isActive
                                    ? parent.color
                                    : isDarkMode
                                      ? `${parent.color}22`
                                      : `${parent.color}14`,
                                },
                              ]}
                              onPress={() =>
                                setDraftWeekPattern(
                                  parent.id,
                                  option.value as WeekPattern,
                                )
                              }
                            >
                              <Text
                                style={[
                                  styles.weekPatternChipText,
                                  {
                                    color: isActive
                                      ? getReadableTextColor(parent.color)
                                      : theme.text,
                                  },
                                ]}
                              >
                                {option.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <Text
                        style={[
                          styles.repeatHintText,
                          styles.weekPatternHint,
                          {
                            color: isDarkMode
                              ? theme.textSecondary
                              : theme.textLight,
                          },
                        ]}
                      >
                        {draft.weekPattern === "all"
                          ? "Applies every week."
                          : `Applies on ${draft.weekPattern} ISO week numbers — this week is ${getWeekPatternForDate(new Date())}.`}
                      </Text>

                      <View style={styles.templateRow}>
                        <TouchableOpacity
                          style={[
                            styles.templateChip,
                            {
                              borderColor: parent.color,
                              backgroundColor: isDarkMode
                                ? `${parent.color}33`
                                : `${parent.color}20`,
                            },
                          ]}
                          onPress={() => applyAlternatingWeeks(parent.id)}
                        >
                          <Text
                            style={[
                              styles.templateChipText,
                              { color: isDarkMode ? theme.text : theme.text },
                            ]}
                          >
                            Alternate weeks
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.templateRow}>
                        <TouchableOpacity
                          style={[
                            styles.templateChip,
                            {
                              borderColor: parent.color,
                              backgroundColor: isDarkMode
                                ? `${parent.color}33`
                                : `${parent.color}20`,
                            },
                          ]}
                          onPress={() =>
                            applyCustodyTemplate(parent.id, "weekdays")
                          }
                        >
                          <Text
                            style={[
                              styles.templateChipText,
                              { color: isDarkMode ? theme.text : theme.text },
                            ]}
                          >
                            Weekdays
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.templateChip,
                            {
                              borderColor: parent.color,
                              backgroundColor: isDarkMode
                                ? `${parent.color}33`
                                : `${parent.color}20`,
                            },
                          ]}
                          onPress={() =>
                            applyCustodyTemplate(parent.id, "weekends")
                          }
                        >
                          <Text
                            style={[
                              styles.templateChipText,
                              { color: isDarkMode ? theme.text : theme.text },
                            ]}
                          >
                            Weekends
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.templateChip,
                            {
                              borderColor: parent.color,
                              backgroundColor: isDarkMode
                                ? `${parent.color}33`
                                : `${parent.color}20`,
                            },
                          ]}
                          onPress={() =>
                            applyCustodyTemplate(parent.id, "allDays")
                          }
                        >
                          <Text
                            style={[
                              styles.templateChipText,
                              { color: isDarkMode ? theme.text : theme.text },
                            ]}
                          >
                            All days
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.templateRow}>
                        <TouchableOpacity
                          style={[
                            styles.templateChip,
                            {
                              borderColor: parent.color,
                              backgroundColor: isDarkMode
                                ? `${parent.color}33`
                                : `${parent.color}20`,
                            },
                          ]}
                          onPress={() =>
                            applyCustodyTemplate(parent.id, "schoolMorning")
                          }
                        >
                          <Text
                            style={[
                              styles.templateChipText,
                              { color: isDarkMode ? theme.text : theme.text },
                            ]}
                          >
                            School morning (00-08)
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.templateChip,
                            {
                              borderColor: parent.color,
                              backgroundColor: isDarkMode
                                ? `${parent.color}33`
                                : `${parent.color}20`,
                            },
                          ]}
                          onPress={() =>
                            applyCustodyTemplate(parent.id, "schoolAfter")
                          }
                        >
                          <Text
                            style={[
                              styles.templateChipText,
                              { color: isDarkMode ? theme.text : theme.text },
                            ]}
                          >
                            After school (08-24)
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.daysGrid}>
                        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                          (day, index) => {
                            const isSelected = selectedDays.includes(index);
                            return (
                              <TouchableOpacity
                                key={day}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isSelected }}
                                accessibilityLabel={`${day} with ${parent.name}`}
                                style={[
                                  styles.dayButton,
                                  {
                                    backgroundColor: isSelected
                                      ? parent.color
                                      : theme.inputBackground,
                                    borderColor: parent.color,
                                  },
                                ]}
                                onPress={() =>
                                  toggleCustodyDay(parent.id, index)
                                }
                              >
                                <Text
                                  style={[
                                    styles.dayButtonText,
                                    {
                                      color: isSelected
                                        ? getReadableTextColor(parent.color)
                                        : theme.text,
                                    },
                                  ]}
                                >
                                  {day}
                                </Text>
                              </TouchableOpacity>
                            );
                          },
                        )}
                      </View>

                      {selectedDays.length > 0 && (
                        <View style={styles.dayTimeRangesSection}>
                          <Text
                            style={[
                              styles.dayTimeRangesTitle,
                              { color: theme.text },
                            ]}
                          >
                            Responsibility windows per day
                          </Text>
                          {selectedDays.map((dayIndex) => {
                            const range = draft.dayTimeRanges[dayIndex] || {
                              start: "00:00",
                              end: "23:59",
                            };

                            return (
                              <View
                                key={`${parent.id}-${dayIndex}`}
                                style={{ marginTop: spacing.md }}
                              >
                                <AppText
                                  variant="label"
                                  tone="secondary"
                                  style={{ marginBottom: 6 }}
                                >
                                  {dayLabelForIndex[dayIndex]}
                                </AppText>
                                <View style={{ flexDirection: "row", gap: spacing.md }}>
                                  <View style={{ flex: 1 }}>
                                    <TimeField
                                      label="From"
                                      value={range.start}
                                      onChange={(value) =>
                                        updateDraftTime(
                                          parent.id,
                                          dayIndex,
                                          "start",
                                          value,
                                        )
                                      }
                                    />
                                  </View>
                                  <View style={{ flex: 1 }}>
                                    <TimeField
                                      label="To"
                                      value={range.end}
                                      onChange={(value) =>
                                        updateDraftTime(
                                          parent.id,
                                          dayIndex,
                                          "end",
                                          value,
                                        )
                                      }
                                    />
                                  </View>
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    fontSize: 16,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 6,
    gap: 4,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    fontSize: 15,
    fontWeight: "600",
  },
  todayButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  todayButtonText: {
    fontSize: 12,
    fontWeight: "600",
  },
  monthControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  navButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  navButtonText: {
    fontSize: 24,
    fontWeight: "bold",
    lineHeight: 24,
  },
  monthText: {
    fontSize: 15,
    fontWeight: "600",
    minWidth: 130,
    textAlign: "center",
  },
  calendarWrapper: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 4,
  },
  dayNamesRow: {
    flexDirection: "row",
    paddingVertical: 6,
  },
  dayNameCell: {
    flex: 1,
    alignItems: "center",
  },
  dayNameText: {
    fontSize: 11,
    fontWeight: "600",
  },
  calendarScroll: {
    flex: 1,
  },
  calendarGrid: {
    flex: 1,
  },
  weekRow: {
    flexDirection: "row",
    height: 86,
  },
  dayCell: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    margin: 1,
    padding: 4,
    position: "relative",
    overflow: "hidden",
  },
  otherMonthDay: {
    opacity: 0.35,
  },
  custodyBarContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  custodyBar: {
    position: "absolute",
    top: 0,
    height: 3,
  },
  custodyBarOverride: {
    borderRadius: 2,
    borderWidth: 1,
    height: 4,
  },
  custodyOverrideMarker: {
    position: "absolute",
    top: 5,
    right: 3,
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
  },
  dateNumberContainer: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  dateNumber: {
    fontSize: 13,
    fontWeight: "600",
  },
  todayText: {
    color: "#fff",
  },
  eventsContainer: {
    flex: 1,
    gap: 3,
  },
  eventDot: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    minHeight: 16,
    justifyContent: "center",
  },
  eventText: {
    fontSize: 9.5,
    fontWeight: "600",
  },
  moreEvents: {
    fontSize: 9,
    marginTop: 1,
    paddingLeft: 3,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalContent: {
    width: "85%",
    borderRadius: 12,
    padding: 24,
  },
  editEventModalShell: {
    width: "85%",
    maxHeight: "92%",
    borderRadius: 12,
  },
  editEventModalContent: {
    padding: 24,
  },
  overrideModalShell: {
    width: "88%",
    maxHeight: "92%",
    borderRadius: 12,
  },
  overrideModalContent: {
    padding: 20,
  },
  overrideChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  overrideChip: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  overrideChipText: {
    fontSize: 13,
    fontWeight: "600",
  },
  dayCustodyBanner: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  dayCustodyBannerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dayCustodyDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  dayCustodyDotOverride: {
    borderWidth: 2,
    borderColor: "#00000033",
  },
  dayCustodyBannerTextGroup: {
    flex: 1,
  },
  dayCustodyBannerLabel: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  dayCustodyBannerValue: {
    fontSize: 14,
    fontWeight: "600",
  },
  dayCustodyBannerHint: {
    fontSize: 11,
    marginTop: 6,
  },
  dayCustodyOverrideButton: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  dayCustodyOverrideButtonText: {
    fontSize: 12,
    fontWeight: "700",
  },
  dayCustodyNote: {
    borderWidth: 1,
    borderRadius: 10,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  dayCustodyNoteText: {
    fontSize: 12,
    lineHeight: 17,
  },
  addEventModalContent: {
    width: "100%",
    borderRadius: 12,
    padding: 24,
  },
  addEventModalContentKeyboard: {
    paddingBottom: 24,
  },
  addEventModalShell: {
    width: "85%",
    maxHeight: "92%",
    borderRadius: 12,
    position: "relative",
  },
  modalContentScroll: {
    maxHeight: "100%",
    width: "100%",
  },
  modalContentScrollKeyboardVisible: {
    maxHeight: "100%",
  },
  modalOverlayKeyboardVisible: {
    justifyContent: "center",
    paddingTop: Platform.OS === "ios" ? 44 : 20,
    paddingBottom: Platform.OS === "ios" ? 20 : 20,
  },
  keyboardAccessory: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "flex-end",
  },
  keyboardAccessoryDoneButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  keyboardAccessoryDoneText: {
    fontSize: 17,
    fontWeight: "600",
  },
  allDayToggleRow: {
    marginBottom: 10,
  },
  allDayToggleButton: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  allDayToggleButtonText: {
    fontSize: 14,
    fontWeight: "700",
  },
  allDayHintText: {
    fontSize: 12,
    marginBottom: 12,
  },
  repeatSection: {
    marginBottom: 12,
  },
  repeatOptionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  repeatOptionButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  repeatOptionText: {
    fontSize: 13,
    fontWeight: "700",
  },
  repeatHintText: {
    marginTop: 6,
    fontSize: 12,
  },
  alertDropdownTrigger: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  alertDropdownTriggerText: {
    fontSize: 13,
    fontWeight: "600",
  },
  alertDropdownChevron: {
    fontSize: 12,
    marginLeft: 8,
  },
  alertDropdownList: {
    borderWidth: 1,
    borderRadius: 10,
    marginTop: 8,
    overflow: "hidden",
  },
  alertDropdownItem: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  alertDropdownItemText: {
    fontSize: 13,
    fontWeight: "600",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "600",
    marginBottom: 8,
  },
  modalDate: {
    fontSize: 14,
    marginBottom: 16,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    marginBottom: 12,
  },
  modalMultilineInput: {
    minHeight: 72,
    paddingTop: 12,
  },
  timeInputsRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 20,
  },
  dateFieldContainer: {
    marginBottom: 16,
  },
  timeInputContainer: {
    flex: 1,
  },
  timeWheelContainer: {
    flex: 1,
  },
  timeLabel: {
    fontSize: 14,
    fontWeight: "500",
    marginBottom: 6,
  },
  timeInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    textAlign: "center",
  },
  timeWheelFrame: {
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    height: TIME_WHEEL_ITEM_HEIGHT * TIME_WHEEL_VISIBLE_ITEMS,
    justifyContent: "center",
    overflow: "hidden",
    paddingHorizontal: 10,
    position: "relative",
  },
  timeWheelSelection: {
    borderRadius: 14,
    height: TIME_WHEEL_ITEM_HEIGHT,
    left: 10,
    position: "absolute",
    right: 10,
    top: TIME_WHEEL_VERTICAL_PADDING,
  },
  timeWheelContent: {
    paddingVertical: TIME_WHEEL_VERTICAL_PADDING,
  },
  timeWheelItem: {
    alignItems: "center",
    height: TIME_WHEEL_ITEM_HEIGHT,
    justifyContent: "center",
    minWidth: 48,
  },
  timeWheelItemText: {
    fontSize: 30,
    fontWeight: "500",
  },
  timeWheelSeparator: {
    fontSize: 30,
    fontWeight: "500",
    marginHorizontal: 2,
    zIndex: 1,
  },
  modalButtons: {
    flexDirection: "row",
    gap: 12,
  },
  modalButton: {
    flex: 1,
    padding: 14,
    borderRadius: 8,
    alignItems: "center",
  },
  cancelButton: {
    borderWidth: 1,
  },
  addButton: {},
  modalButtonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  addButtonText: {
    color: "#fff",
  },
  deleteButton: {
    backgroundColor: "#FF3B30",
  },
  // Day View Styles
  dayViewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dayViewTitle: {
    fontSize: 18,
    fontWeight: "600",
    flex: 1,
    textAlign: "center",
  },
  addEventButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addEventButtonText: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 14,
  },
  dayViewContentViewport: {
    flex: 1,
    overflow: "hidden",
    position: "relative",
  },
  dayModalOverlayAbsolute: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
  },
  dayViewPage: {
    ...StyleSheet.absoluteFillObject,
  },
  // FAB Styles
  fabContainer: {
    position: "absolute",
    right: 20,
    alignItems: "flex-end",
  },
  fabMenu: {
    marginBottom: 10,
    gap: 8,
  },
  fabMenuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    shadowColor: "#0E1411",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
    minWidth: 170,
  },
  fabMenuText: {
    fontSize: 14,
    fontWeight: "600",
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#0E1411",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 8,
  },
  fabText: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "300",
    lineHeight: 32,
  },
  // Custody Modal Styles
  custodyModalContent: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    width: "94%",
    maxHeight: "88%",
  },
  custodyModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  custodyBackButton: {
    minWidth: 72,
    paddingVertical: 8,
    paddingRight: 8,
  },
  custodyBackButtonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  custodyModalTitle: {
    flex: 1,
    marginBottom: 0,
    textAlign: "center",
  },
  custodyHeaderSpacer: {
    width: 72,
  },
  custodySubtitle: {
    fontSize: 13,
    marginBottom: 12,
    textAlign: "center",
  },
  parentsContainer: {
    maxHeight: 560,
  },
  changeRequestPanel: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  changeRequestTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 4,
  },
  changeRequestText: {
    fontSize: 12,
    marginBottom: 10,
  },
  changeRequestActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  changeRequestDate: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  requestActionButton: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  requestActionButtonText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },

  parentSection: {
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  parentHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  templateRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 6,
  },
  weekPatternRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  weekPatternChip: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  weekPatternChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  templateChip: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  templateChipText: {
    fontSize: 12,
    fontWeight: "600",
  },
  parentColorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginRight: 8,
  },
  parentName: {
    fontSize: 18,
    fontWeight: "600",
  },
  daysGrid: {
    flexDirection: "row",
    flexWrap: "nowrap",
    gap: 6,
    justifyContent: "space-between",
  },
  dayButton: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 2,
    flex: 1,
    maxWidth: 54,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  dayLetters: {
    alignItems: "center",
    justifyContent: "center",
  },
  dayTimeRangesSection: {
    marginTop: 12,
    gap: 8,
  },
  dayTimeRangesTitle: {
    fontSize: 13,
    fontWeight: "600",
  },
  timeRangeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  timeRangeDayLabel: {
    width: 34,
    fontSize: 12,
    fontWeight: "600",
  },
  timeRangeInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    minWidth: 70,
    textAlign: "center",
    fontSize: 12,
  },
  timeRangeButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minWidth: 70,
    alignItems: "center",
    justifyContent: "center",
  },
  timeRangeButtonText: {
    fontSize: 13,
    fontWeight: "600",
  },
  custodyTimeWheelRow: {
    marginTop: 8,
    marginBottom: 4,
    gap: 8,
  },
  custodyTimeWheelDone: {
    alignSelf: "flex-end",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  custodyTimeWheelDoneText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  weekPatternHint: {
    marginTop: 0,
    marginBottom: 8,
  },
  timeRangeSeparator: {
    fontSize: 12,
    fontWeight: "500",
  },
  dayButtonText: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  emptyState: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyStateText: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  doneButton: {
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 12,
  },
  doneButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});
