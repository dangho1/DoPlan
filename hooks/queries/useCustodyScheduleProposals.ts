import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

/** Custody schedule proposals nobody has answered yet, sent by me or to me. */
export function useCustodyScheduleProposals(
  childIds: readonly string[],
  userId: string | undefined,
) {
  const key = [...childIds].sort().join(',')

  return useQuery({
    queryKey: ['custodyScheduleProposals', userId, key, 'schedules'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('custody_schedule_change_requests')
        .select('id, child_id, requested_by, created_at, proposed_schedules')
        .in('child_id', [...childIds])
        .eq('status', 'pending')
      if (error) throw error
      return data
    },
    enabled: !!userId && childIds.length > 0,
    staleTime: 30 * 1000,
  })
}
