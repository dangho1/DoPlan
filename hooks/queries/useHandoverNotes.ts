import { useChildren } from "@/hooks/queries/useChildren";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import type { HandoverNote } from "@/lib/handoverNotes";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** As far back as the calendar shows what was written. */
const DAYS_BACK = 180;
/** Nobody is told live that the other one has seen it. */
const ASK_MS = 60 * 1000;

const isMissing = (error: { code?: string }) =>
  isNotInstalled(error) || error.code === "PGRST205" || error.code === "42P01";

/** What was written at the handovers. Null until handover_notes.sql has been run. */
export function useHandoverNotes(userId: string | undefined, live = false) {
  const { data: children } = useChildren(userId);
  const childIds = (children ?? []).map(({ id }) => id).sort();

  return useQuery({
    queryKey: ["handoverNotes", userId, childIds],
    queryFn: async (): Promise<HandoverNote[] | null> => {
      const now = new Date();
      const { data, error } = await supabase
        .from("handover_notes")
        .select("*")
        .in("child_id", childIds)
        .gte(
          "day",
          formatLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS_BACK)),
        )
        .order("day", { ascending: false });
      if (error && isMissing(error)) return null;
      if (error) throw error;
      return data;
    },
    enabled: !!userId && childIds.length > 0,
    staleTime: 30 * 1000,
    refetchInterval: ({ state }) => (live && state.data ? ASK_MS : false),
  });
}

export function useSendHandover() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      day,
      to,
      notes,
    }: {
      day: string;
      to: string[];
      notes: { child: string; items: string[]; note: string }[];
    }) => {
      const { error } = await supabase.rpc("send_handover", { p_day: day, p_to: to, p_notes: notes });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["handoverNotes"] }),
  });
}

export function useSeeHandover() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.rpc("see_handover", { p_ids: ids });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["handoverNotes"] }),
  });
}
