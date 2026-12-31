import { showToast } from "@/components/ui";
import { useRespondChildInvite, type CoParentInvite } from "@/hooks/queries/useChildInvites";
import { useAnswerSchedule, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { useDoubles } from "@/hooks/useDoubles";
import { allOf } from "@/lib/allOf";
import { fullReasonOf } from "@/lib/guardianLimit";
import { readHouseholdProposal } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import { tellInvitedFull } from "@/lib/tellFull";
import { useState } from "react";

const onlyWith = (talk: ScheduleTalk, isIn: (childId: string) => boolean): ScheduleTalk => {
  const children = talk.children.filter(({ id }) => isIn(id));
  return {
    ...talk,
    children,
    requestIds: children.flatMap(({ requestId }) => requestId ?? []),
  };
};

/** Yes or no to how the other parent says that the children live, for each child. */
export function useAnswerHousehold(userId: string | undefined) {
  const { t } = useLanguage();
  const answer = useAnswerSchedule(userId);
  const respond = useRespondChildInvite();
  const doubles = useDoubles();
  const [answering, setAnswering] = useState<"yes" | "no" | null>(null);

  /** `yesTo` are the children it is a yes for. The rest get a no. Tells whether it was sent. */
  const send = async (talk: ScheduleTalk, invites: CoParentInvite[], yesTo: readonly string[]) => {
    const isYes = (childId: string) => yesTo.includes(childId);
    const accepted = invites.filter((invite) => isYes(invite.child_id));
    const twice = doubles.find(accepted.map((invite) => invite.child_name));
    setAnswering(yesTo.length > 0 ? "yes" : "no");
    try {
      // First, as the account only says "together" when it is about all the children.
      await allOf(
        invites.map((invite) =>
          respond.mutateAsync({ inviteId: invite.invite_id, accept: isYes(invite.child_id) }),
        ),
      );
      const yes = onlyWith(talk, isYes);
      const no = onlyWith(talk, (id) => !isYes(id));
      if (no.children.length > 0) await answer.mutateAsync({ talk: no, answer: "no" });
      if (yes.children.length > 0) {
        await answer.mutateAsync({
          talk: yes,
          answer: "yes",
          alsoAbout: accepted.map((invite) => invite.child_id),
        });
      }
      const isLeave = readHouseholdProposal(talk.proposal, talk.other.userId) === "leave";
      showToast(
        t(
          yesTo.length === 0
            ? "custody.rejectedBody"
            : isLeave
              ? "household.left"
              : "custody.approvedBody",
        ),
      );
      doubles.askSoon(twice);
      return true;
    } catch (error) {
      const reason = fullReasonOf(error);
      if (reason) tellInvitedFull(reason);
      else {
        const isNotLeft = error instanceof Error && error.message === "not-left";
        showToast(
          t(
            error instanceof ScheduleChanged
              ? "talk.changed"
              : isNotLeft
                ? "household.notLeft"
                : "household.saveFailed",
          ),
        );
      }
      return false;
    } finally {
      setAnswering(null);
    }
  };
  return { send, answering };
}
