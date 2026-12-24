import { useChildGuardians, useMyChildInvites } from "@/hooks/queries/useChildInvites";
import { useCalendarInbox } from "@/hooks/queries/useCalendarInbox";
import { useAnsweredOverrideRequests } from "@/hooks/queries/useCustodyOverrideRequests";
import { useChildren } from "@/hooks/queries/useChildren";
import { useFriendRequests, useSentRequests } from "@/hooks/queries/useFriendships";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { ReminderKind } from "@/lib/reminders";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** How long an answer stays in the list. */
const ANSWERED_DAYS = 14;

/** What the bell counts: everything only this user can answer. */
export function useInboxCount(): number {
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { toAnswer } = useCalendarInbox(
    children.map((child) => child.id),
    user?.id,
  );
  const { data: invites = [] } = useMyChildInvites();
  const { data: friends = [] } = useFriendRequests(user?.id);
  return toAnswer + invites.length + friends.length;
}

/** Everything the notifications page lists, for all children. */
export function useInbox() {
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const childIds = children.map((child) => child.id);
  const calendar = useCalendarInbox(childIds, user?.id);
  const { data: answeredDays = [] } = useAnsweredOverrideRequests(childIds, ANSWERED_DAYS);
  const { data: guardians = {} } = useChildGuardians(childIds);
  const { data: invites = [] } = useMyChildInvites();
  const { data: friendRequests = [] } = useFriendRequests(user?.id);
  const { data: sentFriendRequests = [] } = useSentRequests(user?.id);
  const { data: sentInvites = [] } = useSentChildInvites(user?.id);
  const { data: answered = [] } = useAnsweredRequests(user?.id);
  const { data: reminders = {} } = useRequestReminders(user?.id);

  return {
    user,
    children,
    guardians,
    calendar,
    invites,
    friendRequests,
    sentFriendRequests,
    sentInvites,
    answered,
    /** Every answered day change for the children, also those others sent. */
    answeredDays,
    reminders,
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
  kind: ReminderKind;
  id: string;
  childId: string | null;
  /** The activity's name, the day (YYYY-MM-DD) or the invited address. */
  subject: string;
  approved: boolean;
  answeredBy: string | null;
  answeredAt: string;
};

/** What others lately answered this user, newest first. */
function useAnsweredRequests(userId: string | undefined) {
  return useQuery({
    queryKey: ["answeredRequests", userId],
    queryFn: async (): Promise<AnsweredRequest[]> => {
      const since = new Date();
      since.setDate(since.getDate() - ANSWERED_DAYS);
      const from = since.toISOString();
      const activityColumns = "id, child_id, activity_name, approval_status, decided_by, decided_at";

      const [days, schedules, events, series, invites] = await Promise.all([
        supabase
          .from("custody_override_requests")
          .select("id, child_id, date, status, reviewed_by, reviewed_at")
          .eq("requested_by", userId!)
          .neq("status", "pending")
          .gte("reviewed_at", from),
        supabase
          .from("custody_schedule_change_requests")
          .select("id, child_id, status, reviewed_at")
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
        (row: NonNullable<typeof events.data>[number]): AnsweredRequest => ({
          kind,
          id: row.id,
          childId: row.child_id,
          subject: row.activity_name ?? "",
          approved: row.approval_status === "approved",
          answeredBy: row.decided_by,
          answeredAt: row.decided_at ?? "",
        });

      return [
        ...(days.data ?? []).map(
          (row): AnsweredRequest => ({
            kind: "custody_day",
            id: row.id,
            childId: row.child_id,
            subject: row.date,
            approved: row.status === "approved",
            answeredBy: row.reviewed_by,
            answeredAt: row.reviewed_at ?? "",
          }),
        ),
        ...(schedules.data ?? []).map(
          (row): AnsweredRequest => ({
            kind: "custody_schedule",
            id: row.id,
            childId: row.child_id,
            subject: "",
            approved: row.status === "approved",
            answeredBy: null,
            answeredAt: row.reviewed_at ?? "",
          }),
        ),
        ...(events.data ?? []).map(activity("event")),
        ...(series.data ?? []).map(activity("activity")),
        ...(invites.data ?? []).map(
          (row): AnsweredRequest => ({
            kind: "child_invite",
            id: row.id,
            childId: row.child_id,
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
