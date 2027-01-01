import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { defaultAnswerBy, type GuestAnswer } from "@/lib/guests";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** While somebody looks at the list, as they are not told live. */
const ASK_MS = 30 * 1000;

const isMissing = (error: { code?: string }) =>
  isNotInstalled(error) || error.code === "PGRST205" || error.code === "42P01";

const guestsKey = (eventIds: readonly string[]) => ["guests", [...eventIds].sort().join(",")];

/**
 * The link for guests and what they have answered. An event for several children
 * is a row for each, and one of them has the link. Null until event_guests.sql
 * has been run.
 */
export function useGuests(eventIds: readonly string[], live = false) {
  return useQuery({
    queryKey: guestsKey(eventIds),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("event_invites")
        .select("id, event_id, token, answer_by, closed_at, event_answers(id, coming, guests, created_at)")
        .in("event_id", [...eventIds])
        .order("created_at")
        .limit(1);
      if (error && isMissing(error)) return null;
      if (error) throw error;
      const [found] = data;
      if (!found) return { invite: null, answers: [] };
      const { event_answers, ...invite } = found;
      return { invite, answers: event_answers as unknown as GuestAnswer[] };
    },
    enabled: eventIds.length > 0,
    // Other people's allergies are not kept on the phone.
    meta: { persist: false },
    staleTime: 0,
    refetchInterval: live ? ASK_MS : false,
  });
}

/** Makes the link, or opens it again. */
export function useInviteGuests(eventIds: readonly string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ eventId, start }: { eventId: string; start: string }) => {
      const answerBy = defaultAnswerBy(start);
      const { data, error } = await supabase.rpc("invite_guests", {
        p_event: eventId,
        p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(answerBy ? { p_answer_by: answerBy } : {}),
      });
      if (error) throw error;
      return { token: data, answerBy };
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: guestsKey(eventIds) }),
  });
}

export function useChangeInvite(eventIds: readonly string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...values }: { id: string; answer_by?: string | null; closed_at?: string }) => {
      const { error } = await supabase.from("event_invites").update(values).eq("id", id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: guestsKey(eventIds) }),
  });
}

/** For somebody who answered twice, or wants it gone. */
export function useRemoveAnswer(eventIds: readonly string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("event_answers").delete().eq("id", id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: guestsKey(eventIds) }),
  });
}
