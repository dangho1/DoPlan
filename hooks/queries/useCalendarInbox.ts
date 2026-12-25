import {
  groupOverrideRequests,
  requestsAwaitingMe,
  requestsSentByMe,
} from '@/lib/calendar/custodyRequests'
import { activityKey, groupSentTogether } from '@/lib/sentTogether'
import { useCustodyOverrideRequests } from './useCustodyOverrideRequests'
import { useCustodyScheduleProposals } from './useCustodyScheduleProposals'
import { useKidChildIds } from './useKids'
import { usePendingActivities } from './usePendingActivities'

/**
 * Everything in the calendar that waits for an answer. The calendar and the
 * badge on its tab both read this, so they always agree (DOP-181).
 */
export function useCalendarInbox(childIds: readonly string[], userId: string | undefined) {
  const allProposals = useCustodyScheduleProposals(childIds, userId).data ?? []
  const proposals = allProposals.filter((proposal) => proposal.requested_by !== userId)
  const sentProposals = allProposals.filter((proposal) => proposal.requested_by === userId)
  const requests = useCustodyOverrideRequests(childIds).data ?? []
  const allPending = usePendingActivities(childIds).data ?? { events: [], series: [] }
  // A child only waits for the answer to what they have suggested themselves.
  const kidOf = useKidChildIds()
  const concernsMe = (item: { child_id: string | null; user_id: string | null }) =>
    item.user_id === userId || !item.child_id || !kidOf.includes(item.child_id)
  const pendingActivities = {
    events: allPending.events.filter(concernsMe),
    series: allPending.series.filter(concernsMe),
  }

  // Several days or children asked for together are one thing to answer.
  const incomingRequests = groupOverrideRequests(requestsAwaitingMe(requests, userId))
  const outgoingRequests = groupOverrideRequests(requestsSentByMe(requests, userId))
  // One per question: the same activity for several children counts once.
  const pendingItems = [pendingActivities.events, pendingActivities.series].flatMap((rows) =>
    groupSentTogether<(typeof rows)[number]>(rows, activityKey).map(([first]) => first),
  )
  const myPendingItems = pendingItems.filter((item) => item.user_id === userId).length

  return {
    proposals,
    sentProposals,
    pendingActivities,
    incomingRequests,
    outgoingRequests,
    /** Things only this user can answer. */
    toAnswer: proposals.length + incomingRequests.length + pendingItems.length - myPendingItems,
    /** Things this user sent that a co-parent has not answered. */
    waitingForOthers: outgoingRequests.length + sentProposals.length + myPendingItems,
  }
}
