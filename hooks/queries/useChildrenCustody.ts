import type { FamilyCalendarData } from '@/hooks/queries/useFamilyCalendar'
import { withJoinedParents } from '@/lib/calendar/joinedParents'
import { getRangeDates, type OverrideRange } from '@/lib/calendar/overrideRange'
import type { CustodyOverride, WeekPattern } from '@/lib/calendar/types'
import { parseDayTimeRanges } from '@/lib/calendar/utils'
import { supabase } from '@/lib/supabase'
import { useQuery, useQueryClient } from '@tanstack/react-query'

/** The calendar saves one month at a time, by the same name as `familyCalendarKey`. */
const getMonths = (range: OverrideRange) => [
  ...new Set(getRangeDates(range).map((date) => `${date.getFullYear()}-${date.getMonth()}`)),
]

/** The schedules of these children, and the approved changes between two dates. */
export function useChildrenCustody(childIds: string[], range: OverrideRange, enabled: boolean) {
  const ids = [...childIds].sort()
  const queryClient = useQueryClient()

  /** From the calendar's saved months, when they cover all of the days. */
  const fromCalendar = () => {
    const saved = getMonths(range).map((month) =>
      queryClient
        .getQueriesData<FamilyCalendarData>({
          queryKey: ['familyCalendar'],
          predicate: ({ queryKey }) => queryKey[2] === 'all' && queryKey[3] === month,
        })
        .map(([, data]) => data)
        .find((data) => data && ids.every((id) => data.children.some((child) => child.id === id))),
    )
    const first = saved[0]
    if (!first || saved.some((data) => !data)) return undefined
    return {
      schedules: first.custodySchedules.filter((schedule) => ids.includes(schedule.child_id)),
      overrides: saved
        .flatMap((data) => data!.overrides)
        .filter(
          ({ child_id, date }) => ids.includes(child_id) && date >= range.from && date <= range.to,
        ),
    }
  }

  return useQuery({
    // Under familyCalendar, so every change to custody refreshes this too.
    queryKey: ['familyCalendar', 'custody', ids, range.from, range.to],
    enabled: enabled && ids.length > 0,
    placeholderData: fromCalendar,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const [schedules, overrides, links] = await Promise.all([
        supabase.from('custody_schedules').select('*').in('child_id', ids),
        supabase
          .from('custody_overrides')
          .select('id, child_id, date, assigned_user_id, assigned_label, start_time, end_time, note')
          .in('child_id', ids)
          .gte('date', range.from)
          .lte('date', range.to),
        supabase.from('user_children').select('*').in('child_id', ids),
      ])
      if (schedules.error) throw schedules.error
      if (overrides.error) throw overrides.error
      if (links.error) throw links.error

      return {
        schedules: withJoinedParents((schedules.data ?? []).map((schedule) => ({
          child_id: schedule.child_id,
          user_id: schedule.user_id,
          days_of_week: schedule.days_of_week,
          day_time_ranges: parseDayTimeRanges(schedule.day_time_ranges),
          week_pattern: (schedule.week_pattern ?? 'all') as WeekPattern,
        })), links.data ?? []),
        overrides: (overrides.data ?? []) as CustodyOverride[],
      }
    },
  })
}
