import { useAnswerSchedule, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { useLanguage } from "@/lib/i18n";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { useState } from "react";
import { showToast } from "@/components/ui";

/** Yes or no to how the other parent says that the children live. */
export function useAnswerHousehold(userId: string | undefined) {
  const { t } = useLanguage();
  const answer = useAnswerSchedule(userId);
  const [answering, setAnswering] = useState<"yes" | "no" | null>(null);

  const send = async (talk: ScheduleTalk, given: "yes" | "no") => {
    setAnswering(given);
    try {
      await answer.mutateAsync({ talk, answer: given });
      showToast(t(given === "yes" ? "custody.approvedBody" : "custody.rejectedBody"));
    } catch (error) {
      showToast(t(error instanceof ScheduleChanged ? "talk.changed" : "household.saveFailed"));
    } finally {
      setAnswering(null);
    }
  };
  return { send, answering };
}
