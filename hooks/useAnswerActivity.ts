import { alertNotSaved } from "@/lib/alertNotSaved";
import { fetchPendingTogether, useApproveActivity } from "@/hooks/queries/useActivities";
import { confirmClashes, fetchClashesForActivities } from "@/lib/calendar/clashesApi";
import { useLanguage } from "@/lib/i18n";

/** Approve or decline an activity, warning first when it double-books (DOP-194). */
export function useAnswerActivity() {
  const { t } = useLanguage();
  const approve = useApproveActivity();

  const answer = async (
    id: string,
    table: "calendar_events" | "recurring_activities",
    decision: "approved" | "declined",
  ) => {
    if (decision === "approved") {
      const clashes = await fetchPendingTogether(table, id)
        .then((ids) => fetchClashesForActivities(table, ids))
        // Failing to look is no reason not to answer; saving tells if it is offline.
        .catch(() => []);
      if (!(await confirmClashes(clashes, t("activities.approveAnyway")))) return;
    }
    approve.mutate(
      { id, table, decision },
      { onError: () => alertNotSaved() },
    );
  };

  return { answer, isPending: approve.isPending };
}
