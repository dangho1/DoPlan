import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useJoinedInvites } from "@/hooks/queries/useJoinedInvites";
import { useCalendarInbox } from "@/hooks/queries/useCalendarInbox";
import { useAnsweredOverrideRequests } from "@/hooks/queries/useCustodyOverrideRequests";
import { useChildren } from "@/hooks/queries/useChildren";
import { useMyPayments, type ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useFriendRequests, useSentRequests } from "@/hooks/queries/useFriendships";
import { useLapsedRequests } from "@/hooks/queries/useLapsedRequests";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { ReminderKind } from "@/lib/reminders";
import {
  getCounteredRequest,
  groupOverrideRequests,
  type OverrideRequestGroup,
} from "@/lib/calendar/custodyRequests";
import {
  getPaymentChildren,
  getPaymentStatus,
  isLapsedPayment,
  isPaid,
  isPaymentToAnswer,
} from "@/lib/settleUp";
import { activityKey, groupSentTogether, isNewAnswer, groupAnsweredSchedules } from "@/lib/sentTogether";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { getChanges, splitByNotice, type Change, type ChangeRow } from "@/lib/changes";
import { useNotificationPreferences } from "@/hooks/queries/useNotificationPreferences";
import { supabase } from "@/lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

/** How long an answer stays in the list. */
const ANSWERED_DAYS = 14;

/** A payment is not something to be reminded about. */
export type InboxKind = ReminderKind | "payment";

/**
 * What the bell counts: what only this user can answer, answers not seen yet and
 * what others have added or changed. What is "only in the list" is `quietChanges`.
 */
export function useInboxCount(): {
  toAnswer: number;
  newAnswers: number;
  newChanges: number;
  quietChanges: number;
} {
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const childIds = children.map((child) => child.id);
  const calendar = useCalendarInbox(childIds, user?.id);
  const { answered, payments } = useAnswers(user?.id, childIds, calendar);
  const { data: seenAt } = useSeenAt("answers", user?.id);
  const changes = useChanges(user?.id);
  const { data: changesSeenAt } = useSeenAt("changes", user?.id);
  const { data: preferences } = useNotificationPreferences(user?.id);
  const { told, quiet } = splitByNotice(changes, preferences);
  const { alone: invites } = useJoinedInvites(user?.id);
  const { data: friends = [] } = useFriendRequests(user?.id);
  return {
    toAnswer:
      calendar.toAnswer +
      invites.length +
      friends.length +
      payments.filter((payment) => isPaymentToAnswer(payment, user?.id)).length,
    newAnswers: countNewAnswers(answered, seenAt),
    newChanges: countNewChanges(told, changesSeenAt),
    quietChanges: countNewChanges(quiet, changesSeenAt),
  };
}

/** Another time back already counts as something to answer. */
export const countNewAnswers = (
  answered: readonly AnsweredRequest[],
  seenAt: string | null | undefined,
) =>
  // Undefined while it is read from the phone.
  seenAt === undefined
    ? 0
    : answered.filter((item) => !item.countered && isNewAnswer(item.answeredAt, seenAt)).length;

export const countNewChanges = (changes: readonly Change[], seenAt: string | null | undefined) =>
  seenAt === undefined
    ? 0
    : changes.filter((change) => isNewAnswer(change.createdAt, seenAt)).length;

type SeenList = "answers" | "changes";

const seenKey = (list: SeenList, userId: string) => `doplan-${list}-seen-${userId}`;

/** The newest one that was there when the list was last looked at. */
export function useSeenAt(list: SeenList, userId: string | undefined) {
  return useQuery({
    queryKey: [`${list}SeenAt`, userId],
    queryFn: () => AsyncStorage.getItem(seenKey(list, userId!)),
    enabled: !!userId,
    networkMode: "always",
    staleTime: Infinity,
  });
}

export function useMarkSeen(list: SeenList, userId: string | undefined) {
  const queryClient = useQueryClient();
  return useCallback(
    (seenAt: string) => {
      if (!userId) return;
      queryClient.setQueryData([`${list}SeenAt`, userId], seenAt);
      void AsyncStorage.setItem(seenKey(list, userId), seenAt);
    },
    [queryClient, list, userId],
  );
}

/** What others answered this user: one per question, however many days or children. */
function useAnswers(
  userId: string | undefined,
  childIds: readonly string[],
  calendar: ReturnType<typeof useCalendarInbox>,
) {
  /** Every answered day change for the children, also those others sent. */
  const { data: answeredDays = [] } = useAnsweredOverrideRequests(childIds, ANSWERED_DAYS);
  const { data: rows = [] } = useAnsweredRequests(userId);
  const { data: allPayments = [] } = useMyPayments(userId);
  const answeredGroups = groupOverrideRequests(answeredDays);
  const dayRequests = [
    ...calendar.incomingRequests.flatMap((group) => group.requests),
    ...calendar.outgoingRequests.flatMap((group) => group.requests),
    ...answeredDays,
  ];

  const payments = allPayments.filter((payment) =>
    getPaymentStatus(payment) === "requested",
  );
  const since = Date.now() - ANSWERED_DAYS * 24 * 60 * 60 * 1000;
  const answeredPayments = allPayments.flatMap((payment): AnsweredRequest[] =>
    // Who gets the money hears whether it is paid or refused, and the payer the rest.
    (["pending", "refused"].includes(payment.status)
      ? payment.to_user_id === userId
      : ["confirmed", "declined"].includes(payment.status) && payment.from_user_id === userId) &&
    Date.parse(payment.answered_at ?? payment.created_at) > since
      ? [
          {
            kind: "payment",
            id: payment.id,
            childIds: getPaymentChildren(payment),
            subject: payment.note ?? "",
            payment,
            approved: isPaid(payment),
            answeredBy:
              payment.to_user_id === userId ? payment.from_user_id : payment.to_user_id,
            answeredAt: payment.answered_at ?? payment.created_at,
          },
        ]
      : [],
  );

  const answeredRequests = rows.flatMap((item): AnsweredRequest[] => {
    if (item.kind !== "custody_day") return [item];
    const group = answeredGroups.find(({ requests }) => requests.some(({ id }) => id === item.id));
    if (!group) return [item];
    // Shown where its latest answer is.
    if (rows.find((row) => group.requests.some(({ id }) => id === row.id)) !== item) return [];
    return [
      {
        ...item,
        childIds: group.childIds,
        group,
        countered: dayRequests.some((other) => getCounteredRequest(other, group.requests)),
      },
    ];
  });
  const answered = [...answeredRequests, ...answeredPayments].sort(
    (a, b) => Date.parse(b.answeredAt) - Date.parse(a.answeredAt),
  );
  const lapsedPayments = allPayments.filter(isLapsedPayment);
  return { answered, answeredDays, answeredGroups, dayRequests, payments, lapsedPayments };
}

/** Everything the notifications page lists, for all children. */
export function useInbox() {
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const childIds = children.map((child) => child.id);
  const calendar = useCalendarInbox(childIds, user?.id);
  const answers = useAnswers(user?.id, childIds, calendar);
  const { data: guardians = {} } = useChildGuardians(childIds);
  const { alone: invites } = useJoinedInvites(user?.id);
  const { data: friendRequests = [] } = useFriendRequests(user?.id);
  const { data: sentFriendRequests = [] } = useSentRequests(user?.id);
  const { data: sentInvites = [] } = useSentChildInvites(user?.id);
  const { data: reminders = {} } = useRequestReminders(user?.id);
  const changes = useChanges(user?.id);
  const lapsed = useLapsedRequests(childIds);

  return {
    user,
    children,
    guardians,
    calendar,
    invites,
    friendRequests,
    sentFriendRequests,
    sentInvites,
    ...answers,
    reminders,
    changes,
    lapsed,
  };
}

/** Invitations to share a child that this user sent and nobody answered yet. */
function useSentChildInvites(userId: string | undefined) {
  return useQuery({
    queryKey: ["childInvites", "sent", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("child_guardian_invites")
        .select("id, child_id, email, created_at")
        .eq("invited_by", userId!)
        .eq("status", "pending");
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  });
}

export type AnsweredRequest = {
  kind: InboxKind;
  id: string;
  childIds: string[];
  /** The activity's name, the day (YYYY-MM-DD) or the invited address. */
  subject: string;
  payment?: ExpenseSettlement;
  /** What was proposed, for a custody schedule. */
  schedule?: CustodyDrafts;
  approved: boolean;
  answeredBy: string | null;
  answeredAt: string;
  /** The days it is about, for a change of responsibility. */
  group?: OverrideRequestGroup;
  /** Another time was suggested back. */
  countered?: boolean;
};

/** What others lately answered this user, newest first. */
function useAnsweredRequests(userId: string | undefined) {
  return useQuery({
    queryKey: ["answeredRequests", userId],
    queryFn: async (): Promise<AnsweredRequest[]> => {
      const since = new Date();
      since.setDate(since.getDate() - ANSWERED_DAYS);
      const from = since.toISOString();
      const activityColumns =
        "id, child_id, user_id, created_at, start_time, activity_name, approval_status, decided_by, decided_at";

      const [days, schedules, events, series, invites] = await Promise.all([
        supabase
          .from("custody_override_requests")
          .select("id, child_id, date, status, reviewed_by, reviewed_at")
          .eq("requested_by", userId!)
          // Your own name: it applied at once, nobody was asked.
          .neq("reviewed_by", userId!)
          .neq("status", "pending")
          .gte("reviewed_at", from),
        supabase
          .from("custody_schedule_change_requests")
          .select("id, child_id, status, created_at, reviewed_at, proposed_schedules")
          .eq("requested_by", userId!)
          .neq("status", "pending")
          .gte("reviewed_at", from),
        supabase
          .from("calendar_events")
          .select(activityColumns)
          .eq("user_id", userId!)
          .neq("approval_status", "pending")
          .not("decided_by", "is", null)
          .gte("decided_at", from),
        supabase
          .from("recurring_activities")
          .select(activityColumns)
          .eq("user_id", userId!)
          .neq("approval_status", "pending")
          .not("decided_by", "is", null)
          .gte("decided_at", from),
        supabase
          .from("child_guardian_invites")
          .select("id, child_id, email, status, invited_user_id, responded_at")
          .eq("invited_by", userId!)
          .in("status", ["accepted", "declined"])
          .gte("responded_at", from),
      ]);
      for (const { error } of [days, schedules, events, series, invites]) if (error) throw error;

      const activity =
        (kind: "event" | "activity") =>
        (rows: NonNullable<typeof events.data>): AnsweredRequest => {
          const [row] = rows;
          return {
            kind,
            id: row.id,
            childIds: rows.flatMap(({ child_id }) => child_id ?? []),
            subject: row.activity_name ?? "",
            approved: row.approval_status === "approved",
            answeredBy: row.decided_by,
            answeredAt: row.decided_at ?? "",
          };
        };
      // Answered differently for different children is shown as it is.
      const together = (rows: NonNullable<typeof events.data>) =>
        groupSentTogether(rows, (row) => {
          const key = activityKey(row);
          return key && `${row.approval_status} ${key}`;
        });

      return [
        ...(days.data ?? []).map(
          (row): AnsweredRequest => ({
            kind: "custody_day",
            id: row.id,
            childIds: row.child_id ? [row.child_id] : [],
            subject: row.date,
            approved: row.status === "approved",
            answeredBy: row.reviewed_by,
            answeredAt: row.reviewed_at ?? "",
          }),
        ),
        // The same moment: it applied at once, nobody was asked.
        ...groupAnsweredSchedules(
          (schedules.data ?? []).filter((row) => row.reviewed_at !== row.created_at),
        ).map(
            (rows): AnsweredRequest => {
              const [row] = rows;
              return {
              kind: "custody_schedule",
              id: row.id,
              childIds: rows.map(({ child_id }) => child_id),
              subject: "",
              schedule: (row.proposed_schedules ?? {}) as unknown as CustodyDrafts,
              approved: row.status === "approved",
              answeredBy: null,
              answeredAt: row.reviewed_at ?? "",
            };
            },
          ),
        ...together(events.data ?? []).map(activity("event")),
        ...together(series.data ?? []).map(activity("activity")),
        ...(invites.data ?? []).map(
          (row): AnsweredRequest => ({
            kind: "child_invite",
            id: row.id,
            childIds: row.child_id ? [row.child_id] : [],
            subject: row.email,
            approved: row.status === "accepted",
            answeredBy: row.invited_user_id,
            answeredAt: row.responded_at ?? "",
          }),
        ),
      ].sort((a, b) => Date.parse(b.answeredAt) - Date.parse(a.answeredAt));
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  });
}

/** Postgres and PostgREST codes for a table or function that is not there. */
const NOT_INSTALLED = ["42P01", "42883", "PGRST202", "PGRST205"];

/** What others have changed for the children, one per thing they did. */
export function useChanges(userId: string | undefined): Change[] {
  const { data = NO_CHANGES } = useQuery({
    queryKey: ["changes", userId],
    queryFn: async (): Promise<ChangeRow[]> => {
      const since = new Date();
      since.setDate(since.getDate() - ANSWERED_DAYS);
      const { data: rows, error } = await supabase
        .from("change_log")
        .select("id, child_id, user_id, approved_by, kind, action, subject, details, created_at")
        .neq("user_id", userId!)
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false })
        .limit(500);
      // change_settings.sql has not been run yet.
      if (error && NOT_INSTALLED.includes(error.code)) return [];
      if (error) throw error;
      return rows;
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
    // Not everything that changes is heard of at once, costs for example.
    refetchInterval: 60 * 1000,
  });
  return useMemo(() => getChanges(data, userId), [data, userId]);
}

const NO_CHANGES: ChangeRow[] = [];

/** When each request was last brought up again, by `kind:id`. */
function useRequestReminders(userId: string | undefined) {
  return useQuery({
    queryKey: ["requestReminders", userId],
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase
        .from("request_reminders")
        .select("kind, request_id, sent_at");
      // request_reminders.sql has not been run yet: nothing was ever sent.
      if (error && NOT_INSTALLED.includes(error.code)) return {};
      if (error) throw error;
      return Object.fromEntries(
        data.map((row) => [`${row.kind}:${row.request_id}`, row.sent_at]),
      );
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  });
}

export type ReminderResult = "sent" | "too_soon" | "not_found" | "unavailable";

/** Sends the others a push about a request they have not answered. */
export function useSendReminder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, id }: { kind: ReminderKind; id: string }): Promise<ReminderResult> => {
      const { data, error } = await supabase.rpc("remind_about_request", {
        p_kind: kind,
        p_id: id,
      });
      if (error && NOT_INSTALLED.includes(error.code)) return "unavailable";
      if (error) throw error;
      const status = (data as { status?: string } | null)?.status;
      if (status === "sent" || status === "too_soon" || status === "not_found") return status;
      throw new Error(`remind_about_request: ${status}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["requestReminders"] }),
  });
}
