import { alertFailed, alertNotSaved } from "@/lib/alertNotSaved";
import { householdProposalOf } from "@/lib/householdProposal";
import { PageTip } from "@/components/PageTip";
import { Colors } from "@/constants/Colors";
import { getLocale, translate } from "@/lib/i18n";
import { linksIn } from "@/lib/links";
import { openLink, openPlace } from "@/lib/openLink";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useSetCancelled } from "@/hooks/useCancelEvent";
import { useChildrenCustody } from "@/hooks/queries/useChildrenCustody";
import { useChildrenGuardians } from "@/hooks/queries/useChildrenGuardians";
import { useChild } from "@/hooks/queries/useChildren";
import { useIsKid } from "@/hooks/queries/useKids";
import { usePastActivities } from "@/hooks/queries/usePastActivities";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { suggestActivities, wasWeekBefore, type PastActivity } from "@/lib/calendar/pastActivities";
import { useQueryClient } from "@tanstack/react-query";
import type { ChildGuardian } from "@/hooks/queries/useChildInvites";
import { useLapsedRequests } from "@/hooks/queries/useLapsedRequests";
import { useFormerPeople } from "@/hooks/queries/useFormerPeople";
import { familyCalendarKey, useFamilyCalendar, type FamilyCalendarData } from "@/hooks/queries/useFamilyCalendar";
import { isOffline } from "@/lib/network";
import { newId, type OutboxTable } from "@/lib/outbox";
import { askAboutWaitingRow } from "@/hooks/queries/useOutbox";
import { useReadText } from "@/hooks/useReadText";
import { ReadAs } from "@/components/ReadAs";
import { getOutbox, saveOrQueue } from "@/lib/outboxStore";
import { notRemoved } from "@/lib/removals";
import { beforeChange, removeWithUndo, undoAdded } from "@/lib/undoable";
import { useColorScheme } from "@/hooks/useColorScheme";
import { useSharedCosts } from "@/hooks/queries/useSharedCosts";
import { useExpenseForm } from "@/components/payments/useExpenseForm";
import { useTodoForm } from "@/components/todos/useTodoForm";
import { isSharedCosts } from "@/lib/sharedCosts";
import { getAddChoices, type AddFormKind } from "./AddChoices";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
} from "react-native";
import {
  PanGestureHandler,
  State,
  type PanGestureHandlerStateChangeEvent,
} from "react-native-gesture-handler";
import {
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
import { shownNames } from "@/lib/names";
import { rpcUntyped, supabase } from "@/lib/supabase";
import { eventLink } from "@/lib/appLinks";
import { breakType, isBreak, namesToPause, pausesActivities } from "@/lib/calendar/breaks";
import { getHolidayForDate } from "@/lib/holidays";
import { parseIcs } from "@/lib/icsImport";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Chip,
  Field,
  formatDateRange,
  HoldButton,
  IconButton,
  ScreenHeader,
  Segmented,
  Sheet,
  showToast,
  TimeField,
  ToastHost,
} from "@/components/ui";
import { spacing } from "@/constants/theme";
import { DateRangeField } from "@/components/calendar/DateRangeField";
import { EventGuests } from "@/components/calendar/EventGuests";
import { EventReminder, ReminderChoices } from "@/components/calendar/EventReminder";
import { ScheduleComparison } from "@/components/calendar/ScheduleComparison";
import { WhoToChange } from "@/components/calendar/EventPeople";
import { useFamilyDays } from "@/hooks/useFamilyDays";
import { ActivityDecision } from "@/components/calendar/ActivityDecision";
import type { ClashCandidate } from "@/lib/calendar/clashes";
import { confirmClashes, fetchClashes } from "@/lib/calendar/clashesApi";
import { CustodyDayTimes } from "@/components/calendar/CustodyDayTimes";
import { CustodyMonth } from "@/components/calendar/CustodyMonth";
import { CustodyPlanEditor } from "@/components/calendar/CustodyPlanEditor";
import { draftRows } from "@/lib/calendar/custodyMonth";
import { toChosen } from "@/lib/scheduleTalk";
import { withDistinctColors } from "@/lib/calendar/guardianColors";
import { DayTimeline } from "@/components/calendar/DayTimeline";
import {
  getHandoverLabel,
  getHandoverText,
  HandoverEditor,
} from "@/components/calendar/HandoverEditor";
import { OverrideRequestCard } from "@/components/calendar/OverrideRequestCard";
import {
  groupOverrideRequests,
  needsOverrideApproval,
  splitOverDays,
} from "@/lib/calendar/custodyRequests";
import { isCancelled } from "@/lib/calendar/cancelled";
import { fetchPausedOccurrences } from "@/lib/calendar/exceptionsApi";
import {
  AlreadyDecidedError,
  cancelOverrideRequests,
  decideOverrideRequests,
  fetchPendingOverrideRequests,
  isWaitingForApproval,
} from "@/lib/calendar/custodyRequestsApi";
import type { RollingPlan } from "@/lib/calendar/custodyRolling";
import {
  getEventOnDay,
  getEventRange,
  getRepeatDays,
  moveEventToRange,
} from "@/lib/calendar/eventDays";
import { withJoinedParents } from "@/lib/calendar/joinedParents";
import { otherParentId, withOtherParent } from "@/lib/startGuide";
import { getCurrentHolders, getCustodySlots, getGivers, NO_ONE_ID, OTHER_PREFIX } from "@/lib/calendar/custodyDay";
import {
  hasOnlyWholeDays,
  rollingToDrafts,
  withHandover,
} from "@/lib/calendar/custodyPlan";
import { plainRolling, readRolling, sameRolling } from "@/lib/calendar/rollingPlan";
import { ScheduleInWords } from "@/components/calendar/ScheduleInWords";
import {
  addHandoverToNote,
  DEFAULT_HANDOVER,
  readHandover,
  sameHandover,
  type HandoverRule,
} from "@/lib/calendar/handover";
import { followSchedule, useHousehold } from "@/hooks/useHousehold";
import { SeriesSheet } from "@/components/calendar/SeriesSheet";
import { useCanRepeatOwn } from "@/hooks/queries/useOwnRepeating";
import { HouseholdNotice } from "@/components/HouseholdNotice";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import type { EventPerson } from "@/lib/calendar/eventsTogether";
import { sharedGuardianIds, toggleChild } from "@/lib/calendar/severalChildren";
import {
  countRangeDays,
  getRangeDates,
  isInRange,
  type OverrideRange,
} from "@/lib/calendar/overrideRange";
import type {
  CalendarEvent,
  CustodyDraft,
  CustodyOverride,
  CustodyOverrideAssignment,
  CustodyOverrideDraft,
  CustodyOverrideRequest,
  CustodySchedule,
  CustodyScheduleChangeRequest,
  DayTimeRanges,
  RecurringActivity,
  WeekPattern,
} from "@/lib/calendar/types";
import {
  activityOccursOnDate, nextOccurrence, suggestedEnd,
  formatLocalDateInput,
  formatLocalDateKey,
  formatLocalTimeOfDay,
  getDayOfWeekMondayIndex,
  getShiftedDate,
  getWeekPatternForDate,
  parseDayTimeRanges,
  parseLocalDateInput,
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
  /** By a break, and not called off by hand. */
  paused?: boolean;
};

/** What the add sheet shows for one of its forms. */
type AddForm = Omit<React.ComponentProps<typeof Sheet>, "visible">;

const BREAK_NAMES = [
  "break.winter",
  "break.easter",
  "break.summer",
  "break.autumn",
  "break.christmas",
  "break.off",
] as const;

/** How long the answer to a schedule proposal stays at the top of the schedule. */
const PROPOSAL_ANSWER_DAYS = 14;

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

const normalizeClockTime = (value: string) => {
  const [rawHour = "0", rawMinute = "0"] = value.split(":");
  const hour = Number.parseInt(rawHour, 10);
  const minute = Number.parseInt(rawMinute, 10);

  return `${formatTimeUnit(Number.isFinite(hour) ? Math.min(Math.max(hour, 0), 23) : 0)}:${formatTimeUnit(
    Number.isFinite(minute) ? Math.min(Math.max(minute, 0), 59) : 0,
  )}`;
};


export type ChildCalendarMode =
  | "add"
  | "day"
  | "event"
  | "override"
  | "custody"
  | "import";

type ChildRef = { id: string; name: string; color?: string | null };

interface ChildCalendarSheetsProps {
  /** May be null for `add` and `override`; the form then asks which child. */
  child: ChildRef | null;
  childOptions: ChildRef[];
  initialDate: Date;
  /** The days already picked in the calendar, when there are several. */
  initialRange?: OverrideRange;
  /** Children picked besides `child`. */
  initialExtraChildIds?: string[];
  /** Your own activity, for no child: only you see it. */
  personal?: boolean;
  /** Whether a new event can be your own. */
  offerPersonal?: boolean;
  /** What to open on mount. Remount with a new `key` to open something else. */
  mode: ChildCalendarMode;
  /** Which of the forms `add` opens with. */
  initialForm?: AddFormKind;
  /** The event to open when `mode` is `event`. */
  event?: CalendarEvent;
  /** Called before going to another page, for a sheet these are shown in. */
  onLeave?: () => void;
  /** From a chat: only events, and what was added is told there. */
  onEventAdded?: (event: AddedEvent) => void;
}

export type AddedEvent = {
  name: string;
  childNames: string;
  range: OverrideRange;
  /** From when to when, unless it is the whole day. */
  times: string | null;
  /** "Every week", when it repeats. */
  repeat: string | null;
  location: string;
};

/**
 * Everything you can do in one child's calendar: the event forms, the day view
 * and the custody schedule. It draws only modals, so it opens on top of the page
 * the user is already looking at and closing it, or saving from it, never
 * navigates.
 */
export function ChildCalendarSheets({
  child: initialChild,
  childOptions,
  initialDate,
  initialRange,
  initialExtraChildIds = [],
  personal: askedPersonal = false,
  offerPersonal = false,
  mode,
  initialForm = "event",
  event: initialEvent,
  onLeave,
  onEventAdded,
}: ChildCalendarSheetsProps) {
  const router = useRouter();
  // Without children there is nobody but you to add anything for.
  const personal = askedPersonal || (offerPersonal && childOptions.length === 0);
  const [target, setTarget] = useState(initialChild);
  const resolvedChildId = target?.id ?? "";
  const resolvedChildName = target?.name.trim() ?? (personal ? translate("custody.you") : "");
  const { data: child } = useChild(resolvedChildId || undefined);
  const childColor = getChildCalendarColor(resolvedChildId, child?.color);
  const queryClient = useQueryClient();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? "light"];
  // `theme` carries both the new tokens and the legacy aliases; expose the new
  // names used by the migrated form-kit sections.
  const colors = theme;
  const insets = useSafeAreaInsets();
  const isDarkMode = (colorScheme ?? "light") === "dark";
  const [currentMonth, setCurrentMonth] = useState(initialDate);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [filledInSchedules, setCustodySchedules] = useState<CustodySchedule[]>(
    [],
  );
  const [recurringActivities, setRecurringActivities] = useState<
    RecurringActivity[]
  >([]);
  // For the alert about a repeating event, which may open before they are loaded.
  const recurringRef = useRef(recurringActivities);
  recurringRef.current = recurringActivities;
  const [recurringExceptions, setRecurringExceptions] = useState<
    RecurringActivityException[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadedChildId, setLoadedChildId] = useState<string | null>(null);
  const overrideReady = !!target && loadedChildId === target.id;
  const [addEventModalVisible, setAddEventModalVisible] = useState(
    mode === "add" && initialForm === "event",
  );
  const [dayVisible, setDayVisible] = useState(mode === "day");
  const [editEventModalVisible, setEditEventModalVisible] = useState(false);
  const [custodyModalVisible, setCustodyModalVisible] = useState(false);
  const [custodyDetailsOpen, setCustodyDetailsOpen] = useState(false);
  /** Set while the schedule goes by turns; it takes the place of the drafts. */
  const [rollingPlan, setRollingPlan] = useState<RollingPlan | null>(null);
  /** Voluntary. Saved with the schedule, and approved with it. */
  const [handoverRule, setHandoverRule] = useState<HandoverRule>(DEFAULT_HANDOVER);
  const [linkedGuardians, setLinkedGuardians] = useState<
    { id: string; name: string; color: string }[]
  >([]);
  // With the name of the other parent in it, as everywhere else.
  const custodySchedules = useMemo(
    () =>
      withJoinedParents(
        filledInSchedules.map((schedule) => ({ ...schedule, child_id: resolvedChildId ?? "" })),
        linkedGuardians.map(({ id }) => ({ child_id: resolvedChildId ?? "", user_id: id })),
      ),
    [filledInSchedules, linkedGuardians, resolvedChildId],
  );
  const savedRanges = custodySchedules.map((schedule) => schedule.day_time_ranges);
  const savedHandover = savedRanges.flatMap((ranges) => ranges?.handover ?? [])[0] ?? null;
  const savedRolling = savedRanges.flatMap((ranges) => ranges?.rolling ?? [])[0] ?? null;
  const [selectedDate, setSelectedDate] = useState<Date | null>(initialDate);
  const [selectedEvent, setSelectedEvent] = useState<any>(null);
  const [occurrenceDraft, setOccurrenceDraft] = useState<{
    activityId: string;
    date: string;
    name: string;
    start: string;
    end: string;
    cancelled: boolean;
  } | null>(null);
  /** Everyone in a series that is being changed, when it is for you as well. */
  const [ownSeries, setOwnSeries] = useState<EventPerson[] | null>(null);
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
  const [suggestionUsed, setSuggestionUsed] = useState(false);
  /** The event form adds days off: whole days, and nothing more to fill in than a name. */
  const [pausing, setPausing] = useState(false);
  const [addingBreak, setAddingBreak] = useState(false);
  const [editMore, setEditMore] = useState(false);
  /** Rows of an event for several people that this change is not for. */
  const [leftOut, setLeftOut] = useState<string[]>([]);
  /** The add form is filled in from another event. */
  const [copying, setCopying] = useState(false);
  /** The days of a copied series, which need not follow each other. */
  const [copiedDays, setCopiedDays] = useState<number[] | null>(null);
  const { data: authUser } = useCurrentUser();
  const formerPeople = useFormerPeople();
  const { days: lapsedDays } = useLapsedRequests(resolvedChildId ? [resolvedChildId] : []);
  // Somebody who has left DoPlan can still have the child on some of the days.
  const parents = useMemo(
    () =>
      linkedGuardians.length === 0
        ? linkedGuardians
        : withDistinctColors(
            [
              ...linkedGuardians,
              ...custodySchedules
                .filter(
                  ({ user_id }) =>
                    formerPeople[user_id] && !linkedGuardians.some(({ id }) => id === user_id),
                )
                .map(({ user_id, color }) => ({ id: user_id, name: formerPeople[user_id], color })),
            ],
            authUser?.id,
            colors.primary,
          ),
    [authUser?.id, colors.primary, custodySchedules, formerPeople, linkedGuardians],
  );
  const joinedParent = parents.find(({ id }) => id !== authUser?.id);
  // The start guide could only say "the other parent". Now they have a name.
  const knownRolling = withOtherParent(savedRolling, joinedParent?.id);
  /** The same questions, whether or not the other parent has joined. */
  const custodyPeople = useMemo(() => {
    if (parents.length !== 1) return parents;
    const name = translate("start.withOther");
    return [
      ...parents,
      {
        id:
          savedRolling?.turns.find(({ guardianId }) => guardianId.startsWith(OTHER_PREFIX))
            ?.guardianId ?? otherParentId(name),
        name,
        short: translate("start.otherShort"),
        color: CUSTODY_OVERRIDE_THIRD_PARTY_COLOR,
      },
    ];
  }, [parents, savedRolling]);
  const [transitionDate, setTransitionDate] = useState<Date | null>(null);
  const [custodyDrafts, setCustodyDrafts] = useState<
    Record<string, CustodyDraft>
  >({});
  const [custodyChangeRequests, setCustodyChangeRequests] = useState<
    CustodyScheduleChangeRequest[]
  >([]);
  const [ownPendingProposal, setOwnPendingProposal] = useState(false);
  /** The proposal I am answering with one of my own. */
  const [counteringId, setCounteringId] = useState<string | null>(null);
  /** The answer to the last schedule I proposed, while it is still news. */
  const [ownProposalAnswer, setOwnProposalAnswer] = useState<{
    approved: boolean;
    date: string;
  } | null>(null);
  const [custodyRequestBusy, setCustodyRequestBusy] = useState(false);
  const [custodyOverrides, setCustodyOverrides] = useState<CustodyOverride[]>(
    [],
  );
  // Day changes waiting for the other guardian (DOP-139).
  const [overrideRequests, setOverrideRequests] = useState<
    CustodyOverrideRequest[]
  >([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const repeating =
    useFamilyCalendar(authUser?.id, undefined, new Date()).data?.recurringActivities ?? [];
  /** A child with an account of their own: they suggest, and guardians decide. */
  const kidHere = useIsKid(initialChild?.id);
  const isKid = kidHere && !personal;
  const { hasCustody } = useHousehold();
  const [overrideRequestBusy, setOverrideRequestBusy] = useState(false);
  const [custodyOverridesUnavailable, setCustodyOverridesUnavailable] =
    useState(false);
  const [overrideModalVisible, setOverrideModalVisible] = useState(
    mode === "override" || (mode === "add" && initialForm === "responsibility"),
  );
  // The days picked in the add form: an event's, or those of a change of
  // responsibility.
  const [overrideRange, setOverrideRange] = useState<OverrideRange>(() => {
    const day = formatLocalDateInput(initialDate ?? new Date());
    return initialRange ?? { from: day, to: day };
  });
  const [overrideDraft, setOverrideDraft] = useState<CustodyOverrideDraft>(
    EMPTY_OVERRIDE_DRAFT,
  );
  const [overrideSaving, setOverrideSaving] = useState(false);

  const dayContentTranslateX = useRef(new Animated.Value(0)).current;
  const transitionContentTranslateX = useRef(new Animated.Value(0)).current;
  const isDayTransitioningRef = useRef(false);
  const touchStartXRef = useRef(0);
  const touchStartYRef = useRef(0);


  useEffect(() => {
    loadData();
  }, [resolvedChildId, currentMonth]);

  // Follow changes made by the other guardian while something is open here
  // (DOP-159, DOP-164, DOP-165).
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
          void fetchRecurringActivities();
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

  // An event brings everything its form needs, so it opens straight away.
  useEffect(() => {
    if (mode === "event" && initialEvent) handleDayEventPress(initialEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fill the day-change form in each time a chosen child's guardians and changes
  // have loaded, before the previous child's choices are drawn again. Coming
  // back to it from the event form leaves what was chosen alone.
  const [overrideFromAdd, setOverrideFromAdd] = useState(mode === "add" && initialForm !== "event");
  const lastForm = useRef<AddFormKind | "edit">("event");
  const overrideFilledFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!overrideModalVisible || !overrideReady) return;
    if (overrideFilledFor.current === resolvedChildId) return;
    openCustodyOverrideModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrideModalVisible, overrideReady]);

  // "Add" offers an event, a change of who is responsible, something to do or a
  // cost, in the same sheet.
  const [todoVisible, setTodoVisible] = useState(mode === "add" && initialForm === "todo");
  const [costVisible, setCostVisible] = useState(mode === "add" && initialForm === "cost");
  const formOpen = addEventModalVisible || overrideModalVisible || todoVisible || costVisible;
  const switchAddForm = (to: AddFormKind) => {
    carryChildren(to);
    setOverrideFromAdd(true);
    setAddEventModalVisible(to === "event");
    setOverrideModalVisible(to === "responsibility");
    setTodoVisible(to === "todo");
    setCostVisible(to === "cost");
  };

  const { canShareCosts } = useSharedCosts(authUser?.id);
  const renderAddChoice = (value: AddFormKind) => (
    <View style={{ marginBottom: spacing.sm }}>
      <Segmented
        fitLabels
        options={getAddChoices(isKid, childOptions.length > 0, hasCustody, canShareCosts).map(({ kind, label }) => ({
          value: kind,
          label: translate(label),
        }))}
        value={value}
        onChange={(next) => {
          if (next !== value) switchAddForm(next);
        }}
      />
    </View>
  );

  // The custody schedule needs the guardians, and the file picker must open only
  // once, so these start after the first load.
  const [initialModeHandled, setInitialModeHandled] = useState(false);
  useEffect(() => {
    // Your own calendar has no child to load first.
    if ((loading && !personal) || initialModeHandled) return;
    setInitialModeHandled(true);
    if (mode === "import") {
      void handleImportCalendar();
    } else if (mode === "custody") {
      if (parents.length > 0) {
        setCustodyModalVisible(true);
      } else {
        Alert.alert(
          translate("calendar.noGuardians"),
          translate("calendar.noGuardiansHint"),
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialModeHandled, loading, mode, parents.length, personal]);

  // The sheet comes up at once, and says so while it loads.
  const custodyLoading = mode === "custody" && !initialModeHandled;

  // What the form showed last, kept on screen (dimmed) while another child
  // loads, so the sheet does not shrink and grow on every choice.
  const lastOverrideView = useRef<{ guardians: typeof parents; approval: string }>({
    guardians: [],
    approval: " ",
  });

  const chooseOverrideChild = (option: ChildRef) => {
    if (option.id === target?.id) return;
    // Drop the previous child's data so it can never end up in this request.
    setLinkedGuardians([]);
    setCustodySchedules([]);
    setCustodyOverrides([]);
    setOverrideRequests([]);
    setTarget({ id: option.id, name: option.name });
  };

  // Several children: an event is saved for each, and a change of
  // responsibility is sent for all of them as one request.
  const [extraChildIds, setExtraChildIds] = useState<string[]>(initialExtraChildIds);
  const [overrideHandover, setOverrideHandover] = useState<HandoverRule>(DEFAULT_HANDOVER);
  const [overrideMore, setOverrideMore] = useState(false);
  const chosenChildIds = target ? [target.id, ...extraChildIds] : [];
  const severalChildren = extraChildIds.length > 0;
  const { data: childrenGuardians } = useChildrenGuardians(
    severalChildren ? chosenChildIds : [],
  );
  const sharedIds =
    severalChildren && childrenGuardians
      ? sharedGuardianIds(
          chosenChildIds.map((id) => (childrenGuardians[id] ?? []).map((item) => item.id)),
        )
      : null;
  const sharedKey = sharedIds?.join() ?? null;
  // An event can be for yourself as well, or for nobody else.
  const [forMe, setForMe] = useState(personal);
  const onlyMe = forMe && !target;
  const canRepeatOwn = useCanRepeatOwn(authUser?.id);
  const reading = useReadText({
    values: {
      range: overrideRange,
      allDay: newEventAllDay,
      start: startTime,
      end: endTime,
      repeat: newEventRepeat,
    },
    apply: (read, before) => {
      setOverrideRange(read?.days ?? before.range);
      setCopiedDays(null);
      setNewEventRepeat(read?.repeat ?? before.repeat);
      setNewEventAllDay(read?.start ? false : before.allDay);
      setStartTime(read?.start ?? before.start);
      setEndTime(
        read?.start
          ? read.end ?? suggestedEnd(read.start, before.start, before.end)
          : before.end,
      );
    },
    repeats: !onlyMe || canRepeatOwn,
  });
  const toggleMe = () => {
    setForMe((previous) => !previous);
    if (!target && !canRepeatOwn) setNewEventRepeat("none");
  };
  const todoForm = useTodoForm({
    childOptions,
    initialChildIds: [
      ...(initialChild ? [initialChild.id] : []),
      ...initialExtraChildIds,
      ...(personal ? [PERSONAL_ID] : []),
    ],
    offerPersonal,
    initialDue: initialRange?.to ?? formatLocalDateKey(initialDate),
    initialStart: initialRange?.from,
    onDone: () => setTodoVisible(false),
  });
  const costForm = useExpenseForm({
    userId: authUser?.id ?? "",
    initialChildIds: [...(initialChild ? [initialChild.id] : []), ...initialExtraChildIds],
    initialDate: initialRange?.from ?? formatLocalDateKey(initialDate),
    onClose: () => setCostVisible(false),
  });

  const toggleChosenChild = (option: ChildRef) => {
    const [first, ...others] = toggleChild(chosenChildIds, option.id);
    if (!first) {
      clearChildren();
      return;
    }
    setExtraChildIds(others);
    const next = childOptions.find((item) => item.id === first);
    if (next) chooseOverrideChild(next);
  };
  /** Back to before any child was chosen. */
  const clearChildren = () => {
    setExtraChildIds([]);
    setLinkedGuardians([]);
    setCustodySchedules([]);
    setCustodyOverrides([]);
    setOverrideRequests([]);
    setLoadedChildId(null);
    setTarget(null);
    if (forMe && !canRepeatOwn) setNewEventRepeat("none");
  };
  /** Who it is for goes along to the next form, so that it is chosen only once. */
  const carryChildren = (to: AddFormKind) => {
    let ids = chosenChildIds;
    let mine = forMe;
    if (todoVisible) {
      ids = todoForm.childIds.filter((id) => id !== PERSONAL_ID);
      mine = todoForm.childIds.includes(PERSONAL_ID);
    } else if (costVisible) {
      // A cost is never for yourself, and may be without a child.
      const chosen = costForm.chosenChildIds?.filter((id) => !isSharedCosts(id));
      if (chosen?.length) ids = chosen;
    }
    ids = ids.filter((id) => childOptions.some((option) => option.id === id));

    // The event and who is responsible hold the same choice, so it is kept there.
    if (ids.join() !== chosenChildIds.join()) {
      const first = childOptions.find(({ id }) => id === ids[0]);
      if (first) {
        setExtraChildIds(ids.slice(1));
        chooseOverrideChild(first);
      } else {
        clearChildren();
      }
    }
    setForMe(mine);
    if (mine && ids.length === 0 && !canRepeatOwn) setNewEventRepeat("none");
    if (to === "todo") todoForm.setChildIds([...ids, ...(mine && offerPersonal ? [PERSONAL_ID] : [])]);
    if (to === "cost" && !costForm.chosenChildIds?.some(isSharedCosts)) {
      costForm.setChosenChildIds(ids.length > 0 ? ids : null);
    }
  };
  // Only an event can be for you: responsibility is about the children.
  const offersMe = addEventModalVisible && offerPersonal;
  const everyoneChosen =
    childOptions.every(({ id }) => chosenChildIds.includes(id)) && (!offersMe || forMe);
  /** Everyone at once, or nobody. */
  const toggleEveryone = () => {
    if (offersMe) setForMe(!everyoneChosen);
    if (everyoneChosen) {
      clearChildren();
      return;
    }
    const first = target ?? childOptions[0];
    setExtraChildIds(childOptions.map(({ id }) => id).filter((id) => id !== first.id));
    chooseOverrideChild(first);
  };
  // Closed for good, not switched: nothing half-written is left for next time.
  useEffect(() => {
    if (formOpen) return;
    overrideFilledFor.current = null;
    setExtraChildIds([]);
    setOverrideHandover(DEFAULT_HANDOVER);
    setOverrideMore(false);
    if (!overrideFromAdd) return;
    setOverrideFromAdd(false);
    resetAddEventForm();
    costForm.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen, overrideFromAdd]);
  // The day view goes on showing the child it was opened for. One load at a
  // time, so a slow one cannot overwrite the next.
  useEffect(() => {
    if (formOpen || mode !== "day" || !initialChild || (target && !overrideReady)) return;
    chooseOverrideChild(initialChild);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen, overrideReady]);
  // Who has the children on these days as it is. Whoever has them all, all of
  // the time, has nothing to take over.
  const { data: custodyNow } = useChildrenCustody(
    chosenChildIds,
    overrideRange,
    overrideModalVisible,
  );
  const holdersNow = custodyNow
    ? chosenChildIds.map((id) => ({
        childId: id,
        ...getCurrentHolders(
          id,
          getRangeDates(overrideRange),
          custodyNow.schedules,
          custodyNow.overrides,
        ),
      }))
    : null;
  const soleHolder =
    holdersNow?.length && holdersNow.every((item) => item.sole === holdersNow[0].sole)
      ? holdersNow[0].sole
      : null;
  useEffect(() => {
    if (!soleHolder) return;
    setOverrideDraft((previous) =>
      previous.parentId === soleHolder ? { ...previous, parentId: null } : previous,
    );
  }, [soleHolder, overrideReady]);
  // Never leave someone chosen who is not a guardian of every child.
  useEffect(() => {
    if (sharedKey === null) return;
    const ids = sharedKey.split(",").filter(Boolean);
    setOverrideDraft((previous) =>
      previous.parentId && ids.includes(previous.parentId)
        ? previous
        : { ...previous, parentId: null },
    );
  }, [sharedKey, overrideReady]);

  const loadData = async () => {
    if (!resolvedChildId) return;
    if (isOffline()) {
      await showSavedCalendar();
      setLoading(false);
      setLoadedChildId(resolvedChildId);
      return;
    }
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
    setLoadedChildId(resolvedChildId);
  };

  /** Without internet: what the calendar underneath has stored on the phone. */
  const showSavedCalendar = async () => {
    const { data } = await supabase.auth.getUser();
    const userId = data.user?.id;
    setCurrentUserId(userId ?? null);
    const saved =
      queryClient.getQueryData<FamilyCalendarData>(
        familyCalendarKey(userId, resolvedChildId, currentMonth),
      ) ??
      queryClient.getQueryData<FamilyCalendarData>(
        familyCalendarKey(userId, undefined, currentMonth),
      );
    const ofChild = <T extends { child_id: string }>(rows: readonly T[] = []) =>
      rows.filter((row) => row.child_id === resolvedChildId);

    const waiting = (table: OutboxTable) =>
      getOutbox()
        .filter((item) => item.table === table)
        .flatMap((item) => item.rows)
        .filter((row) => row.child_id === resolvedChildId);

    setEvents([
      ...ofChild(saved?.events).map((event) => ({
        ...event,
        notes: event.notes ?? undefined,
        location: event.location ?? undefined,
      })),
      ...(waiting("calendar_events") as unknown as CalendarEvent[]),
    ]);
    setRecurringActivities([
      ...(ofChild(saved?.recurringActivities).map((activity) => ({
        ...activity,
        color: activity.color ?? theme.tint,
      })) as RecurringActivity[]),
      ...(waiting("recurring_activities") as unknown as RecurringActivity[]),
    ]);
    setRecurringExceptions((saved?.exceptions ?? []) as RecurringActivityException[]);
    setCustodyOverrides(ofChild(saved?.overrides));
    setCustodySchedules(
      ofChild(saved?.custodySchedules).map((schedule, index) => ({
        ...schedule,
        parent_name: `Parent ${index + 1}`,
      })),
    );
    const guardians = queryClient
      .getQueriesData<Record<string, ChildGuardian[]>>({ queryKey: ["childGuardians"] })
      .map(([, byChild]) => byChild?.[resolvedChildId])
      .find((list) => list?.length);
    setLinkedGuardians(withDistinctColors(
      (guardians ?? []).map((guardian, index) => {
        const name =
          guardian.name || translate("custody.guardianNumber", { number: `${index + 1}` });
        return {
          id: guardian.userId,
          name: guardian.userId === userId ? translate("custody.nameYou", { name }) : name,
          color: guardian.color || PARENT_COLOR_FALLBACKS[index % PARENT_COLOR_FALLBACKS.length],
        };
      }),
      userId,
      colors.primary,
    ));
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
          .select("*")
          .eq("child_id", resolvedChildId);

      if (userChildrenError) {
        console.error("Error fetching user_children:", userChildrenError);
        return;
      }

      if (!userChildrenData || userChildrenData.length === 0) {
        console.log("No parents found for child:", resolvedChildId);
        setLinkedGuardians([]);
        return;
      }

      // Get the user IDs
      // Those who can have the child: not a child with an account of their own.
      const userIds = userChildrenData
        .filter(({ role }) => role !== "child")
        .map((uc) => uc.user_id);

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

      const names = shownNames(profilesData ?? []);
      const parentList = (profilesData || []).map(
        (profile: any, index: number) => {
          let name =
            names.get(profile.user_id) ||
            translate("custody.guardianNumber", { number: `${index + 1}` });

          // If this is the current user, add "(You)" indicator
          if (user && profile.user_id === user.id) {
            name = translate("custody.nameYou", { name });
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

      setLinkedGuardians(withDistinctColors(parentList, user?.id, colors.primary));
    } catch (error) {
      console.error("Error fetching parents:", error);
    }
  };

  const fetchEvents = async () => {
    // What is your own belongs to no child: there is nothing to look up here.
    if (!resolvedChildId) return;
    try {
      const year = currentMonth.getFullYear();
      const month = currentMonth.getMonth();
      // A week of slack on either side: the week view can straddle two months.
      const firstDay = new Date(year, month, 1 - 7);
      const lastDay = new Date(year, month + 1, 7, 23, 59, 59, 999);

      const { data, error } = await supabase
        .from("calendar_events")
        .select("*")
        .eq("child_id", resolvedChildId)
        // An event may have started before the first day.
        .gte("end_time", firstDay.toISOString())
        .lte("start_time", lastDay.toISOString());

      if (error) {
        console.error("Error fetching events:", error);
        return;
      }

      const loadedEvents = notRemoved(data || []).map((event) => ({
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
      // A week of slack on either side covers week view and day-view swiping.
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

      if (currentUserId) {
        const since = new Date();
        since.setDate(since.getDate() - PROPOSAL_ANSWER_DAYS);
        const { data: answered } = await supabase
          .from("custody_schedule_change_requests")
          .select("requested_by, status, created_at, reviewed_at")
          .eq("child_id", resolvedChildId)
          .in("status", ["approved", "rejected"])
          .gte("reviewed_at", since.toISOString())
          .order("reviewed_at", { ascending: false })
          .limit(1);
        const answer = answered?.[0];
        setOwnProposalAnswer(
          // An answer to somebody else's proposal since then is what counts now.
          // The same moment: nobody was asked.
          answer?.requested_by === currentUserId && answer?.reviewed_at && answer.reviewed_at !== answer.created_at
            ? { approved: answer.status === "approved", date: answer.reviewed_at }
            : null,
        );
      }

      setCustodyChangeRequests(
        rows
          // Neither "we live together" nor letting go of a child is about the days: it is answered in words.
          .filter(
            (request) =>
              request.requested_by !== currentUserId &&
              !["together", "leave"].includes(householdProposalOf(request) ?? ""),
          )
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
    if (!resolvedChildId && !personal) return;
    try {
      const all = supabase.from("recurring_activities").select("*").eq("is_active", true);
      // The database only gives you your own of those without a child.
      const { data, error } = await (resolvedChildId
        ? all.eq("child_id", resolvedChildId)
        : all.is("child_id", null));

      if (error) {
        console.error("Error fetching recurring activities:", error);
        return;
      }

      const activities = notRemoved(data || []).map((activity) => ({
        ...activity,
        child_id: activity.child_id ?? PERSONAL_ID,
        color: activity.color ?? theme.tint,
      }));
      setRecurringActivities(activities);

      if (activities.length === 0) {
        setRecurringExceptions([]);
        return;
      }

      const year = currentMonth.getFullYear();
      const month = currentMonth.getMonth();
      // As many days as the events are loaded for.
      const paused = await fetchPausedOccurrences(
        activities,
        formatLocalDateKey(new Date(year, month, 1 - 7)),
        formatLocalDateKey(new Date(year, month + 1, 7)),
      );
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
        // The first one found for a day counts.
        [...paused, ...(exceptionRows ?? [])] as RecurringActivityException[],
      );
    } catch (error) {
      console.error("Error fetching recurring activities:", error);
    }
  };

  const getEventsForDate = (date: Date) => {
    const dateStr = formatLocalDateKey(date);

    // Get regular events
    const regularEvents = events.flatMap((event) => {
      const part = getEventOnDay(event, date);
      if (!part) return [];
      const { from, to } = getEventRange(event);
      if (from === to) return [event];
      return [
        {
          ...event,
          start_time: `${dateStr}T${part.start}:00`,
          end_time: `${dateStr}T${part.end}:00`,
        },
      ];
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

        if (exception?.paused) return [];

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
            isCancelled: !!exception?.is_cancelled,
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
    (userId ? formerPeople[userId] : undefined) ??
    translate("child.guardian");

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
    return translate("custody.noOneResponsible");
  };

  const formatCustodyOverrideWindow = (override: CustodyOverride) =>
    override.start_time && override.end_time
      ? `${override.start_time} – ${override.end_time}`
      : translate("calendar.allDay");

  const getRecurringCustodySchedulesForDate = (date: Date) => {
    if (savedRolling) {
      const slots = getCustodySlots(
        resolvedChildId,
        date,
        custodySchedules.map((schedule) => ({ ...schedule, child_id: resolvedChildId })),
        [],
      );
      return [...new Set(slots.flatMap(({ owners }) => owners))].map((user_id) => ({ user_id }));
    }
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
    !sameRolling(rollingPlan, knownRolling) ||
    ((rollingPlan !== null || hasOnlyWholeDays(custodyDrafts)) &&
      !sameHandover(handoverRule, savedHandover)) ||
    JSON.stringify(normalizeCustodyDraftsForComparison(custodyDrafts)) !==
    JSON.stringify(
      normalizeCustodyDraftsForComparison(buildInitialCustodyDrafts()),
    );

  // What is in the form is what everyone who shares the child already has.
  const isCustodySaved =
    !counteringId &&
    !ownPendingProposal &&
    linkedGuardians.length > 0 &&
    linkedGuardians.every((guardian) =>
      custodySchedules.some((schedule) => schedule.user_id === guardian.id),
    ) &&
    !hasUnsavedCustodyChanges();

  const closeCustodyModal = () => {
    if (!hasUnsavedCustodyChanges()) {
      setCustodyModalVisible(false);
      return;
    }

    Alert.alert(
      translate("custody.unsavedTitle"),
      translate("custody.unsavedBody"),
      [
        { text: translate("custody.continueEditing"), style: "cancel" },
        {
          text: translate("custody.discard"),
          style: "destructive",
          onPress: () => setCustodyModalVisible(false),
        },
        { text: translate("common.save"), onPress: saveCustodySchedules },
      ],
    );
  };

  const initializeCustodyDrafts = () => {
    setCounteringId(null);
    setCustodyDrafts(buildInitialCustodyDrafts());
    setRollingPlan(plainRolling(knownRolling));
    setHandoverRule(savedHandover ?? DEFAULT_HANDOVER);
  };

  useEffect(() => {
    if (!custodyModalVisible) return;
    initializeCustodyDrafts();
  }, [custodyModalVisible, custodySchedules, parents]);

  useEffect(() => {
    if (custodyModalVisible) setCustodyDetailsOpen(false);
  }, [custodyModalVisible]);

  // iOS cannot present the form until the schedule has left the screen.
  const [temporaryChangeDue, setTemporaryChangeDue] = useState<{
    date: Date;
    change: CustodyOverride | null;
  } | null>(null);
  const openTemporaryChange = (date: Date, change: CustodyOverride | null) => {
    const open = () => {
      setCustodyModalVisible(false);
      setTimeout(() => setTemporaryChangeDue({ date, change }), 450);
    };
    if (!hasUnsavedCustodyChanges()) {
      open();
      return;
    }
    Alert.alert(translate("custody.unsavedTitle"), translate("custody.unsavedBody"), [
      { text: translate("custody.continueEditing"), style: "cancel" },
      { text: translate("custody.discard"), style: "destructive", onPress: open },
    ]);
  };
  useEffect(() => {
    if (!temporaryChangeDue) return;
    setTemporaryChangeDue(null);
    openOverrideFor(temporaryChangeDue.date, temporaryChangeDue.change);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temporaryChangeDue]);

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
    // Own times say when each handover is, so they replace the general rule.
    setHandoverRule((rule) => ({ ...rule, kind: "none" }));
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
            translate("custody.invalidTime"),
            translate("custody.invalidTimeFor", {
              name: parent.name,
              day: dayLabelForIndex[day],
            }),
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
        {} as DayTimeRanges,
      );
      const handover = readHandover(draft.dayTimeRanges.handover);
      if (handover) dayTimeRangesPayload.handover = handover;
      const rolling = readRolling(draft.dayTimeRanges.rolling);
      if (rolling) dayTimeRangesPayload.rolling = rolling;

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
            day_time_ranges: dayTimeRangesPayload as any,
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
          day_time_ranges: dayTimeRangesPayload as any,
          week_pattern: normalizedWeekPattern,
        });
        if (error) throw error;
      }
    }
  };

  // The calendar underneath and the Home summaries have their own caches, so
  // refresh them as soon as something actually changes (DOP-153).
  // The month and child on the screen when Undo is pressed, not when it was offered.
  const reloadDay = useRef(() => {});
  reloadDay.current = () => {
    void fetchEvents();
    // A break may have paused them.
    void fetchRecurringActivities();
  };
  const onUndone = () => {
    refreshFamilyViews();
    reloadDay.current();
  };

  const refreshFamilyViews = () => {
    void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
    void queryClient.invalidateQueries({ queryKey: ["upcomingEvents"] });
    void queryClient.invalidateQueries({ queryKey: ["children"] });
    void queryClient.invalidateQueries({ queryKey: ["activities"] });
    void queryClient.invalidateQueries({ queryKey: ["custodyOverrideRequests"] });
    void queryClient.invalidateQueries({ queryKey: ["custodyScheduleProposals"] });
    void queryClient.invalidateQueries({ queryKey: ["pendingActivities"] });
  };

  /** The schedule as it is filled in, the way it is saved. */
  const getChosenDrafts = () =>
    withHandover(
      rollingPlan
        ? rollingToDrafts(
            rollingPlan,
            parents.map((parent) => parent.id),
            buildInitialCustodyDrafts(),
            knownRolling,
            formatLocalDateKey(new Date()),
          )
        : custodyDrafts,
      handoverRule,
    );
  const custodyRows = useMemo(
    () => (custodyModalVisible ? draftRows(getChosenDrafts(), resolvedChildId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [custodyModalVisible, custodyDrafts, rollingPlan, handoverRule, custodySchedules, parents],
  );
  const viewerId = authUser?.id ?? currentUserId ?? undefined;

  const saveCustodySchedules = async () => {
    const chosen = getChosenDrafts();
    try {
      if (!validateCustodyDrafts(chosen)) return;

      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData?.user?.id;
      if (!currentUserId) {
        Alert.alert(
          translate("common.error"),
          translate("custody.signInSchedule"),
        );
        return;
      }

      const requiresApproval =
        linkedGuardians.some((parent) => parent.id !== currentUserId);

      if (requiresApproval) {
        // Replace any proposal I still have pending, so the other guardian
        // only ever sees my latest plan (DOP-164).
        await supabase
          .from("custody_schedule_change_requests")
          .delete()
          .eq("child_id", resolvedChildId)
          .eq("requested_by", currentUserId)
          .eq("status", "pending");

        const { data: sent, error } = await supabase
          .from("custody_schedule_change_requests")
          .insert({
            child_id: resolvedChildId,
            requested_by: currentUserId,
            proposed_schedules: chosen as any,
            status: "pending",
          })
          .select("id")
          .single();

        if (error) throw error;
        if (counteringId) {
          const { error: answerError } = await supabase
            .from("custody_schedule_change_requests")
            .update({ status: "rejected", reviewed_at: new Date().toISOString() })
            .eq("id", counteringId)
            .eq("status", "pending");
          if (answerError) throw answerError;
        }

        await fetchCustodyChangeRequests();
        // It already applies when nobody else wants to approve it.
        const { data: saved } = await supabase
          .from("custody_schedule_change_requests")
          .select("status")
          .eq("id", sent.id)
          .maybeSingle();
        setCustodyModalVisible(false);
        if (saved?.status === "approved") {
          await fetchCustodySchedules();
          refreshFamilyViews();
          showToast(translate("changes.appliedAtOnce"));
          return;
        }
        Alert.alert(
          translate("custody.proposalSent"),
          translate("custody.proposalSentBody"),
        );
        return;
      }

      await applyCustodyDrafts(chosen);
      await fetchCustodySchedules();
      refreshFamilyViews();
      setCustodyModalVisible(false);
    } catch (error) {
      console.error("Error saving custody schedules:", error);
      if (isMissingWeekPatternColumnError(error)) {
        Alert.alert(
          translate("custody.unavailableTitle"),
          translate("custody.unavailableBody"),
        );
        return;
      }
      alertFailed(translate("common.error"), translate("custody.scheduleSaveFailed"));
    }
  };

  /** Puts their proposal in the form, to change it and send it back. */
  const suggestSomethingElse = (request: CustodyScheduleChangeRequest) => {
    const { drafts, rolling, handover } = toChosen(request.proposed_schedules);
    setCustodyDrafts({ ...buildInitialCustodyDrafts(), ...drafts });
    setRollingPlan(rolling);
    setHandoverRule(handover);
    setCounteringId(request.id);
  };

  /** Nothing more to do here, unless there is another proposal for the child. */
  const closeWhenAnswered = (message: string) => {
    if (custodyChangeRequests.length <= 1) setCustodyModalVisible(false);
    showToast(message);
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
          setCustodyModalVisible(false);
          return;
        }
        if (status !== "approved") {
          throw new Error(`approve status ${status ?? "error"}`);
        }
      }

      await followSchedule(
        queryClient,
        { drafts: request.proposed_schedules, requestedBy: request.requested_by },
        [request.child_id],
      );
      await Promise.all([fetchCustodySchedules(), fetchCustodyChangeRequests()]);
      refreshFamilyViews();
      closeWhenAnswered(translate("custody.approvedBody"));
    } catch (error) {
      console.error("Error approving custody change request:", error);
      if (isMissingWeekPatternColumnError(error)) {
        Alert.alert(
          translate("custody.unavailableTitle"),
          translate("custody.unavailableBody"),
        );
        return;
      }
      alertFailed(translate("common.error"), translate("custody.approveFailed"));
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
      refreshFamilyViews();
      closeWhenAnswered(translate("custody.rejectedBody"));
    } catch (error) {
      console.error("Error rejecting custody change request:", error);
      alertFailed(translate("common.error"), translate("custody.rejectFailed"));
    } finally {
      setCustodyRequestBusy(false);
    }
  };

  const fetchOverrideRequests = async () => {
    try {
      const { data: userData } = await supabase.auth.getUser();
      setCurrentUserId(userData?.user?.id ?? null);
      setOverrideRequests(
        // All children: a request can be about several, and gets one answer.
        await fetchPendingOverrideRequests([
          ...new Set([resolvedChildId, ...childOptions.map((option) => option.id)]),
        ]),
      );
    } catch (error) {
      console.error("Error fetching custody override requests:", error);
    }
  };

  const getPendingRequestForDate = (date: Date | null, requests = overrideRequests) => {
    if (!date) return null;
    const dateKey = formatLocalDateKey(date);
    return (
      requests.find(
        (request) =>
          request.child_id === resolvedChildId && request.date.slice(0, 10) === dateKey,
      ) ?? null
    );
  };

  const approvalNeeded = needsOverrideApproval(linkedGuardians.length);

  const otherGuardianNames = () =>
    linkedGuardians
      .filter((parent) => parent.id !== currentUserId)
      .map((parent) => parent.name)
      .join(", ") || translate("custody.otherGuardian");

  const childNeedsApproval = (childId: string) =>
    severalChildren
      ? needsOverrideApproval(childrenGuardians?.[childId]?.length ?? 0)
      : approvalNeeded;

  /** Everyone who can approve a change for these children. */
  const approverNames = (childIds: readonly string[]) => {
    if (!severalChildren) return otherGuardianNames();
    const others = childIds
      .flatMap((id) => childrenGuardians?.[id] ?? [])
      .filter((guardian) => guardian.id !== currentUserId);
    return (
      [...new Map(others.map(({ id, name }) => [id, name])).values()].filter(Boolean).join(", ") ||
      translate("custody.otherGuardian")
    );
  };

  const runOverrideRequestAction = async (action: () => Promise<void>) => {
    setOverrideRequestBusy(true);
    try {
      await action();
      await Promise.all([
        fetchCustodyOverrides(),
        fetchOverrideRequests(),
        fetchCustodySchedules(),
      ]);
      refreshFamilyViews();
    } catch (error) {
      console.error("Error updating custody override request:", error);
      Alert.alert(
        translate("common.error"),
        error instanceof AlreadyDecidedError
          ? translate("custody.alreadyDecided")
          : translate("custody.requestFailed"),
      );
    } finally {
      setOverrideRequestBusy(false);
    }
  };

  const openCustodyOverrideModal = () => {
    openOverrideFor(transitionDate ?? selectedDate);
  };

  const openOverrideFor = (openDate: Date | null, change?: CustodyOverride | null) => {
    // Choosing another child in the open form keeps the dates already picked.
    const date = overrideModalVisible ? parseLocalDateInput(overrideRange.from) : openDate;
    if (!date) return;
    overrideFilledFor.current = resolvedChildId;
    if (!overrideModalVisible) {
      const day = formatLocalDateInput(date);
      setOverrideRange({ from: day, to: day });
    }

    if (custodyOverridesUnavailable) {
      setOverrideModalVisible(false);
      Alert.alert(
        translate("custody.unavailableTitle"),
        translate("custody.unavailableBody"),
      );
      return;
    }

    // Only one month is loaded here, and the day may be in another.
    const existing = change ?? getCustodyOverrideForDate(date);

    if (!existing) {
      setOverrideDraft({
        // Nobody is chosen beforehand: it is for the guardians to agree on.
        ...EMPTY_OVERRIDE_DRAFT,
      });
      setOverrideModalVisible(true);
      return;
    }

    const assignment: CustodyOverrideAssignment = existing.assigned_user_id
      ? "parent"
      : existing.assigned_label?.trim()
        ? "other"
        : // "Nobody" cannot be chosen any more; ask who it is instead.
          "parent";

    setOverrideDraft({
      assignment,
      parentId: existing.assigned_user_id ?? null,
      label: existing.assigned_label ?? "",
      allDay: !existing.start_time || !existing.end_time,
      startTime: existing.start_time || EMPTY_OVERRIDE_DRAFT.startTime,
      endTime: existing.end_time || EMPTY_OVERRIDE_DRAFT.endTime,
      note: existing.note ?? "",
    });
    // What it already says beyond the simple form is in sight.
    if (assignment === "other" || existing.start_time || existing.note) setOverrideMore(true);
    setOverrideModalVisible(true);
  };

  const updateOverrideDraft = (patch: Partial<CustodyOverrideDraft>) => {
    setOverrideDraft((previous) => ({ ...previous, ...patch }));
  };

  const handoverChosen = overrideHandover.kind !== "none";

  const saveCustodyOverride = async () => {
    const days = splitOverDays(
      overrideRange,
      overrideDraft.allDay
        ? null
        : { start: overrideDraft.startTime, end: overrideDraft.endTime },
    );
    if (days.length === 0) return;

    if (overrideDraft.assignment === "parent" && !overrideDraft.parentId) {
      Alert.alert(translate("custody.pickGuardian"), translate("custody.pickGuardianBody"));
      return;
    }

    if (overrideDraft.assignment === "other" && !overrideDraft.label.trim()) {
      Alert.alert(
        translate("custody.addName"),
        translate("custody.addNameBody"),
      );
      return;
    }

    if (
      !overrideDraft.allDay &&
      (!isValidTimeInput(overrideDraft.startTime) ||
        !isValidTimeInput(overrideDraft.endTime))
    ) {
      Alert.alert(translate("custody.invalidTime"), translate("custody.invalidTimeBody"));
      return;
    }

    // An empty window is read as the whole day, which is not what was asked.
    if (
      !overrideDraft.allDay &&
      countRangeDays(overrideRange) === 1 &&
      overrideDraft.startTime === overrideDraft.endTime
    ) {
      Alert.alert(translate("custody.sameTimeTitle"), translate("custody.sameTimeBody"));
      return;
    }

    setOverrideSaving(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData?.user?.id;
      if (!currentUserId) {
        Alert.alert(translate("common.error"), translate("custody.signInDay"));
        return;
      }

      const note = addHandoverToNote(
        overrideDraft.note,
        translate("custody.handoverInNote"),
        handoverChosen
          ? getHandoverText(overrideHandover, overrideDraft.allDay, overrideDraft.startTime)
          : null,
      );
      const proposalsFor = (childIds: readonly string[]) =>
        childIds.flatMap((childId) =>
          days.map((day) => ({
            ...day,
            child_id: childId,
            assigned_user_id:
              overrideDraft.assignment === "parent" ? overrideDraft.parentId : null,
            assigned_label:
              overrideDraft.assignment === "other" ? overrideDraft.label.trim() : null,
            note: note || null,
          })),
        );

      // With another guardian involved the change is a request they approve
      // (DOP-139); it only takes effect once they do. Everything goes in one
      // go, so the other one gets a single request to answer.
      const sendRequest = (childIds: readonly string[]) =>
        saveOrQueue(
          currentUserId,
          "custody_override_requests",
          proposalsFor(childIds).map((row) => ({ ...row, id: newId(), is_removal: false })),
          `${childOptions
            .filter((option) => childIds.includes(option.id))
            .map((option) => option.name.trim())
            .join(", ") || resolvedChildName} · ${pickedDays}`,
        );

      const asked = chosenChildIds.filter(childNeedsApproval);
      const direct = chosenChildIds.filter((id) => !childNeedsApproval(id));
      const results = asked.length > 0 ? [await sendRequest(asked)] : [];

      if (direct.length > 0) {
        const { error } = await supabase
          .from("custody_overrides")
          .upsert(
            proposalsFor(direct).map((row) => ({ ...row, created_by: currentUserId })),
            { onConflict: "child_id,date" },
          );
        // 42501: the database knows of another guardian we haven't listed, so
        // direct changes are closed. Ask for approval instead.
        if ((error as { code?: string } | null)?.code === "42501") {
          results.push(await sendRequest(direct));
        } else if (error) {
          throw error;
        }
      }

      if (results.includes("queued")) {
        setOverrideModalVisible(false);
        showToast(translate("offline.saved"));
        return;
      }
      if (results.length > 0) {
        await fetchOverrideRequests();
        const waiting = await isWaitingForApproval(
          proposalsFor(asked.length > 0 ? asked : direct),
          currentUserId,
        ).catch(() => true);
        if (direct.length > 0 || !waiting) await fetchCustodyOverrides();
        refreshFamilyViews();
        setOverrideModalVisible(false);
        if (!waiting) {
          showToast(translate("changes.appliedAtOnce"));
          return;
        }
        Alert.alert(
          translate("custody.requestSent"),
          translate("custody.requestSentBody", { names: approverNames(asked) }),
        );
        return;
      }

      await fetchCustodyOverrides();
      refreshFamilyViews();
      setOverrideModalVisible(false);
    } catch (error) {
      console.error("Error saving custody override:", error);
      if ((error as { code?: string })?.code === "23505") {
        Alert.alert(
          translate("custody.alreadyWaiting"),
          translate("custody.alreadyWaitingBody"),
        );
        return;
      }
      if (isMissingCustodyOverridesTableError(error)) {
        Alert.alert(
          translate("custody.unavailableTitle"),
          translate("custody.unavailableBody"),
        );
        return;
      }
      alertFailed(translate("common.error"), translate("custody.daySaveFailed"));
    } finally {
      setOverrideSaving(false);
    }
  };

  const removeCustodyOverride = async () => {
    if (countRangeDays(overrideRange) !== 1 || severalChildren) return;
    const date = parseLocalDateInput(overrideRange.from);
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
        if (!userId) throw new Error(translate("custody.signInDay"));

        const result = await saveOrQueue(
          userId,
          "custody_override_requests",
          [{
            id: newId(),
            child_id: resolvedChildId,
            date: formatLocalDateKey(date),
            is_removal: true,
            assigned_user_id: null,
            assigned_label: null,
            start_time: null,
            end_time: null,
            note: null,
          }],
          `${resolvedChildName} · ${formatLocalDateKey(date)}`,
        );
        if (result === "queued") {
          setOverrideModalVisible(false);
          showToast(translate("offline.saved"));
          return;
        }
        await fetchOverrideRequests();
        const waiting = await isWaitingForApproval(
          [{ child_id: resolvedChildId!, date: formatLocalDateKey(date) }],
          userId,
        ).catch(() => true);
        if (!waiting) await fetchCustodyOverrides();
        refreshFamilyViews();
        setOverrideModalVisible(false);
        if (!waiting) {
          showToast(translate("changes.appliedAtOnce"));
          return;
        }
        Alert.alert(
          translate("custody.requestSent"),
          translate("custody.removalSentBody", { names: otherGuardianNames() }),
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
      refreshFamilyViews();
      setOverrideModalVisible(false);
    } catch (error) {
      console.error("Error removing custody override:", error);
      if ((error as { code?: string })?.code === "23505") {
        Alert.alert(
          translate("custody.alreadyWaiting"),
          translate("custody.alreadyWaitingBody"),
        );
        return;
      }
      alertFailed(translate("common.error"), translate("custody.dayRemoveFailed"));
    }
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
    addEventModalVisible ||
    editEventModalVisible ||
    overrideModalVisible ||
    occurrenceDraft !== null ||
    ownSeries !== null;

  const handleDayViewPanStateChange = (
    event: PanGestureHandlerStateChangeEvent,
  ) => {
    if (!selectedDate) return;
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
    if (!selectedDate) return;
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

  // The day view shows only that day's part of a longer event.
  const familyDays = useFamilyDays(
    authUser?.id,
    transitionDate ?? selectedDate ?? initialDate,
  );
  // An event added for several is changed and deleted for all of them, except
  // those left out in the form.
  const getPeople = (rowId: string) =>
    familyDays
      .getEventsForDate(transitionDate ?? selectedDate ?? initialDate)
      .find((event) => event.people.some((person) => person.rowId === rowId))?.people ?? [
      { rowId, childId: resolvedChildId, name: resolvedChildName, color: childColor },
    ];
  const getChosenPeople = (rowId: string) =>
    getPeople(rowId).filter((person) => !leftOut.includes(person.rowId));

  const storedEvent = (event: CalendarEvent) =>
    events.find((item) => item.id === event.id) ?? event;

  const handleDayEventPress = (pressed: CalendarEvent) => {
    const event = storedEvent(pressed);
    setLeftOut([]);
    const activityOrEvent =
      (event as { recurringActivityId?: string }).recurringActivityId ?? event.id;
    if (getOutbox().some((item) => item.rows.some((row) => row.id === activityOrEvent))) {
      askAboutWaitingRow(
        getPeople(activityOrEvent).map(({ rowId }) => rowId),
        event.activity_name,
        () => void showSavedCalendar(),
      );
      return;
    }

    if ((event as { isHoliday?: boolean }).isHoliday) {
      Alert.alert(event.activity_name || translate("calendar.holiday"), translate("calendar.holidayBody"), [
        { text: "OK" },
      ]);
      return;
    }

    const repeats = event.isRecurring || !!event.id?.toString().startsWith("recurring-");
    const ownSuggestion =
      !repeats && event.user_id === authUser?.id && event.approval_status !== "approved";
    if (isKid && !ownSuggestion) {
      Alert.alert(
        event.activity_name || translate("calendar.event"),
        [event.location, event.notes, translate("kid.guardiansChange")].filter(Boolean).join("\n"),
        [
          ...(event.location?.trim()
            ? [{ text: translate("link.map"), onPress: () => openPlace(event.location!) }]
            : []),
          ...linksIn(event.notes ?? "").map(({ text, url }) => ({
            text,
            onPress: () => openLink(url!),
          })),
          { text: "OK" },
        ],
      );
      return;
    }

    if (repeats) {
      const activityId = (event as { recurringActivityId?: string })
        .recurringActivityId;
      const dateKey = (event as { recurrenceDate?: string }).recurrenceDate;

      if (!activityId || !dateKey) return;

      openOccurrenceEditor(event, activityId, dateKey);
      return;
    }

    setSelectedEvent(event);
    setEditEventModalVisible(true);
  };

  // One of your own may have been changed for the day before.
  useEffect(() => {
    if (askedPersonal && mode === "event") void fetchRecurringActivities();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openSeries = () => {
    const people = occurrenceDraft ? getPeople(occurrenceDraft.activityId) : [];
    // It is on no child's page, so it is changed here.
    if (personal || people.some(({ childId }) => childId === PERSONAL_ID)) {
      setOccurrenceDraft(null);
      setOwnSeries(people.map((person) => ({ ...person, childId: person.childId || PERSONAL_ID })));
      return;
    }
    // The modal would otherwise stay on top of the activities.
    setOccurrenceDraft(null);
    setDayVisible(false);
    onLeave?.();
    router.push({
      pathname: "/child/activities",
      params: { childId: resolvedChildId, childName: resolvedChildName },
    });
  };

  const openOccurrenceEditor = (
    event: CalendarEvent,
    activityId: string,
    dateKey: string,
  ) => {
    setOccurrenceDraft({
      activityId,
      date: dateKey,
      // Already includes any earlier change to this date.
      name: event.activity_name,
      start: event.start_time.slice(0, 5),
      end: event.end_time.slice(0, 5),
      cancelled: !!event.isCancelled,
    });
  };

  const saveCancelled = useSetCancelled();
  const setCancelled = (what: Parameters<typeof saveCancelled>[0], cancelled: boolean) =>
    saveCancelled(what, cancelled, () => {
      setOccurrenceDraft(null);
      closeEditEvent();
      void fetchEvents();
      void fetchRecurringActivities();
    });

  const saveOccurrence = async () => {
    if (!occurrenceDraft) return;

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id;
    if (!userId) return;

    const { error } = await supabase
      .from("recurring_activity_exceptions")
      .upsert(
        getChosenPeople(occurrenceDraft.activityId).map(({ rowId }) => ({
          activity_id: rowId,
          occurrence_date: occurrenceDraft.date,
          user_id: userId,
          is_cancelled: false,
          activity_name: occurrenceDraft.name.trim(),
          start_time: `${occurrenceDraft.start}:00`,
          end_time: `${occurrenceDraft.end}:00`,
          location: null,
          notes: null,
        })),
        { onConflict: "activity_id,occurrence_date" },
      );

    if (error) {
      console.error("Error saving recurring exception:", error);
      alertFailed(translate("calendar.dateUpdateFailed"));
      return;
    }

    refreshOccurrences();
  };

  const refreshOccurrences = () => {
    setOccurrenceDraft(null);
    void fetchRecurringActivities();
    refreshFamilyViews();
  };

  const resetOccurrence = async () => {
    if (!occurrenceDraft) return;

    const { error } = await supabase
      .from("recurring_activity_exceptions")
      .delete()
      .in(
        "activity_id",
        getChosenPeople(occurrenceDraft.activityId).map(({ rowId }) => rowId),
      )
      .eq("occurrence_date", occurrenceDraft.date);

    if (error) {
      alertFailed(translate("calendar.dateResetFailed"));
      return;
    }

    refreshOccurrences();
  };

  const resetAddEventForm = () => {
    reading.forget();
    setForMe(false);
    setExtraChildIds([]);
    setNewEventName("");
    setSuggestionUsed(false);
    setNewEventLocation("");
    setNewEventNotes("");
    setNewEventAllDay(false);
    setAddingBreak(false);
    setPausing(false);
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
    // Over several days the end is on another day, and may well be earlier.
    if (newEventRepeat === "none" && countRangeDays(overrideRange) > 1) return;
    setEndTime(suggestedEnd(value, startTime, endTime));
  };

  const openAddForm = (date: Date) => {
    resetAddEventForm();
    setAddingBreak(false);
    setCopying(false);
    setCopiedDays(null);
    const day = formatLocalDateInput(date);
    setOverrideRange({ from: day, to: day });
    setAddEventModalVisible(true);
  };

  /**
   * Opens the add form with an event filled in. Who it is for is left to
   * choose, so a copy never lands on top of the original by mistake.
   */
  const openCopy = (
    from: {
      name: string;
      location?: string | null;
      notes?: string | null;
      start: string;
      end: string;
      range: OverrideRange;
      eventType?: string | null;
    },
    series?: RecurringActivity,
  ) => {
    resetAddEventForm();
    setAddingBreak(isBreak({ event_type: from.eventType }));
    setPausing(pausesActivities({ event_type: from.eventType }));
    setCopying(true);
    setNewEventName(from.name);
    setNewEventLocation(from.location ?? "");
    setNewEventNotes(from.notes ?? "");
    setNewEventAllDay(from.start === "00:00" && from.end === "23:59");
    setStartTime(from.start);
    setEndTime(from.end);
    setOverrideRange(from.range);
    setShowMore(!!(from.location || from.notes));
    setCopiedDays(series && series.recurrence !== "monthly" ? series.days_of_week : null);
    if (series) {
      setNewEventRepeat(
        series.recurrence === "biweekly" || series.recurrence === "monthly"
          ? series.recurrence
          : "weekly",
      );
    }
    if (childOptions.length + (offerPersonal ? 1 : 0) > 1) setTarget(null);
    closeEditEvent();
    setAddEventModalVisible(true);
  };

  const copyEvent = (event: CalendarEvent) =>
    openCopy({
      name: event.activity_name,
      location: event.location,
      notes: event.notes,
      start: getTimeFromEventValue(event.start_time) ?? "09:00",
      end: getTimeFromEventValue(event.end_time) ?? "10:00",
      range: getEventRange(event),
      eventType: event.event_type,
    });

  const copySeries = async (activityId: string, dateKey: string) => {
    let series = recurringRef.current.find((item) => item.id === activityId);
    if (!series) {
      const { data } = await supabase
        .from("recurring_activities")
        .select("*")
        .eq("id", activityId)
        .maybeSingle();
      series = (data as unknown as RecurringActivity) ?? undefined;
    }
    if (!series) {
      alertFailed(translate("common.error"));
      return;
    }
    openCopy(
      {
        name: series.activity_name,
        location: series.location,
        notes: series.notes,
        start: series.start_time.slice(0, 5),
        end: series.end_time.slice(0, 5),
        range: { from: dateKey, to: dateKey },
      },
      series,
    );
  };

  const handleDaySlotPress = (date: Date, hour: number) => {
    openAddForm(date);
    setStartTime(`${String(hour).padStart(2, "0")}:00`);
    setEndTime(
      hour === 23 ? "23:59" : `${String(hour + 1).padStart(2, "0")}:00`,
    );
  };

  const handleEventMove = async (
    moved: CalendarEvent,
    deltaMinutes: number,
  ) => {
    const event = storedEvent(moved);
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

    const undo = await beforeChange(
      "calendar_events",
      [event.id],
      ["start_time", "end_time"],
      onUndone,
    );
    const { error } = await supabase
      .from("calendar_events")
      .update({ start_time: startIso, end_time: endIso })
      .eq("id", event.id);

    if (error) {
      alertFailed(translate("calendar.moveFailed"));
      fetchEvents();
      return;
    }
    showToast(translate("common.saved"), undo);
    refreshFamilyViews();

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
      const imported = parseIcs(text, translate("calendar.importedEvent")).slice(0, 300);

      if (imported.length === 0) {
        Alert.alert(
          translate("calendar.importEmptyTitle"),
          translate("calendar.importEmptyBody"),
        );
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      const userId = userData?.user?.id;
      if (!userId) return;

      Alert.alert(
        translate("calendar.importTitle"),
        imported.length === 1
          ? translate("calendar.importBodyOne", { name: resolvedChildName })
          : translate("calendar.importBody", {
              count: `${imported.length}`,
              name: resolvedChildName,
              days: "120",
            }),
        [
          { text: translate("common.cancel"), style: "cancel" },
          {
            text: translate("calendar.importAction"),
            onPress: async () => {
              const { error } = await supabase.from("calendar_events").insert(
                imported.map((event) => ({
                  child_id: personal ? null : resolvedChildId,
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
                alertFailed(translate("calendar.importFailed"));
                return;
              }

              refreshFamilyViews();
              await fetchEvents();
              Alert.alert(
                translate("calendar.imported"),
                imported.length === 1
                  ? translate("calendar.importedOne")
                  : translate("calendar.importedCount", { count: `${imported.length}` }),
              );
            },
          },
        ],
      );
    } catch (error) {
      console.error("Could not read the calendar file:", error);
      Alert.alert(translate("calendar.importReadFailed"), translate("calendar.importReadFailedBody"));
    }
  };

  const chosenRepeatDays =
    copiedDays && (newEventRepeat === "weekly" || newEventRepeat === "biweekly")
      ? copiedDays
      : getRepeatDays(overrideRange, newEventRepeat);

  const handleAddEvent = async () => {
    if (!target && !forMe) {
      Alert.alert(translate(offerPersonal ? "personal.chooseWho" : "calendar.chooseChild"));
      return;
    }
    const firstDay = parseLocalDateInput(overrideRange.from);
    const lastDay = parseLocalDateInput(overrideRange.to);
    const eventName =
      (!addingBreak && reading.read?.name) || newEventName.trim() || (addingBreak ? translate("calendar.break") : "");
    const allDay = addingBreak || newEventAllDay;
    const repeat = addingBreak ? "none" : newEventRepeat;
    if (!firstDay || !lastDay || !eventName) {
      Alert.alert(translate("common.error"), translate("calendar.enterName"));
      return;
    }
    const repeatDays = chosenRepeatDays;
    if (repeat !== "none" && !repeatDays) {
      Alert.alert(translate("calendar.repeatRangeTitle"), translate("calendar.repeatRangeLimit"));
      return;
    }

    // The same event for each chosen child, each with its own row.
    const chosen = chosenChildIds.map((id) => {
      const option = childOptions.find((item) => item.id === id);
      return {
        id,
        name: (id === resolvedChildId ? resolvedChildName : option?.name.trim()) ?? "",
        color:
          id === resolvedChildId ? childColor : getChildCalendarColor(id, option?.color),
      };
    });

    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user?.id) return;

      // Parse time strings (HH:MM format); all-day events use full-day bounds.
      const [parsedStartHour, parsedStartMinute] = startTime
        .split(":")
        .map(Number);
      const [parsedEndHour, parsedEndMinute] = endTime.split(":").map(Number);

      const startHour = allDay ? 0 : parsedStartHour;
      const startMinute = allDay ? 0 : parsedStartMinute;
      const endHour = allDay ? 23 : parsedEndHour;
      const endMinute = allDay ? 59 : parsedEndMinute;

      // Several days that do not repeat are one long event, ending on the last.
      const sameDay = repeat !== "none" || overrideRange.from === overrideRange.to;
      if (!allDay && sameDay && endTime <= startTime) {
        Alert.alert(translate("activities.endAfterStart"));
        return;
      }

      // Warn before double-booking the child (DOP-194).
      if (!allDay && chosen.length > 0) {
        const candidate: ClashCandidate =
          repeat !== "none"
            ? {
                kind: "series",
                schedule: {
                  days_of_week: repeatDays ?? [],
                  recurrence: repeat,
                  recurrence_start: overrideRange.from,
                },
                startTime,
                endTime,
              }
            : {
                kind: "event",
                start: new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate(), startHour, startMinute),
                end: new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate(), endHour, endMinute),
              };
        const clashes = (
          await Promise.all(
            chosen.map(async (item) =>
              (await fetchClashes(item.id, candidate)).map((clash) =>
                chosen.length > 1 ? { ...clash, name: `${item.name}: ${clash.name}` } : clash,
              ),
            ),
          )
        ).flat();
        if (!(await confirmClashes(clashes, translate("calendar.addAnyway")))) return;
      }

      let queued = false;
      const added: { table: "calendar_events" | "recurring_activities"; ids: string[] }[] = [];

      /** One row each, null for yourself, from the first day to `until`. */
      const saveEvents = async (childIds: (string | null)[], until: Date) => {
        const at = (day: Date, hour: number, minute: number) =>
          new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute).toISOString();
        const rows = childIds.map((childId) => ({
          id: newId(),
          child_id: childId,
          user_id: userData.user.id,
          start_time: at(firstDay, startHour, startMinute),
          end_time: at(until, endHour, endMinute),
          event_type: addingBreak ? breakType(pausing) : "scheduled",
          activity_name: eventName,
          location: newEventLocation.trim(),
          notes: newEventNotes.trim(),
        }));
        const result = await saveOrQueue(
          userData.user.id,
          "calendar_events",
          rows,
          eventName,
        );
        if (result === "queued") queued = true;
        added.push({ table: "calendar_events", ids: rows.map(({ id }) => id) });

        for (const row of rows) {
          await scheduleEventAlert({
            eventId: row.id,
            title: row.activity_name,
            startTimeISO: row.start_time,
            childName:
              row.child_id === null
                ? translate("custody.you")
                : chosen.find((item) => item.id === row.child_id)?.name ?? "",
            minutesBefore: addingBreak ? null : newEventAlertMinutes,
          });
        }
      };

      if (repeat !== "none") {
        const recurringStartTime = `${String(startHour).padStart(2, "0")}:${String(startMinute).padStart(2, "0")}:00`;
        const recurringEndTime = `${String(endHour).padStart(2, "0")}:${String(endMinute).padStart(2, "0")}:00`;
        const schedule = {
          days_of_week: repeatDays ?? [],
          recurrence: repeat,
          recurrence_start: overrideRange.from,
        };

        const people: { id: string | null; name: string; color: string }[] = [
          ...chosen,
          ...(forMe && canRepeatOwn
            ? [{ id: null, name: translate("custody.you"), color: colors.primary }]
            : []),
        ];
        const rows = people.map((item) => ({
            id: newId(),
            child_id: item.id,
            user_id: userData.user.id,
            activity_name: eventName,
            ...schedule,
            location: newEventLocation.trim(),
            notes: newEventNotes.trim(),
            start_time: recurringStartTime,
            end_time: recurringEndTime,
            color: item.color,
            is_active: true,
        }));
        queued =
          (await saveOrQueue(
            userData.user.id,
            "recurring_activities",
            rows,
            eventName,
          )) === "queued";
        added.push({ table: "recurring_activities", ids: rows.map(({ id }) => id) });
        // Until the database can repeat your own, you get the first one.
        if (forMe && !canRepeatOwn) await saveEvents([null], firstDay);

        {
          const occurrence = nextOccurrence(
            schedule,
            () => recurringStartTime,
          );

          for (const row of occurrence ? rows : []) {
            await scheduleActivityAlert({
              activityId: row.id,
              title: row.activity_name,
              startTimeISO: occurrence!.toISOString(),
              childName: people.find((item) => item.id === row.child_id)?.name ?? "",
              minutesBefore: newEventAlertMinutes,
            });
          }
        }
      } else {
        await saveEvents([...chosen.map((item) => item.id), ...(forMe ? [null] : [])], lastDay);
      }

      setAddEventModalVisible(false);
      resetAddEventForm();
      onEventAdded?.({
        name: eventName,
        childNames: chosen.map((item) => item.name).join(", "),
        range: overrideRange,
        times: allDay ? null : `${startTime}–${endTime}`,
        repeat:
          repeat === "none"
            ? null
            : translate(
                repeat === "weekly"
                  ? "calendar.everyWeek"
                  : repeat === "biweekly"
                    ? "calendar.biweekly"
                    : "calendar.monthly",
              ),
        location: newEventLocation.trim(),
      });
      showToast(
        translate(queued ? "offline.saved" : addingBreak ? "calendar.breakAdded" : "calendar.eventAdded"),
        // The chat has been told about it already.
        onEventAdded ? undefined : undoAdded(added, onUndone),
      );
      refreshFamilyViews();
      // The day view loads its own child again when the form was for another.
      if (mode === "day" && resolvedChildId !== initialChild?.id) return;
      if (queued) await showSavedCalendar();
      else await Promise.all([fetchEvents(), fetchRecurringActivities()]);
    } catch (error) {
      console.error("Error adding event:", error);
      alertFailed(translate("common.error"), translate("calendar.addFailed"));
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
    setEditMore(false);
  };

  const handleDeleteEvent = () => {
    if (!selectedEvent) return;
    const ids = getChosenPeople(selectedEvent.id).map(({ rowId }) => rowId);

    try {
      removeWithUndo("calendar_events", ids, onUndone);
      setEvents((previous) => notRemoved(previous));
      closeEditEvent();
    } catch {
      alertNotSaved();
    }
  };

  const handleSaveEditedEvent = async () => {
    if (!selectedEvent) return;
    if (!selectedEvent.activity_name?.trim()) {
      Alert.alert(translate("calendar.nameNeeded"), translate("calendar.nameNeededBody"));
      return;
    }
    const chosen = getChosenPeople(selectedEvent.id);

    try {
      // Moving an event to a new time can double-book the child (DOP-194).
      const original = events.find((event) => event.id === selectedEvent.id);
      const moved =
        !original ||
        original.start_time !== selectedEvent.start_time ||
        original.end_time !== selectedEvent.end_time;
      if (moved && new Date(selectedEvent.end_time) <= new Date(selectedEvent.start_time)) {
        Alert.alert(translate("activities.endAfterStart"));
        return;
      }
      if (moved) {
        const candidate: ClashCandidate = {
          kind: "event",
          start: new Date(selectedEvent.start_time),
          end: new Date(selectedEvent.end_time),
        };
        const clashes = (
          await Promise.all(
            chosen
              .filter(({ childId }) => childId && childId !== PERSONAL_ID)
              .map(async ({ childId, rowId, name }) =>
                (await fetchClashes(childId, candidate, { eventId: rowId })).map((clash) =>
                  chosen.length > 1 ? { ...clash, name: `${name}: ${clash.name}` } : clash,
                ),
              ),
          )
        ).flat();
        if (!(await confirmClashes(clashes, translate("activities.saveAnyway")))) return;
      }

      const undo = await beforeChange(
        "calendar_events",
        chosen.map(({ rowId }) => rowId),
        ["activity_name", "location", "notes", "start_time", "end_time", "event_type"],
        onUndone,
      );
      const { error } = await supabase
        .from("calendar_events")
        .update({
          activity_name: selectedEvent.activity_name.trim(),
          location: selectedEvent.location?.trim() ?? "",
          notes: selectedEvent.notes?.trim() ?? "",
          start_time: selectedEvent.start_time,
          end_time: selectedEvent.end_time,
          ...(isBreak(selectedEvent) ? { event_type: selectedEvent.event_type } : {}),
        })
        .in("id", chosen.map(({ rowId }) => rowId));
      if (error) throw error;

      for (const { rowId, name } of chosen) {
        await rescheduleEventAlertFromPreference({
          eventId: rowId,
          title: selectedEvent.activity_name,
          startTimeISO: selectedEvent.start_time,
          childName: name,
        });
      }

      closeEditEvent();
      showToast(translate("common.saved"), undo);
      refreshFamilyViews();
      fetchEvents();
      // A break may have paused them.
      fetchRecurringActivities();
    } catch (error) {
      console.error("Error updating event:", error);
      alertNotSaved();
    }
  };

  const renderSwitch = (label: string, on: boolean, onPress: () => void, caption?: string) => (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={[label, caption].filter(Boolean).join(". ")}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: spacing.md,
        paddingVertical: 6,
        marginBottom: 4,
      }}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="callout">{label}</AppText>
        {caption ? (
          <AppText variant="caption" tone="secondary" numberOfLines={2}>
            {caption}
          </AppText>
        ) : null}
      </View>
      <View
        style={{
          width: 48,
          height: 28,
          borderRadius: 14,
          padding: 3,
          backgroundColor: on ? theme.primary : theme.lineStrong,
          alignItems: on ? "flex-end" : "flex-start",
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
  );

  /** Only when something would be paused, and then it says what. */
  const renderPause = (
    childIds: readonly string[],
    range: OverrideRange,
    on: boolean,
    onPress: () => void,
  ) => {
    const names = namesToPause(
      repeating.filter((activity) => activity.approval_status !== "declined"),
      childIds,
      range,
    );
    return names.length === 0 ? null : (
      <View style={{ marginTop: spacing.md }}>
        {renderSwitch(translate("calendar.pauseActivities"), on, onPress, names.join(", "))}
      </View>
    );
  };

  const renderMoreToggle = (open: boolean, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 10,
      }}
    >
      <AppText variant="callout">{translate("common.moreOptions")}</AppText>
      <Ionicons
        name={open ? "chevron-up" : "chevron-down"}
        size={16}
        color={theme.textSecondary}
      />
    </Pressable>
  );

  const editingBreak = !!selectedEvent && isBreak(selectedEvent);
  const selectedCancelled = !!selectedEvent && isCancelled(selectedEvent);
  // A break is deleted instead, and what nobody has said yes to is not on yet.
  const canCancel =
    !!selectedEvent && !editingBreak && (selectedEvent.approval_status ?? "approved") === "approved";
  const cancelSelected = (cancelled: boolean) =>
    void setCancelled(
      {
        name: selectedEvent.activity_name,
        ids: getChosenPeople(selectedEvent.id).map(({ rowId }) => rowId),
        type: storedEvent(selectedEvent).event_type,
      },
      cancelled,
    );
  const renderTakeBack = (onChange: (cancelled: boolean) => void) => (
    <HoldButton
      label={translate("calendar.holdToResume")}
      icon="refresh-outline"
      tone="primary"
      onHeld={() => onChange(false)}
    />
  );
  const renderCancelledNote = () => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        padding: spacing.md,
        marginBottom: spacing.md,
        borderRadius: 12,
        backgroundColor: theme.dangerSoft,
      }}
    >
      <Ionicons name="ban-outline" size={19} color={theme.danger} />
      <AppText variant="callout" weight="600" tone="danger">
        {translate("calendar.cancelled")}
      </AppText>
    </View>
  );
  const getEditForm = (): AddForm => ({
    onClose: closeEditEvent,
    // For several, the names are the first thing in the form.
    title:
      selectedEvent && getPeople(selectedEvent.id).length > 1
        ? translate("calendar.editEvent")
        : `${translate("calendar.editEvent")} · ${personal ? translate("personal.me") : resolvedChildName}`,
    subtitle: translate(personal ? "personal.hint" : "calendar.editEventSubtitle"),
    footer: selectedCancelled ? (
        renderTakeBack(cancelSelected)
    ) : (
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          {canCancel ? (
            <HoldButton
              label={translate("calendar.holdToCancel")}
              icon="ban-outline" tone="danger"
              style={{ flex: 3 }}
              onHeld={() => cancelSelected(true)}
            />
          ) : (
            <Button
              label={translate("common.delete")}
              variant="danger"
              style={{ flex: 1 }}
              onPress={handleDeleteEvent}
            />
          )}
          <Button
            label={translate("common.save")}
            style={{ flex: 2 }}
            onPress={handleSaveEditedEvent}
          />
        </View>
    ),
    children: (
      <>
      {selectedCancelled ? renderCancelledNote() : null}
      {selectedEvent?.id ? (
        <WhoToChange
          people={getPeople(selectedEvent.id)}
          leftOut={leftOut}
          onChange={setLeftOut}
        />
      ) : null}
      {selectedEvent?.id ? (
        <View style={{ marginBottom: spacing.md }}>
          <ActivityDecision
            id={selectedEvent.id}
            table="calendar_events"
            authorId={selectedEvent.user_id}
            status={selectedEvent.approval_status}
            decidedBy={selectedEvent.decided_by}
            decidedAt={selectedEvent.decided_at}
            currentUserId={authUser?.id ?? currentUserId}
            nameFor={(userId) => parents.find((parent) => parent.id === userId)?.name}
            onDecided={(decision) => {
              setSelectedEvent((previous: CalendarEvent | null) =>
                previous
                  ? {
                      ...previous,
                      approval_status: decision,
                      decided_by: authUser?.id ?? currentUserId,
                      decided_at: new Date().toISOString(),
                    }
                  : previous,
              );
              refreshFamilyViews();
            }}
          />
        </View>
      ) : null}
      {selectedEvent?.start_time ? (
        <DateRangeField
          label={translate("calendar.date")}
          value={getEventRange(selectedEvent)}
          onChange={(range) =>
            setSelectedEvent((previous: CalendarEvent | null) =>
              previous ? moveEventToRange(previous, range) : previous,
            )
          }
        />
      ) : null}
      <Field
        label={translate(editingBreak ? "calendar.breakName" : "calendar.event")}
        value={selectedEvent?.activity_name ?? ""}
        onChangeText={(text) =>
          setSelectedEvent((previous: CalendarEvent | null) =>
            previous ? { ...previous, activity_name: text } : previous,
          )
        }
        placeholder={translate("calendar.eventName")}
      />
      {editingBreak ? null : (
      <Field
        label={translate("calendar.location")}
        opens="place"
        value={selectedEvent?.location ?? ""}
        onChangeText={(text) =>
          setSelectedEvent((previous: CalendarEvent | null) =>
            previous ? { ...previous, location: text } : previous,
          )
        }
        placeholder={translate("common.optional")}
      />
      )}
      <Field
        label={translate("calendar.notes")}
        opens="links"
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
      {editingBreak && selectedEvent
        ? renderPause(
            getChosenPeople(selectedEvent.id).map(({ childId }) => childId),
            getEventRange(selectedEvent),
            pausesActivities(selectedEvent),
            () =>
              setSelectedEvent((previous: CalendarEvent | null) =>
                previous
                  ? { ...previous, event_type: breakType(!pausesActivities(previous)) }
                  : previous,
              ),
          )
        : null}
      {editingBreak ? null : (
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
      )}

      {/* The time it is saved with, as the reminder goes by that. */}
      {selectedEvent?.id && !editingBreak && !selectedCancelled &&
      new Date(storedEvent(selectedEvent).start_time) > new Date() ? (
        <EventReminder
          target={{
            kind: "event",
            rows: getPeople(selectedEvent.id).map(({ rowId, name }) => ({ id: rowId, childName: name })),
            title: storedEvent(selectedEvent).activity_name,
            startTimeISO: storedEvent(selectedEvent).start_time,
          }}
        />
      ) : null}

      {selectedEvent?.id && !editingBreak && !selectedCancelled && !isKid ? (
        <EventGuests
          event={{
            ...storedEvent(selectedEvent),
            ids: getPeople(selectedEvent.id).map(({ rowId }) => rowId),
            title: storedEvent(selectedEvent).activity_name || translate("calendar.event"),
          }}
        />
      ) : null}

      {renderMoreToggle(editMore, () => setEditMore((previous) => !previous))}
      {editMore ? (
        <>
          <Button
            label={translate("calendar.copyEvent")}
            variant="secondary"
            icon="copy-outline"
            onPress={() => selectedEvent && copyEvent(selectedEvent)}
          />
          <AppText
            variant="footnote"
            tone="secondary"
            align="center"
            style={{ marginTop: 6, marginBottom: spacing.sm }}
          >
            {translate("calendar.copyEventHint")}
          </AppText>
          {canCancel ? (
            <Button
              label={translate("common.delete")}
              variant="ghost"
              icon="trash-outline"
              style={{ marginBottom: spacing.sm }}
              onPress={handleDeleteEvent}
            />
          ) : null}
          {selectedEvent?.id && !String(selectedEvent.id).startsWith("recurring-") ? (
            <Button
              label={translate("calendar.shareLink")}
              variant="ghost"
              icon="share-outline"
              onPress={() =>
                Share.share({
                  message: `${selectedEvent.activity_name || translate("calendar.event")}: ${eventLink(
                    selectedEvent.id,
                  )}`,
                })
              }
            />
          ) : null}
        </>
      ) : null}
      </>
    ),
  });

  const renderDayCustodyBanner = () => {
    const date = transitionDate ?? selectedDate;
    if (!date) return null;

    const override = getCustodyOverrideForDate(date);
    const pendingRequest = getPendingRequestForDate(date) ?? getPendingRequestForDate(date, lapsedDays);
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
        : translate("custody.noOneScheduled");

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
              {override ? translate("custody.oneOff") : translate("custody.responsibility")}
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
              translate("custody.changeResponsibility")
            }
          >
            <Text
              style={[
                styles.dayCustodyOverrideButtonText,
                { color: theme.tint },
              ]}
            >
              {translate("custody.changeResponsibility")}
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
            {translate("custody.outsideWindow", {
              from: override.start_time,
              until: override.end_time,
            })}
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
        item.occurrence_date === occurrenceDraft.date &&
        !!(item.activity_name || item.start_time || item.end_time),
    );
    const { activityId, date, cancelled } = occurrenceDraft;
    const cancelDay = (next: boolean) =>
      void setCancelled(
        {
          name: occurrenceDraft.name,
          ids: getChosenPeople(activityId).map(({ rowId }) => rowId),
          date,
        },
        next,
      );

    return (
      <Sheet
        visible
        onClose={() => setOccurrenceDraft(null)}
        title={
          getPeople(occurrenceDraft.activityId).length > 1
            ? translate("calendar.thisDate")
            : translate("calendar.occurrenceTitle", {
                name: personal ? translate("personal.me") : resolvedChildName,
              })
        }
        subtitle={translate("calendar.occurrenceSubtitle", {
          date: new Date(
            `${occurrenceDraft.date}T12:00:00`,
          ).toLocaleDateString(getLocale(), {
            weekday: "long",
            month: "long",
            day: "numeric",
          }),
        })}
        footer={
          cancelled ? (
            renderTakeBack(cancelDay)
          ) : (
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <HoldButton
              label={translate("calendar.holdToCancel")}
              icon="ban-outline" tone="danger"
              style={{ flex: 3 }}
              onHeld={() => cancelDay(true)}
            />
            <Button
              label={translate("common.save")}
              style={{ flex: 2 }}
              onPress={saveOccurrence}
            />
          </View>
          )
        }
      >
        {cancelled ? renderCancelledNote() : null}
        <WhoToChange
          people={getPeople(occurrenceDraft.activityId)}
          leftOut={leftOut}
          onChange={setLeftOut}
        />
        <Field
          label={translate("common.name")}
          value={occurrenceDraft.name}
          onChangeText={(name) =>
            setOccurrenceDraft((draft) => (draft ? { ...draft, name } : draft))
          }
        />
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <TimeField
              label={translate("custody.fromTime")}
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
              label={translate("custody.toTime")}
              value={occurrenceDraft.end}
              onChange={(end) =>
                setOccurrenceDraft((draft) =>
                  draft ? { ...draft, end } : draft,
                )
              }
            />
          </View>
        </View>
        {cancelled ? null : (
          <EventReminder
            target={{
              kind: "activity",
              rows: getPeople(activityId).map(({ rowId }) => ({ id: rowId })),
            }}
          />
        )}
        {hasException ? (
          <Button
            label={translate("calendar.resetSeries")}
            variant="ghost"
            onPress={resetOccurrence}
            style={{ marginBottom: spacing.sm }}
          />
        ) : null}
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <Button
            label={translate("calendar.editSeries")}
            variant="ghost"
            size="sm"
            icon="repeat-outline"
            style={{ flex: 1 }}
            onPress={openSeries}
          />
          <Button
            label={translate("common.copy")}
            variant="ghost"
            size="sm"
            icon="copy-outline"
            style={{ flex: 1 }}
            onPress={() => {
              setOccurrenceDraft(null);
              void copySeries(activityId, date);
            }}
          />
        </View>
      </Sheet>
    );
  };

  const renderPendingRequestCard = (request: CustodyOverrideRequest) => {
    const mine = request.requested_by === currentUserId;
    // Days asked for together are answered together.
    const lapsed = request.status === "lapsed";
    const group = groupOverrideRequests(lapsed ? lapsedDays : overrideRequests).find(({ requests }) =>
      requests.some(({ id }) => id === request.id),
    );
    if (!group) return null;
    const ids = group.requests.map(({ id }) => id);
    return (
      <OverrideRequestCard
        group={group}
        mode={lapsed ? "lapsed" : mine ? "outgoing" : "incoming"}
        childName={group.childIds
          .map(
            (id) => childOptions.find((option) => option.id === id)?.name.trim() ?? resolvedChildName,
          )
          .join(", ")}
        requesterName={
          request.requested_by
            ? getParentNameForUser(request.requested_by)
            : translate("child.guardian")
        }
        nameOf={(userId) => parents.find((parent) => parent.id === userId)?.name}
        busy={overrideRequestBusy}
        onApprove={() =>
          runOverrideRequestAction(() =>
            decideOverrideRequests(ids, "approved"),
          )
        }
        onDecline={() =>
          runOverrideRequestAction(() =>
            decideOverrideRequests(ids, "rejected"),
          )
        }
        onWithdraw={() =>
          runOverrideRequestAction(() => cancelOverrideRequests(ids))
        }
        onSuggestTime={() => {
          setOverrideModalVisible(false);
          onLeave?.();
          router.push({ pathname: "/inbox", params: { suggest: request.id } });
        }}
      />
    );
  };

  const renderChildChoice = (withMe = false) =>
    childOptions.length > 1 || (withMe && childOptions.length > 0) ? (
      <View style={{ marginBottom: spacing.sm }}>
        <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
          {translate(
            copying && addEventModalVisible
              ? "calendar.copyTo"
              : withMe
                ? "personal.who"
                : "custody.chooseChildren",
          )}
        </AppText>
        <View
          // One load at a time, so a slow one cannot overwrite the next.
          pointerEvents={target && !overrideReady ? "none" : "auto"}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}
        >
          {childOptions.length + (withMe ? 1 : 0) > 1 ? (
            <Chip
              label={translate("calendar.allChildren")}
              selected={everyoneChosen}
              onPress={toggleEveryone}
            />
          ) : null}
          {childOptions.map((option) => (
            <Chip
              key={option.id}
              label={option.name}
              selected={chosenChildIds.includes(option.id)}
              onPress={() => toggleChosenChild(option)}
            />
          ))}
          {withMe ? (
            <Chip label={translate("personal.me")} selected={forMe} onPress={toggleMe} />
          ) : null}
        </View>
        {withMe && forMe ? (
          <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
            {translate(onlyMe ? "personal.hint" : "todo.mineHint")}
          </AppText>
        ) : null}
      </View>
    ) : null;

  // The same line under both titles, so switching moves nothing.
  const firstPickedDay = parseLocalDateInput(overrideRange.from);
  const pickedDays =
    firstPickedDay && countRangeDays(overrideRange) === 1
      ? firstPickedDay.toLocaleDateString(getLocale(), {
          weekday: "long",
          month: "long",
          day: "numeric",
        })
      : formatDateRange(overrideRange);

  const getOverrideForm = (): AddForm => {
    const date = parseLocalDateInput(overrideRange.from);
    const rangeDays = countRangeDays(overrideRange);
    const severalDays = rangeDays > 1;
    const formatDay = (value: string) =>
      parseLocalDateInput(value)?.toLocaleDateString(getLocale(), {
        weekday: "short",
        day: "numeric",
        month: "short",
      }) ?? value;
    const existingOverride = severalDays || severalChildren ? null : getCustodyOverrideForDate(date);
    const pendingRequest =
      overrideRequests.find(
        (request) =>
          chosenChildIds.includes(request.child_id) && isInRange(overrideRange, request.date),
      ) ?? null;
    // The other guardian already proposed something for this day: decide on it
    // before sending a competing one.
    const blockedByOtherRequest =
      !!pendingRequest && pendingRequest.requested_by !== currentUserId;

    if (overrideReady) {
      lastOverrideView.current = {
        guardians: parents,
        approval: approvalNeeded
          ? translate("custody.needsApproval", { names: otherGuardianNames() })
          : translate("custody.noApproval"),
      };
    }
    // Until every child's guardians are known, it is not clear who to ask.
    const ready = overrideReady && (!severalChildren || !!childrenGuardians);
    const asksFirst = !ready || chosenChildIds.some(childNeedsApproval);
    const guardians = lastOverrideView.current.guardians.filter(
      (guardian) => guardian.id !== soleHolder && (!sharedIds || sharedIds.includes(guardian.id)),
    );
    const chosenChildren = childOptions.filter((option) => chosenChildIds.includes(option.id));
    const sameApprovers =
      new Set(chosenChildIds.map((id) => approverNames([id]))).size === 1 &&
      chosenChildIds.every(childNeedsApproval);
    const approval =
      severalChildren && childrenGuardians
        ? sameApprovers
          ? translate("custody.needsApproval", { names: approverNames(chosenChildIds) })
          : translate("custody.needsApprovalEach", {
            list: chosenChildren
              .map((option) => {
                const names = (childrenGuardians[option.id] ?? [])
                  .filter((guardian) => guardian.id !== currentUserId)
                  .map((guardian) => guardian.name);
                return `${option.name.trim()} (${names.join(", ") || "–"})`;
              })
              .join(", "),
          })
        : lastOverrideView.current.approval;

    const personOf = (id: string) => {
      if (id === NO_ONE_ID) return { name: translate("custody.nobodyScheduled"), color: colors.inkSecondary };
      if (id.startsWith(OTHER_PREFIX)) {
        return { name: id.slice(OTHER_PREFIX.length), color: colors.inkSecondary };
      }
      const parent = parents.find((item) => item.id === id);
      const name =
        parent?.name ??
        Object.values(childrenGuardians ?? {})
          .flat()
          .find((item) => item.id === id)?.name;
      return {
        name: name || translate("child.guardian"),
        color: parent?.color ?? colors.inkSecondary,
      };
    };
    const takesOver =
      overrideDraft.assignment === "other"
        ? overrideDraft.label.trim()
          ? { name: overrideDraft.label.trim(), color: colors.inkSecondary }
          : null
        : overrideDraft.parentId
          ? personOf(overrideDraft.parentId)
          : null;

    const renderPerson = (key: string, person: { name: string; color: string }) => (
      <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <View
          style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: person.color }}
        />
        <AppText variant="callout" weight="600" style={{ flexShrink: 1 }}>
          {person.name}
        </AppText>
      </View>
    );
    // One line when the children are with the same people, otherwise one per child.
    const sameHolders = holdersNow?.every(
      (item) => item.holders.join() === holdersNow[0].holders.join(),
    );
    const renderResponsibility = () => (
      <View style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
        <AppText variant="label" tone="secondary">
          {translate("custody.responsibleNow")}
        </AppText>
        {holdersNow?.length ? null : (
          <AppText variant="callout" tone="secondary">
            –
          </AppText>
        )}
        {(sameHolders ? holdersNow?.slice(0, 1) : holdersNow)?.map((item) => (
          <View
            key={item.childId}
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              columnGap: spacing.md,
              rowGap: spacing.xs,
            }}
          >
            {sameHolders ? null : (
              <AppText variant="callout" tone="secondary">
                {childOptions.find((option) => option.id === item.childId)?.name.trim()}
              </AppText>
            )}
            {(item.holders.length > 0 ? item.holders : [NO_ONE_ID]).map((id) =>
              renderPerson(id, personOf(id)),
            )}
          </View>
        ))}
      </View>
    );

    // What is chosen under "More options" is never hidden when it is folded.
    const chosenMore = [
      overrideDraft.assignment === "other" ? overrideDraft.label.trim() : null,
      overrideDraft.allDay ? null : `${overrideDraft.startTime}–${overrideDraft.endTime}`,
      handoverChosen
        ? getHandoverLabel(overrideHandover, overrideDraft.allDay, overrideDraft.startTime)
        : null,
      overrideDraft.note.trim() ? `“${overrideDraft.note.trim()}”` : null,
    ].filter(Boolean);

    const renderSomeoneElse = () => (
      <Field
        label={translate("custody.orSomeoneElse")}
        value={overrideDraft.label}
        onChangeText={(label) =>
          updateOverrideDraft({
            assignment: label.trim() ? "other" : "parent",
            parentId: null,
            label,
          })
        }
        placeholder={translate("custody.orSomeoneElsePlaceholder")}
        autoCapitalize="words"
        maxLength={60}
        containerStyle={{ marginBottom: 0 }}
      />
    );

    // The example under the handover: who the child would come from, and go to.
    const renderHandover = () => {
      // Always asked, also before anyone is chosen, so it is never missed.
      const to = takesOver ?? {
        name: translate("custody.takesOverUnset"),
        color: colors.inkSecondary,
      };
      const givers = holdersNow
        ? getGivers(
            holdersNow,
            overrideDraft.assignment === "parent" ? overrideDraft.parentId : null,
          ).map(personOf)
        : [];
      const from = {
        name: givers.map((giver) => giver.name).join(", ") || "–",
        color: givers.length === 1 ? givers[0].color : colors.inkSecondary,
      };
      return (
        <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
          <HandoverEditor
            rule={
              overrideDraft.allDay
                ? overrideHandover
                : { ...overrideHandover, time: overrideDraft.startTime }
            }
            timeGiven={!overrideDraft.allDay}
            onChange={(rule) =>
              // Keep the time chosen for whole days for when they come back.
              setOverrideHandover(
                overrideDraft.allDay ? rule : { ...rule, time: overrideHandover.time },
              )
            }
            from={from}
            to={to}
            withNote={false}
          />
          {handoverChosen && overrideDraft.allDay ? (
            <AppText variant="footnote" tone="secondary">
              {translate("custody.handoverBack")}
            </AppText>
          ) : null}
        </View>
      );
    };

    return {
      onClose: () => setOverrideModalVisible(false),
      title:
        translate("custody.changeResponsibility") +
        (overrideFromAdd
          ? ""
          : severalChildren
            ? ` · ${chosenChildren.map((option) => option.name.trim()).join(", ")}`
            : target
              ? ` · ${resolvedChildName}`
              : ""),
      footer: (
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            {existingOverride ? (
              <Button
                label={translate("common.remove")}
                variant="danger"
                style={{ flex: 1 }}
                loading={overrideSaving}
                disabled={blockedByOtherRequest || !overrideReady}
                onPress={removeCustodyOverride}
              />
            ) : (
              // Three do not fit, and the cross at the top closes it too.
              <Button
                label={translate("common.cancel")}
                variant="secondary"
                style={{ flex: 1 }}
                disabled={overrideSaving}
                onPress={() => setOverrideModalVisible(false)}
              />
            )}
            <Button
              label={
                asksFirst ? translate("custody.sendRequest") : translate("common.save")
              }
              style={{ flex: 2 }}
              loading={overrideSaving}
              disabled={blockedByOtherRequest || !ready}
              onPress={saveCustodyOverride}
            />
          </View>
      ),
      children: (
        <>
        {overrideFromAdd ? renderAddChoice("responsibility") : null}
        <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
          {translate("custody.temporaryHint")}
        </AppText>
        {renderChildChoice()}
        <View
          pointerEvents={overrideReady ? "auto" : "none"}
          accessibilityElementsHidden={!overrideReady}
          importantForAccessibility={overrideReady ? "auto" : "no-hide-descendants"}
          style={{ opacity: overrideReady ? 1 : 0.4 }}
        >
        {pendingRequest ? (
          <View style={{ marginBottom: spacing.md }}>
            {renderPendingRequestCard(pendingRequest)}
          </View>
        ) : null}
        <DateRangeField
          label={translate("custody.whichDays")}
          value={overrideRange}
          onChange={setOverrideRange}
        />
        {/* Who has them and who can take over depends on the child. */}
        {target ? (
        <>
        {renderResponsibility()}
        <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
          {translate("custody.whoTakesOver")}
        </AppText>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: spacing.sm,
            // Nobody to show until the child has loaded; the form keeps its height.
            minHeight: guardians.length > 0 || !ready ? 28 : undefined,
          }}
        >
          {guardians.map((parent) => (
            <Chip
              key={parent.id}
              label={parent.name}
              color={parent.color}
              selected={
                overrideDraft.assignment === "parent" && overrideDraft.parentId === parent.id
              }
              onPress={() =>
                updateOverrideDraft({ assignment: "parent", parentId: parent.id, label: "" })
              }
            />
          ))}
        </View>
        {sharedIds && sharedIds.length < linkedGuardians.length ? (
          <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
            {translate("custody.sharedGuardiansOnly")}
          </AppText>
        ) : null}
        {ready && guardians.length === 0 ? renderSomeoneElse() : null}
        <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
          {approval}
        </AppText>

        {renderMoreToggle(overrideMore, () => setOverrideMore((previous) => !previous))}
        {!overrideMore && chosenMore.length > 0 ? (
          <AppText variant="footnote" tone="secondary">
            {chosenMore.join(" · ")}
          </AppText>
        ) : null}

        {overrideMore ? (
        <>
        {!ready || guardians.length > 0 ? renderSomeoneElse() : null}

        <AppText
          variant="label"
          tone="secondary"
          style={{ marginTop: spacing.sm, marginBottom: 4 }}
        >
          {translate(severalDays ? "custody.whichTimes" : "custody.howLong")}
        </AppText>
        <Segmented
          options={[
            {
              value: "whole",
              label: translate(severalDays ? "custody.wholeDays" : "custody.wholeDay"),
            },
            {
              value: "part",
              label: translate(severalDays ? "custody.withTimes" : "custody.partOfDay"),
            },
          ]}
          value={overrideDraft.allDay ? "whole" : "part"}
          onChange={(value) => updateOverrideDraft({ allDay: value === "whole" })}
        />

        {overrideDraft.allDay ? null : (
          <View style={{ marginTop: spacing.md }}>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <TimeField
                label={
                  severalDays
                    ? translate("custody.fromTimeOn", { date: formatDay(overrideRange.from) })
                    : translate("custody.fromTime")
                }
                value={overrideDraft.startTime}
                onChange={(value) => updateOverrideDraft({ startTime: value })}
                style={{ flex: 1, marginBottom: spacing.sm }}
              />
              <TimeField
                label={
                  severalDays
                    ? translate("custody.toTimeOn", { date: formatDay(overrideRange.to) })
                    : translate("custody.toTime")
                }
                value={overrideDraft.endTime}
                onChange={(value) => updateOverrideDraft({ endTime: value })}
                style={{ flex: 1, marginBottom: spacing.sm }}
              />
            </View>
            {severalDays ? null : (
              <AppText variant="footnote" tone="secondary">
                {translate("custody.partOfDayHint")}
              </AppText>
            )}
          </View>
        )}

        {severalDays ? (
          <AppText variant="callout" weight="600" style={{ marginTop: spacing.md }}>
            {translate("custody.rangeSummary", {
              count: String(rangeDays),
              from: `${formatDay(overrideRange.from)}${overrideDraft.allDay ? "" : ` ${overrideDraft.startTime}`}`,
              to: `${formatDay(overrideRange.to)}${overrideDraft.allDay ? "" : ` ${overrideDraft.endTime}`}`,
            })}
          </AppText>
        ) : null}

        {renderHandover()}

        <View style={{ marginTop: spacing.md }}>
          <Field
            label={translate("custody.handoverNote")}
            value={overrideDraft.note}
            onChangeText={(text) => updateOverrideDraft({ note: text })}
            placeholder={translate("custody.handoverPlaceholder")}
            multiline
            style={{ minHeight: 72, textAlignVertical: "top" }}
            containerStyle={{ marginBottom: 0 }}
          />
        </View>
        </>
        ) : null}
        </>
        ) : null}
        </View>
        </>
      ),
    };
  };


  const { data: past = [] } = usePastActivities(authUser?.id, addEventModalVisible && !copying);
  const suggestions =
    copying || suggestionUsed
      ? []
      : suggestActivities(
          past.filter(({ childId }) =>
            childId === null ? offerPersonal : childOptions.some(({ id }) => id === childId),
          ),
          reading.read?.name ?? newEventName,
          chosenChildIds,
        );
  const isAllDay = (item: PastActivity) => item.start === "00:00" && item.end === "23:59";
  const suggestionDetails = (item: PastActivity) =>
    [
      isAllDay(item)
        ? translate("calendar.allDay")
        : item.start && item.end
          ? `${item.start}–${item.end}`
          : null,
      item.childId === null
        ? translate("personal.me")
        : childOptions.find(({ id }) => id === item.childId)?.name.trim(),
      item.location,
    ]
      .filter(Boolean)
      .join(" · ");

  /** Same time and place as before. A child already chosen stays, and so do the days. */
  const fillInFrom = (item: PastActivity) => {
    setNewEventName(item.name);
    setSuggestionUsed(true);
    // The time just written goes before the one it had last time.
    const keepsTime = !!reading.read?.start;
    reading.forget();
    if (item.start && item.end && !keepsTime) {
      setNewEventAllDay(isAllDay(item));
      if (!isAllDay(item)) {
        setStartTime(item.start);
        setEndTime(item.end);
      }
    }
    if (item.location) setNewEventLocation(item.location);
    if (target || forMe) return;
    if (item.childId === null) {
      toggleMe();
      return;
    }
    const option = childOptions.find(({ id }) => id === item.childId);
    if (option) toggleChosenChild(option);
  };

  /** Rarely needed, so it is one of the options of an event and not a choice of its own. */
  const renderBreakSwitch = () => (
    <View style={{ marginTop: addingBreak ? spacing.sm : 0 }}>
      {renderSwitch(
        translate("calendar.breakSwitch"),
        addingBreak,
        () => setAddingBreak((previous) => !previous),
        translate("calendar.breakSwitchHint"),
      )}
    </View>
  );

  const getEventForm = (): AddForm => {
    const days = countRangeDays(overrideRange);
    const repeatDays = chosenRepeatDays;
    // One long event, from a time on the first day to a time on the last.
    const spansDays = days > 1 && newEventRepeat === "none";
    const shortDay = (value: string) =>
      parseLocalDateInput(value)?.toLocaleDateString(getLocale(), {
        day: "numeric",
        month: "short",
      }) ?? "";
    const firstDay = parseLocalDateInput(overrideRange.from);
    // The second week in a row it is a series, and is entered once.
    const offersWeekly =
      !copying &&
      (!forMe || canRepeatOwn) &&
      days === 1 &&
      (newEventRepeat === "none" || newEventRepeat === "weekly") &&
      firstDay !== null &&
      wasWeekBefore(past, {
        name: reading.read?.name ?? newEventName,
        childIds: [...chosenChildIds, ...(forMe ? [null] : [])],
        date: firstDay,
        start: newEventAllDay ? "00:00" : startTime,
      });
    const repeatOptions = [
      { value: "none", label: translate("calendar.once") },
      { value: "weekly", label: translate("calendar.everyWeek") },
      { value: "biweekly", label: translate("calendar.biweekly") },
      { value: "monthly", label: translate("calendar.monthly") },
    ] as const;
    // What is chosen under "More options" is never hidden when it is folded.
    const chosenMore = [
      // The switch says it already.
      newEventRepeat === "none" || offersWeekly
        ? null
        : repeatOptions.find((option) => option.value === newEventRepeat)?.label,
      newEventLocation.trim(),
      newEventNotes.trim() ? `“${newEventNotes.trim()}”` : null,
      newEventAlertMinutes === null ? null : formatAlertLabel(newEventAlertMinutes),
    ].filter(Boolean);
    return {
      onClose: () => {
        setAddEventModalVisible(false);
        resetAddEventForm();
      },
      doneLabel: translate("common.done"),
      title: translate(
        copying ? "calendar.copyEvent" : addingBreak ? "calendar.newBreak" : "calendar.newEvent",
      ),
      footer: (
        <Button
          label={translate(
            copying ? "copy.save" : addingBreak ? "calendar.addBreak" : "calendar.add",
          )}
          onPress={handleAddEvent}
        />
      ),
      children: (
        <>
        {copying || onEventAdded ? null : renderAddChoice("event")}
        {onEventAdded ? (
          <AppText variant="caption" tone="secondary" style={{ marginBottom: spacing.sm }}>
            {translate("chat.eventHint")}
          </AppText>
        ) : null}
        {renderChildChoice(offerPersonal)}

        <DateRangeField
          label={translate("custody.whichDays")}
          value={overrideRange}
          onChange={(range) => {
            setOverrideRange(range);
            setCopiedDays(null);
          }}
        />

        {addingBreak ? (
          <>
            <Field
              label={translate("calendar.breakName")}
              value={newEventName}
              onChangeText={setNewEventName}
              placeholder={translate("calendar.break")}
              autoCapitalize="sentences"
              containerStyle={{ marginBottom: spacing.sm }}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {BREAK_NAMES.map((key) => {
                const name = translate(key);
                return (
                  <Chip
                    key={key}
                    label={name}
                    selected={newEventName.trim() === name}
                    onPress={() => setNewEventName(name)}
                  />
                );
              })}
            </View>
            {renderPause(chosenChildIds, overrideRange, pausing, () =>
              setPausing((previous) => !previous),
            )}
            {renderBreakSwitch()}
          </>
        ) : (
          <>
        <Field
          label={translate("calendar.event")}
          value={newEventName}
          onChangeText={(text) => {
            setNewEventName(text);
            setSuggestionUsed(false);
            if (copying) return;
            reading.onChangeText(text);
            // A child named in it is who it is for, unless somebody is chosen.
            const words = text.toLocaleLowerCase().split(/[\s,.]+/);
            const [first, ...rest] = childOptions.filter(({ name }) =>
              words.includes(name.trim().toLocaleLowerCase()),
            );
            if (!first || target || forMe) return;
            toggleChosenChild(first);
            setExtraChildIds(rest.map(({ id }) => id));
          }}
          placeholder={translate("calendar.eventPlaceholder")}
          autoCapitalize="sentences"
          containerStyle={
            suggestions.length > 0 || reading.read ? { marginBottom: spacing.sm } : undefined
          }
        />
        <ReadAs read={reading.read} onDismiss={reading.dismiss} />
        {suggestions.length > 0 ? (
          <View style={{ marginBottom: spacing.sm }}>
            {suggestions.map((item) => (
              <Pressable
                key={item.name}
                accessibilityRole="button"
                onPress={() => fillInFrom(item)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  minHeight: 48,
                  paddingVertical: 6,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Ionicons name="time-outline" size={20} color={theme.primary} />
                <View style={{ flex: 1 }}>
                  <AppText variant="callout">{item.name}</AppText>
                  <AppText variant="caption" tone="secondary" numberOfLines={1}>
                    {suggestionDetails(item)}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {renderSwitch(translate("calendar.allDay"), newEventAllDay, () =>
          setNewEventAllDay((previous) => !previous),
        )}

        {!newEventAllDay ? (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <TimeField
                label={
                  spansDays
                    ? translate("calendar.startsOn", { date: shortDay(overrideRange.from) })
                    : translate("activities.starts")
                }
                value={startTime}
                onChange={handleStartTimeChange}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TimeField
                label={
                  spansDays
                    ? translate("calendar.endsOn", { date: shortDay(overrideRange.to) })
                    : translate("activities.ends")
                }
                value={endTime}
                onChange={setEndTime}
              />
            </View>
          </View>
        ) : null}

        {offersWeekly
          ? renderSwitch(
              translate("calendar.everyWeek"),
              newEventRepeat === "weekly",
              () => setNewEventRepeat((previous) => (previous === "weekly" ? "none" : "weekly")),
              translate("calendar.sameAsWeekBefore"),
            )
          : null}

        {renderMoreToggle(showMore, () => setShowMore((previous) => !previous))}

        {!showMore && chosenMore.length > 0 ? (
          <AppText variant="footnote" tone="secondary">
            {chosenMore.join(" · ")}
          </AppText>
        ) : null}

        {showMore ? (
          <>
        {copying ? null : renderBreakSwitch()}
        {onlyMe && !canRepeatOwn ? null : (
        <>
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {translate("calendar.repeat")}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {repeatOptions.map((option) => {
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
        </>
        )}
        {newEventRepeat !== "none" && forMe && !canRepeatOwn ? (
          <AppText variant="caption" tone="secondary" style={{ marginBottom: 12 }}>
            {translate("personal.repeatHint")}
          </AppText>
        ) : null}
        {newEventRepeat !== "none" && (!repeatDays || repeatDays.length > 1 || newEventRepeat === "weekly") ? (
          <AppText
            variant="caption"
            tone={repeatDays ? "muted" : "danger"}
            style={{ marginBottom: 12 }}
          >
            {!repeatDays
              ? translate("calendar.repeatRangeLimit")
              : translate(repeatDays.length > 1 ? "calendar.repeatsDays" : "calendar.repeatsEvery", {
                  day: repeatDays.map((day) => dayLabelForIndex[day]).join(", "),
                })}
          </AppText>
        ) : null}
            <Field
              label={translate("calendar.location")}
              opens="place"
              value={newEventLocation}
              onChangeText={setNewEventLocation}
              placeholder={translate("common.optional")}
              autoCapitalize="sentences"
            />
            <Field
              label={translate("calendar.notes")}
              opens="links"
              value={newEventNotes}
              onChangeText={setNewEventNotes}
              placeholder={translate("common.optional")}
              multiline
            />
        <AppText variant="label" tone="secondary" style={{ marginTop: 16, marginBottom: 6 }}>
          {translate("calendar.reminder")}
        </AppText>
            <ReminderChoices value={newEventAlertMinutes} onChange={setNewEventAlertMinutes} />
          </>
        ) : null}
          </>
        )}

        </>
      ),
    };
  };

  const getTodoForm = (): AddForm => ({
    onClose: () => setTodoVisible(false),
    doneLabel: translate("common.done"),
    title: translate("todo.new"),
    footer: todoForm.footer,
    children: (
      <>
        {renderAddChoice("todo")}
        {todoForm.body}
      </>
    ),
  });

  const getCostForm = (): AddForm => ({
    onClose: () => setCostVisible(false),
    doneLabel: translate("common.done"),
    title: costForm.title,
    subtitle: costForm.subtitle,
    footer: costForm.footer,
    children: (
      <>
        {renderAddChoice("cost")}
        {costForm.body}
      </>
    ),
  });

  // While the sheet slides away it keeps showing the form that was closed.
  if (editEventModalVisible) lastForm.current = "edit";
  else if (overrideModalVisible) lastForm.current = "responsibility";
  else if (todoVisible) lastForm.current = "todo";
  else if (costVisible) lastForm.current = "cost";
  else if (addEventModalVisible) lastForm.current = "event";
  const addForm =
    lastForm.current === "edit"
      ? getEditForm()
      : lastForm.current === "responsibility"
        ? getOverrideForm()
        : lastForm.current === "todo"
          ? getTodoForm()
          : lastForm.current === "cost"
            ? getCostForm()
            : getEventForm();

  // iOS only presents a modal on top of another when it is nested inside it, so
  // the forms move into the day view while that one is open.
  const sheets = (
    <>
      {/* One sheet for all of them: choosing the other one only changes what is in it. */}
      <Sheet
        visible={formOpen || editEventModalVisible}
        scrollKey={lastForm.current === "edit" ? "edit" : "add"}
        // No fixed height: as low as what is in it, so everything is near the thumb.
        {...addForm}
      />

      {renderOccurrenceSheet()}
      {ownSeries ? (
        <SeriesSheet
          people={ownSeries}
          onClose={() => setOwnSeries(null)}
          onChanged={() => {
            void fetchRecurringActivities();
            refreshFamilyViews();
          }}
        />
      ) : null}

      {/* Custody Schedule Modal */}
      <Sheet
        visible={custodyModalVisible || custodyLoading}
        // As tall while it loads, so nothing jumps.
        tall
        onClose={custodyLoading ? () => setInitialModeHandled(true) : closeCustodyModal}
        title={`${translate("calendar.custodyTitle")} · ${resolvedChildName}`}
        subtitle={
          custodyLoading
            ? undefined
            : parents.length === 0
            ? translate("calendar.noGuardians")
            : linkedGuardians.length > 1
              ? translate("calendar.proposalsInfo")
              : translate("calendar.assignDays")
        }
        footer={
          // Somebody waits for an answer, and this button does not give it.
          custodyLoading ||
          (custodyChangeRequests.length > 0 && !counteringId && !hasUnsavedCustodyChanges()) ? undefined : (
            <>
              {isCustodySaved ? (
                <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
                  {translate("family.alreadySaved")}
                </AppText>
              ) : null}
              <Button
                label={translate(
                  isCustodySaved
                    ? "common.done"
                    : linkedGuardians.length > 1
                      ? "calendar.sendProposal"
                      : "calendar.saveSchedule",
                )}
                onPress={isCustodySaved ? closeCustodyModal : saveCustodySchedules}
              />
            </>
          )
        }
      >

            {!custodyLoading && ownPendingProposal && custodyChangeRequests.length === 0 ? (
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
                  {translate("custody.proposalWaiting")}
                </Text>
                <Text
                  style={[
                    styles.changeRequestText,
                    { color: isDarkMode ? theme.textSecondary : theme.textLight },
                  ]}
                >
                  {translate("custody.proposalWaitingBody")}
                </Text>
              </View>
            ) : null}

            {!custodyLoading && ownProposalAnswer && !ownPendingProposal && custodyChangeRequests.length === 0 ? (
              <View
                accessible
                style={{
                  flexDirection: "row",
                  gap: spacing.sm,
                  padding: spacing.md,
                  marginBottom: spacing.lg,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: ownProposalAnswer.approved ? colors.primary : colors.danger,
                  backgroundColor: colors.surface,
                }}
              >
                <Ionicons
                  name={ownProposalAnswer.approved ? "checkmark-circle" : "close-circle"}
                  size={20}
                  color={ownProposalAnswer.approved ? colors.primary : colors.danger}
                />
                <View style={{ flex: 1 }}>
                  <AppText variant="callout" weight="600">
                    {translate(
                      ownProposalAnswer.approved
                        ? "custody.answerApproved"
                        : "custody.answerRejected",
                      {
                        date: new Date(ownProposalAnswer.date).toLocaleDateString(getLocale(), {
                          day: "numeric",
                          month: "long",
                        }),
                      },
                    )}
                  </AppText>
                  <AppText variant="footnote" tone="secondary">
                    {translate(
                      ownProposalAnswer.approved
                        ? "custody.answerApprovedBody"
                        : "custody.answerRejectedBody",
                    )}
                  </AppText>
                </View>
              </View>
            ) : null}

            {counteringId ? (
              <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.md }}>
                {translate("talk.changeHint")}
              </AppText>
            ) : null}

            {(custodyLoading || counteringId ? [] : custodyChangeRequests).map((request) => (
              <View
                key={request.id}
                style={{
                  gap: spacing.md,
                  padding: spacing.md,
                  marginBottom: spacing.xl,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: colors.primary,
                  backgroundColor: colors.surface,
                }}
              >
                <AppText variant="subhead" accessibilityRole="header">
                  {translate("custody.proposedBy", {
                    name: getParentNameForUser(request.requested_by),
                  })}
                </AppText>
                <HouseholdNotice
                  userId={authUser?.id ?? currentUserId ?? undefined}
                  name={getParentNameForUser(request.requested_by)}
                  proposal={request.proposed_schedules}
                  requestedBy={request.requested_by}
                  childIds={[request.child_id]}
                  requestIds={[request.id]}
                  disabled={custodyRequestBusy}
                  onDone={() => {
                    void fetchCustodyChangeRequests();
                    refreshFamilyViews();
                    setCustodyModalVisible(false);
                  }}
                />
                <ScheduleInWords
                  drafts={request.proposed_schedules}
                  guardians={parents}
                  currentUserId={authUser?.id ?? currentUserId ?? undefined}
                />
                {loadedChildId === resolvedChildId ? (
                  <ScheduleComparison
                    current={custodySchedules}
                    proposal={request.proposed_schedules}
                    guardians={parents}
                    currentUserId={authUser?.id ?? currentUserId ?? undefined}
                  />
                ) : null}
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  <Button
                    label={translate("talk.suggestOther")}
                    variant="secondary"
                    disabled={custodyRequestBusy}
                    onPress={() => suggestSomethingElse(request)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label={translate("custody.approve")}
                    disabled={custodyRequestBusy}
                    onPress={() => approveCustodyChangeRequest(request)}
                    style={{ flex: 1 }}
                  />
                </View>
                <Button
                  label={translate("custody.reject")}
                  variant="ghost"
                  size="sm"
                  disabled={custodyRequestBusy}
                  onPress={() => rejectCustodyChangeRequest(request.id)}
                />
              </View>
            ))}

            {custodyLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
            ) : parents.length === 0 ? (
              <View style={styles.emptyState}>
                <Text
                  style={[
                    styles.emptyStateText,
                    {
                      color: isDarkMode ? theme.textSecondary : theme.textLight,
                    },
                  ]}
                >
                  {translate("custody.addGuardiansHint")}
                </Text>
              </View>
            ) : (
              <View>
                {custodyPeople.length > 1 ? (
                  <>
                    <PageTip tip="custody" style={{ marginBottom: spacing.md }} />
                    <CustodyMonth
                      userId={viewerId}
                      childId={resolvedChildId}
                      guardians={custodyPeople.map((person) => ({
                        ...person,
                        name:
                          person.id === viewerId
                            ? translate("custody.youLabel")
                            : person.name.trim(),
                      }))}
                      schedules={custodyRows}
                      startsOn={rollingPlan?.start}
                      onPressDay={(date, change) => openTemporaryChange(date, change ?? null)}
                    />
                    <CustodyPlanEditor
                      childName={resolvedChildName.trim()}
                      guardians={custodyPeople}
                      currentUserId={viewerId}
                      drafts={custodyDrafts}
                      onChange={setCustodyDrafts}
                      rolling={rollingPlan}
                      onRollingChange={setRollingPlan}
                      handover={handoverRule}
                      onHandoverChange={setHandoverRule}
                    />
                    {hasUnsavedCustodyChanges() ? (
                      <Button
                        label={translate("custody.undoChanges")}
                        icon="arrow-undo-outline"
                        variant="secondary"
                        onPress={initializeCustodyDrafts}
                        style={{ marginBottom: spacing.sm }}
                      />
                    ) : null}
                    {rollingPlan ? null : (
                      <Button
                        label={translate("custody.moreOptions")}
                        icon={custodyDetailsOpen ? "chevron-up" : "chevron-down"}
                        iconPosition="right"
                        variant="ghost"
                        onPress={() => setCustodyDetailsOpen((open) => !open)}
                        style={{ marginBottom: spacing.lg }}
                      />
                    )}
                  </>
                ) : null}
                {(custodyDetailsOpen && !rollingPlan ? parents : []).map((parent) => {
                  const draft = custodyDrafts[parent.id] || {
                    days: [],
                    dayTimeRanges: {},
                    weekPattern: "all" as WeekPattern,
                  };
                  return (
                    <CustodyDayTimes
                      key={parent.id}
                      guardian={parent}
                      draft={draft}
                      dayLabels={dayLabelForIndex}
                      onWeekPattern={(pattern) => setDraftWeekPattern(parent.id, pattern)}
                      onToggleDay={(day) => toggleCustodyDay(parent.id, day)}
                      onTime={(day, field, value) =>
                        updateDraftTime(parent.id, day, field, value)
                      }
                    />
                  );
                })}
              </View>
            )}
      </Sheet>
    </>
  );

  return (
    <>
      <Modal
        visible={dayVisible}
        animationType="slide"
        onRequestClose={() => setDayVisible(false)}
      >
        {loading ? (
          <View style={[styles.container, styles.centered, { backgroundColor: theme.background }]}>
            <ActivityIndicator color={theme.tint} />
          </View>
        ) : (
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
              <ScreenHeader
                title={
                  (transitionDate ?? selectedDate)?.toLocaleDateString(getLocale(), {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  }) ?? ""
                }
                subtitle={resolvedChildName}
                hideBell
                showBack
                onBack={() => setDayVisible(false)}
                right={
                  <IconButton
                    icon="add"
                    label={translate("calendar.addOrChange")}
                    onPress={() => {
                      if (isDayTransitioningRef.current) return;
                      openAddForm(selectedDate ?? new Date());
                    }}
                  />
                }
                style={{ paddingTop: insets.top + spacing.sm }}
              />
              {hasCustody ? renderDayCustodyBanner() : null}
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
        )}
        {dayVisible ? sheets : null}
        <ToastHost />
      </Modal>
      {dayVisible ? null : sheets}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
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
  // Day View Styles
  dayViewContentViewport: {
    flex: 1,
    overflow: "hidden",
    position: "relative",
  },
  dayViewPage: {
    ...StyleSheet.absoluteFillObject,
  },
  // FAB Styles
  // Custody Modal Styles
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
});
