import { fetchLapsedOverrideRequests } from '@/lib/calendar/custodyRequestsApi'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

const NONE = { days: [], schedules: [] }

/**
 * Changes of responsibility that nobody had answered when whoever asked left the
 * child or deleted their account. They can be seen, but not answered.
 */
export function useLapsedRequests(childIds: readonly string[]) {
  const key = [...childIds].sort().join(',')

  const { data = NONE } = useQuery({
    queryKey: ['lapsedRequests', key],
    queryFn: async () => {
      const [days, schedules] = await Promise.all([
        fetchLapsedOverrideRequests(childIds),
        supabase
          .from('custody_schedule_change_requests')
          .select('id, child_id, requested_by, created_at, proposed_schedules')
          .in('child_id', [...childIds])
          .eq('status', 'lapsed'),
      ])
      if (schedules.error) throw schedules.error
      return { days, schedules: schedules.data }
    },
    enabled: childIds.length > 0,
    staleTime: 5 * 60 * 1000,
  })
  return data
}
