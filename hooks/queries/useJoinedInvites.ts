import { useMyChildInvites, type CoParentInvite } from "@/hooks/queries/useChildInvites";
import { useScheduleTalks } from "@/hooks/queries/useScheduleTalks";
import { invitesWithTalks } from "@/lib/householdProposal";

/**
 * Invites from somebody who also says that we live together are part of that
 * question. By the talk they belong to, and those that are asked on their own.
 */
export function useJoinedInvites(userId: string | undefined): {
  joined: Record<string, CoParentInvite[]>;
  alone: CoParentInvite[];
} {
  const { data: invites = [] } = useMyChildInvites();
  return invitesWithTalks(useScheduleTalks(userId), invites);
}
