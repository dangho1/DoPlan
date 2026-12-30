import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { refreshSchedules, saveFamilySchedule } from "@/hooks/queries/saveFamilySchedule";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCustodySchedules } from "@/hooks/queries/useCopyToChild";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { readHousehold, usesCustody, type Household } from "@/lib/household";
import { asksWith, householdAfterYes, householdProposalOf, isAlwaysMine, livingOtherwise } from "@/lib/householdProposal";
import { readDeclined } from "@/lib/scheduleOffer";
import { supabase } from "@/lib/supabase";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/**
 * How the children live, and whether custody has anything to do with it. Those
 * who live together may have a child with days of its own, such as every other
 * week with somebody else: custody is then shown for that child only.
 */
export function useHousehold() {
  const { data: user } = useCurrentUser();
  const household = readHousehold(user?.user_metadata?.household);
  const isTogether = household === "together";
  const { data: children = [] } = useChildren(user?.id);
  const ids = isTogether ? children.map((child) => child.id) : [];
  const { data: guardians } = useChildGuardians(ids);
  const { data: schedules } = useCustodySchedules(ids, isTogether);
  const otherwise = isTogether && guardians ? livingOtherwise(children, guardians) : [];
  const alwaysMine = (schedules ?? []).flatMap((row) =>
    isAlwaysMine(row, (guardians?.[row.child_id] ?? []).filter(({ isKid }) => !isKid).length)
      ? [row.child_id]
      : [],
  );
  const key = otherwise.filter((id) => !alwaysMine.includes(id)).join();
  const usesIt = usesCustody(household);
  /** Also a child without days, as some may be on their way. */
  const mayHaveCustody = useCallback(
    (childId: string) => usesIt || key.split(",").includes(childId),
    [key, usesIt],
  );
  const withDays = (schedules ?? []).flatMap((row) =>
    otherwise.includes(row.child_id) &&
    row.days_of_week?.length &&
    !alwaysMine.includes(row.child_id)
      ? [row.child_id]
      : [],
  );
  const custodyOf = (childId: string) => usesIt || withDays.includes(childId);
  return { household, hasCustody: usesIt || withDays.length > 0, custodyOf, mayHaveCustody };
}

const savedDeclined = async () =>
  readDeclined(
    (await supabase.auth.getSession()).data.session?.user.user_metadata?.schedule_declined,
  );

/** What I asked the other parent about the last choice is no longer a question after another one. */
const withdrawOld = async (next: Household, sentFor: readonly string[]) => {
  const me = (await supabase.auth.getSession()).data.session?.user;
  const before = readHousehold(me?.user_metadata?.household);
  if (!me || !asksWith(before) || before === next) return;
  const { data, error } = await supabase
    .from("custody_schedule_change_requests")
    .select("id, child_id, requested_by, proposed_schedules")
    .eq("requested_by", me.id)
    .eq("status", "pending");
  if (error) throw error;
  const old = data
    .filter((row) => householdProposalOf(row) === before && !sentFor.includes(row.child_id))
    .map((row) => row.id);
  if (old.length === 0) return;
  const { error: notWithdrawn } = await supabase
    .from("custody_schedule_change_requests")
    .delete()
    .in("id", old);
  if (notWithdrawn) throw notWithdrawn;
};

/** The others see whether I use the schedule. */
const tellOthers = async (household: Household, sentFor: readonly string[]) => {
  const me = (await supabase.auth.getSession()).data.session?.user;
  if (!me) return;
  const { data, error } = await supabase
    .from("user_children")
    .select("child_id")
    .eq("user_id", me.id);
  if (error) throw error;
  // The children who live otherwise still use it.
  const about = data.filter(
    (link) => household !== "together" || sentFor.length === 0 || sentFor.includes(link.child_id),
  );
  if (about.length === 0) return;
  const { error: notTold } = await supabase.rpc("set_without_schedule", {
    p_children: about.map((link) => link.child_id),
    p_without: asksWith(household),
  });
  if (notTold && !isNotInstalled(notTold)) throw notTold;
};

/** Saved with the account, so that it is the same on every phone. */
const saveHousehold = async (household: Household, sentFor: readonly string[] = []) => {
  await withdrawOld(household, sentFor);
  await tellOthers(household, sentFor);
  // Whoever uses the schedule again no longer says no to it.
  const declined = usesCustody(household) ? await savedDeclined() : [];
  const { data, error } = await supabase.auth.updateUser({
    data: { household, ...(declined.length > 0 ? { schedule_declined: [] } : {}) },
  });
  if (error) throw error;
  return data.user;
};

/**
 * After a yes to a schedule: how the children live follows it, so that both
 * accounts say the same. The yes is saved already and stands if this fails.
 */
export async function followSchedule(
  queryClient: QueryClient,
  proposal: { drafts: CustodyDrafts; requestedBy: string | null },
  childIds: readonly string[],
) {
  try {
    const me = (await supabase.auth.getSession()).data.session?.user;
    if (!me) return;
    const mine = await supabase.from("user_children").select("child_id").eq("user_id", me.id);
    if (mine.error) throw mine.error;
    const ids = mine.data.map((link) => link.child_id);
    const links = await supabase
      .from("user_children")
      .select("child_id, user_id, role, created_at")
      .in("child_id", ids);
    if (links.error) throw links.error;
    const next = householdAfterYes(
      readHousehold(me.user_metadata?.household),
      proposal,
      ids.map((id) => ({
        id,
        adults: links.data
          .filter((link) => link.child_id === id && link.role !== "child")
          .map((link) => link.user_id),
      })),
      childIds.map((id) => ({ id })),
      livingOtherwise(
        ids.map((id) => ({ id })),
        Object.fromEntries(
          ids.map((id) => [
            id,
            links.data
              .filter((link) => link.child_id === id && link.role !== "child")
              .map((link) => ({ since: link.created_at })),
          ]),
        ),
      ),
    );
    if (!next) return;
    queryClient.setQueryData(["auth", "currentUser"], await saveHousehold(next, childIds));
    refreshSchedules(queryClient);
  } catch (error) {
    console.error("Error updating how the children live:", error);
  }
}

export function useSaveHousehold(onSaved?: (household: Household) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (household: Household) => saveHousehold(household),
    onSuccess: (saved, household) => {
      onSaved?.(household);
      queryClient.setQueryData(["auth", "currentUser"], saved);
      refreshSchedules(queryClient);
    },
  });
}

/**
 * Sends the custody days, and changes how the children live together with them:
 * the other parent hears of it, or nothing has changed.
 */
export function useSaveSchedule(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      household,
      ...schedule
    }: Parameters<typeof saveFamilySchedule>[1] & { household?: Household }) => {
      const waiting = schedule.items.length > 0 ? await saveFamilySchedule(userId!, schedule) : [];
      if (household) {
        const saved = await saveHousehold(household, schedule.items.map(({ child }) => child.id));
        queryClient.setQueryData(["auth", "currentUser"], saved);
      }
      return waiting;
    },
    onSettled: () => {
      refreshSchedules(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["answeredRequests"] });
    },
  });
}

/** No to seeing the schedule the other parent uses for these children. */
export function useDeclineSchedule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (childIds: string[]) => {
      // Lets the other parent see that I do not use it.
      const { error: notTold } = await supabase.rpc("set_without_schedule", {
        p_children: childIds,
        p_without: true,
      });
      if (notTold && !isNotInstalled(notTold)) throw notTold;
      const { data, error } = await supabase.auth.updateUser({
        data: { schedule_declined: [...new Set([...(await savedDeclined()), ...childIds])] },
      });
      if (error) throw error;
      return data.user;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(["auth", "currentUser"], saved);
    },
  });
}
