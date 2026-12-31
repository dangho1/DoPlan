import { proposeSchedule } from "@/hooks/queries/useCopyToChild";
import { allOf } from "@/lib/allOf";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import type { CustodyDraft } from "@/lib/calendar/types";
import { supabase } from "@/lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** Saves when some children, that only you are a guardian of so far, are with you. */
export function useSaveMySchedule(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      childIds,
      draft,
      color,
    }: {
      childIds: string[];
      draft: CustodyDraft;
      color: string;
    }) => {
      const { error } = await supabase.from("custody_schedules").upsert(
        childIds.map((childId) => ({
          child_id: childId,
          user_id: userId!,
          color,
          days_of_week: draft.days,
          day_time_ranges: draft.dayTimeRanges as any,
          week_pattern: draft.weekPattern,
        })),
        { onConflict: "user_id,child_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
    },
  });
}

const storageKey = (userId: string) => `doplan-rest-of-time-asked-${userId}`;
const askedKey = (userId: string | undefined) => ["restOfTimeAsked", userId];

/** The children Home has asked about, so that it asks once for each. */
export function useAskedChildren(userId: string | undefined) {
  return useQuery({
    queryKey: askedKey(userId),
    queryFn: async (): Promise<string[]> => {
      const stored = await AsyncStorage.getItem(storageKey(userId!));
      return stored ? JSON.parse(stored) : [];
    },
    enabled: !!userId,
    staleTime: Infinity,
    meta: { persist: false },
  });
}

export function useMarkAsked(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (childIds: string[]) => {
      const before = queryClient.getQueryData<string[]>(askedKey(userId)) ?? [];
      const next = [...new Set([...before, ...childIds])];
      queryClient.setQueryData(askedKey(userId), next);
      await AsyncStorage.setItem(storageKey(userId!), JSON.stringify(next));
    },
  });
}

/** Sends the other guardian a proposed schedule for each of these children. */
export function useProposeSchedules(userId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (proposals: { childId: string; drafts: CustodyDrafts }[]) => {
      await allOf(proposals.map(({ childId, drafts }) => proposeSchedule(childId, userId!, drafts)));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["custodyScheduleProposals"] });
    },
  });
}
