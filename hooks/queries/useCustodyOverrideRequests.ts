import {
  cancelOverrideRequests,
  decideOverrideRequests,
  fetchAnsweredOverrideRequests,
  fetchPendingOverrideRequests,
  replaceOverrideRequests,
  type NewOverrideRequest,
} from '@/lib/calendar/custodyRequestsApi'
import type { CustodyOverrideRequest } from '@/lib/calendar/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

/** Pending day-change requests (DOP-139) for the given children. */
export function useCustodyOverrideRequests(childIds: readonly string[]) {
  const key = [...childIds].sort().join(',')

  return useQuery({
    queryKey: ['custodyOverrideRequests', key],
    queryFn: () => fetchPendingOverrideRequests(childIds),
    enabled: childIds.length > 0,
    staleTime: 30 * 1000,
  })
}

/** Day-change requests answered in the last `days`, whoever sent them. */
export function useAnsweredOverrideRequests(childIds: readonly string[], days: number) {
  const key = [...childIds].sort().join(',')

  return useQuery({
    queryKey: ['custodyOverrideRequests', 'answered', key],
    queryFn: () => {
      const since = new Date()
      since.setDate(since.getDate() - days)
      return fetchAnsweredOverrideRequests(childIds, since)
    },
    enabled: childIds.length > 0,
    staleTime: 30 * 1000,
  })
}

/**
 * Approve / reject / withdraw a request. Approval changes who has the child,
 * so everything derived from custody is refetched too.
 */
export function useOverrideRequestActions() {
  const queryClient = useQueryClient()

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['custodyOverrideRequests'] }),
      queryClient.invalidateQueries({ queryKey: ['answeredRequests'] }),
      queryClient.invalidateQueries({ queryKey: ['familyCalendar'] }),
    ])

  const decide = useMutation({
    mutationFn: (input: { ids: string[]; decision: 'approved' | 'rejected' }) =>
      decideOverrideRequests(input.ids, input.decision),
    onSettled: refresh,
  })

  const cancel = useMutation({
    mutationFn: (ids: string[]) => cancelOverrideRequests(ids),
    onSettled: refresh,
  })

  const replace = useMutation({
    mutationFn: (input: {
      old: CustodyOverrideRequest[]
      next: NewOverrideRequest[]
      userId: string
    }) => replaceOverrideRequests(input.old, input.next, input.userId),
    onSettled: refresh,
  })

  return { decide, cancel, replace }
}
