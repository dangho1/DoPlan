import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { useAnswerSchedule, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { useSaveHousehold } from "@/hooks/useHousehold";
import { isAboutAll, readHouseholdProposal } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { useState } from "react";
import { showToast } from "@/components/ui";

/** Yes or no to how the other parent says that the children live. */
export function useAnswerHousehold(userId: string | undefined) {
  const { t } = useLanguage();
  const { children } = useFamilySchedule(userId);
  const answer = useAnswerSchedule(userId);
  const save = useSaveHousehold();
  const [answering, setAnswering] = useState<"yes" | "no" | null>(null);

  const send = async (talk: ScheduleTalk, given: "yes" | "no") => {
    setAnswering(given);
    try {
      await answer.mutateAsync({ talk, answer: given });
      const kind = readHouseholdProposal(talk.proposal, talk.other.userId);
      // Then nothing about custody is left to show here either.
      if (given === "yes" && kind === "together" && isAboutAll(children ?? [], talk.children)) {
        await save.mutateAsync("together");
      }
      showToast(t(given === "yes" ? "custody.approvedBody" : "custody.rejectedBody"));
    } catch (error) {
      showToast(t(error instanceof ScheduleChanged ? "talk.changed" : "household.saveFailed"));
    } finally {
      setAnswering(null);
    }
  };
  return { send, answering };
}
