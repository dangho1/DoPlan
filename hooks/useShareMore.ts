import { alertFailed } from "@/lib/alertNotSaved";
import { useInviteChildGuardianById } from "@/hooks/queries/useChildInvites";
import { refreshSchedules } from "@/hooks/queries/saveFamilySchedule";
import { allOf } from "@/lib/allOf";
import { fullReasonOf } from "@/lib/guardianLimit";
import { readShareAsked } from "@/lib/householdProposal";
import { putAside } from "@/lib/previousSchedule";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useOpenPaywall } from "@/hooks/useEnsurePro";
import { tellInviterFull } from "@/lib/tellFull";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/** Remembered with the account, so that the same child is asked about once. */
function useMarkShareAsked() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (childIds: readonly string[]) => {
      const me = (await supabase.auth.getSession()).data.session?.user;
      const known = readShareAsked(me?.user_metadata?.share_asked);
      const { data, error } = await supabase.auth.updateUser({
        data: { share_asked: [...new Set([...known, ...childIds])] },
      });
      if (error) throw error;
      return data.user;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(["auth", "currentUser"], saved);
    },
  });
}

/**
 * Shares the children only I have with whoever I live with: an invite like any
 * other, which they accept. The rest of those shown is not asked about again.
 */
export function useShareMore(userId: string, chosen: readonly string[]) {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const invite = useInviteChildGuardianById(chosen[0], chosen.slice(1));
  const mark = useMarkShareAsked();
  const openPaywall = useOpenPaywall();

  const put = async (shown: readonly string[]) => {
    try {
      await mark.mutateAsync(shown);
      return true;
    } catch {
      return false;
    }
  };

  /** Whether they have been invited. */
  const share = async (otherId: string, shown: readonly string[]): Promise<boolean> => {
    try {
      if (chosen.length > 0) {
        const { status } = await invite.mutateAsync(otherId);
        if (status !== "invited" && status !== "already_guardian") throw new Error(status);
        // They live with us too, so the old days are not a schedule to agree on.
        // They are put aside, for whoever goes back to living apart.
        const { data: rows, error: rowsError } = await supabase
          .from("custody_schedules")
          .select("id, days_of_week, day_time_ranges, week_pattern")
          .in("child_id", [...chosen])
          .eq("user_id", userId);
        if (rowsError) throw rowsError;
        await allOf(
          rows.map(async ({ id, ...row }) => {
            const { error } = await supabase
              .from("custody_schedules")
              .update(putAside(row) as any)
              .eq("id", id);
            if (error) throw error;
          }),
        );
        refreshSchedules(queryClient);
      }
    } catch (failure) {
      const reason = fullReasonOf(failure);
      if (reason) tellInviterFull(reason, () => openPaywall("adults"));
      else alertFailed(t("childSettings.inviteFailed"));
      return false;
    }
    await put(shown);
    return chosen.length > 0;
  };

  return { share, dismiss: put, isPending: invite.isPending || mark.isPending };
}
