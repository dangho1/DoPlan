import { useApproveActivity } from "@/hooks/queries/useActivities";
import { confirmClashes, fetchClashesForActivity } from "@/lib/calendar/clashesApi";
import { useLanguage } from "@/lib/i18n";
import { Alert } from "react-native";

/** Approve or decline an activity, warning first when it double-books (DOP-194). */
export function useAnswerActivity() {
  const { t } = useLanguage();
  const approve = useApproveActivity();

  const answer = async (
    id: string,
    table: "calendar_events" | "recurring_activities",
    decision: "approved" | "declined",
  ) => {
    if (
      decision === "approved" &&
      !(await confirmClashes(await fetchClashesForActivity(table, id), t("activities.approveAnyway")))
    ) {
      return;
    }
    approve.mutate(
      { id, table, decision },
      { onError: () => Alert.alert(t("activities.saveFailed")) },
    );
  };

  return { answer, isPending: approve.isPending };
}
