import {
  cancelOverrideRequest,
  decideOverrideRequest,
  fetchPendingOverrideRequests,
} from '@/lib/calendar/custodyRequestsApi'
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

/**
 * Approve / reject / withdraw a request. Approval changes who has the child,
 * so everything derived from custody is refetched too.
 */
export function useOverrideRequestActions() {
  const queryClient = useQueryClient()

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['custodyOverrideRequests'] }),
      queryClient.invalidateQueries({ queryKey: ['familyCalendar'] }),
      queryClient.invalidateQueries({ queryKey: ['todayFamily'] }),
    ])

  const decide = useMutation({
    mutationFn: (input: { id: string; decision: 'approved' | 'rejected' }) =>
      decideOverrideRequest(input.id, input.decision),
    onSettled: refresh,
  })

  const cancel = useMutation({
    mutationFn: (id: string) => cancelOverrideRequest(id),
    onSettled: refresh,
  })

  return { decide, cancel }
}
