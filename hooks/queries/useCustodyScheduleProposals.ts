import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

/** Custody schedule proposals from another guardian that await my answer. */
export function useCustodyScheduleProposals(
  childIds: readonly string[],
  userId: string | undefined,
) {
  const key = [...childIds].sort().join(',')

  return useQuery({
    queryKey: ['custodyScheduleProposals', userId, key],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('custody_schedule_change_requests')
        .select('id, child_id, requested_by')
        .in('child_id', [...childIds])
        .eq('status', 'pending')
      if (error) throw error
      return (data ?? []).filter((row) => row.requested_by !== userId)
    },
    enabled: !!userId && childIds.length > 0,
    staleTime: 30 * 1000,
  })
}
