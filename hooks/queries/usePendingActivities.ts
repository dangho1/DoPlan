import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

/**
 * Upcoming events and repeating activities that still need a co-parent's
 * approval, whichever month the calendar happens to show.
 */
export function usePendingActivities(childIds: readonly string[]) {
  const key = [...childIds].sort().join(',')

  return useQuery({
    queryKey: ['pendingActivities', key],
    queryFn: async () => {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const [events, series] = await Promise.all([
        supabase
          .from('calendar_events')
          .select('*')
          .in('child_id', [...childIds])
          .eq('approval_status', 'pending')
          .gte('end_time', today.toISOString())
          .order('start_time'),
        supabase
          .from('recurring_activities')
          .select('*')
          .in('child_id', [...childIds])
          .eq('approval_status', 'pending')
          .eq('is_active', true),
      ])
      if (events.error) throw events.error
      if (series.error) throw series.error

      return {
        events: events.data.flatMap((event) =>
          event.child_id && event.activity_name
            ? [{ ...event, child_id: event.child_id, activity_name: event.activity_name }]
            : [],
        ),
        series: series.data.flatMap((row) =>
          row.child_id ? [{ ...row, child_id: row.child_id }] : [],
        ),
      }
    },
    enabled: childIds.length > 0,
    staleTime: 30 * 1000,
  })
}
