import { supabase } from '@/lib/supabase'
import type { CustodyOverride, DayTimeRange, WeekPattern } from '@/lib/calendar/types'
import type { OccurrenceExceptionRow } from '@/lib/calendar/exceptions'
import { fetchOccurrenceExceptions } from '@/lib/calendar/exceptionsApi'
import { formatLocalDateKey, getDaysInMonth, getShiftedDate } from '@/lib/calendar/utils'
import { PERSONAL_ID } from '@/lib/calendar/personal'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'

export type FamilyChild = {
  id: string
  name: string
  color: string | null
  date_of_birth: string | null
}

export type FamilyCalendarEvent = {
  id: string
  /** `PERSONAL_ID` for your own activities. */
  child_id: string
  user_id: string | null
  approval_status: string
  activity_name: string
  start_time: string
  end_time: string
  location?: string | null
  notes?: string | null
  /** Set when it comes from the phone's own calendar and is on no server. */
  phone_event_id?: string
  /** The same for all rows added in one go. */
  created_at?: string | null
  /** Added without internet and not sent yet. */
  waiting?: boolean
}

export type FamilyRecurringActivity = {
  id: string
  child_id: string
  user_id: string | null
  approval_status: string
  activity_name: string
  days_of_week: number[]
  recurrence?: string | null
  recurrence_start?: string | null
  start_time: string
  end_time: string
  color?: string | null
  location?: string | null
  notes?: string | null
  /** The same for all rows added in one go. */
  created_at?: string | null
  /** Added without internet and not sent yet. */
  waiting?: boolean
}

export type FamilyCustodySchedule = {
  id: string
  child_id: string
  days_of_week: number[]
  color: string
  user_id: string
  day_time_ranges: Record<number, DayTimeRange>
  week_pattern: WeekPattern
}

export type FamilyGuardian = { id: string; name: string
  /** Personal calendar colour from the Profile tab. */
  color: string | null
}

export type FamilyCalendarData = {
  children: FamilyChild[]
  events: FamilyCalendarEvent[]
  recurringActivities: FamilyRecurringActivity[]
  /** One-date cancellations/changes of weekly activities for this month. */
  exceptions: OccurrenceExceptionRow[]
  /** Approved one-off custody changes for this month. */
  overrides: CustodyOverride[]
  custodySchedules: FamilyCustodySchedule[]
  guardians: FamilyGuardian[]
}

export const EMPTY_CALENDAR: FamilyCalendarData = {
  children: [],
  events: [],
  recurringActivities: [],
  exceptions: [],
  overrides: [],
  custodySchedules: [],
  guardians: [],
}

const isMissingWeekPatternColumnError = (error: unknown) => {
  if (!error || typeof error !== 'object') return false
  const message = (error as { message?: string }).message || ''
  return message.includes('week_pattern') && message.includes('schema cache')
}

/**
 * Everything the month calendar needs for one month: the user's children (or a
 * single child when `childId` is set), their events, weekly activities,
 * custody schedules and the guardians behind those schedules.
 */
export const familyCalendarKey = (
  userId: string | undefined,
  childId: string | undefined,
  month: Date,
) => [
  'familyCalendar',
  userId,
  childId ?? 'all',
  `${month.getFullYear()}-${month.getMonth()}`,
  'guardianColors',
]

export const familyCalendarQuery = (
  userId: string | undefined,
  childId: string | undefined,
  month: Date,
) =>
  queryOptions({
    queryKey: familyCalendarKey(userId, childId, month),
    enabled: !!userId,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<FamilyCalendarData> => {
      const { data: linkData, error: linkError } = await supabase
        .from('user_children')
        .select('child_id, children (id, name, color, date_of_birth)')
        .eq('user_id', userId!)
      if (linkError) throw linkError

      const childRows = (linkData ?? [])
        .map((item) => item.children)
        .filter((child) => child !== null)
        .flat() as FamilyChild[]

      const allChildren = Array.from(
        new Map(childRows.map((child) => [child.id, child])).values(),
      )
      const children = childId
        ? allChildren.filter((child) => child.id === childId)
        : allChildren

      if (children.length === 0) return EMPTY_CALENDAR
      const childIds = children.map((child) => child.id)

      const days = getDaysInMonth(month)
      const firstDay = days[0].date
      const lastDay = days[days.length - 1].date
      const endExclusive = new Date(lastDay)
      endExclusive.setDate(endExclusive.getDate() + 1)

      const [eventsRes, recurringRes] = await Promise.all([
        supabase
          .from('calendar_events')
          .select("*")
          // The whole family's calendar has your own activities too.
          .or(
            [
              `child_id.in.(${childIds.join(',')})`,
              ...(childId ? [] : [`and(child_id.is.null,user_id.eq.${userId!})`]),
            ].join(','),
          )
          // An event may have started before the first day shown.
          .gte('end_time', firstDay.toISOString())
          .lt('start_time', endExclusive.toISOString()),
        supabase
          .from('recurring_activities')
          .select("*")
          .in('child_id', childIds)
          .eq('is_active', true),
      ])
      if (eventsRes.error) throw eventsRes.error
      if (recurringRes.error) throw recurringRes.error

      const exceptions = await fetchOccurrenceExceptions(
        (recurringRes.data ?? []).map((activity) => activity.id),
        formatLocalDateKey(firstDay),
        formatLocalDateKey(lastDay),
      )

      // One-off custody changes. A missing table (migration not applied) just
      // means there are none.
      const { data: overrideRows } = await supabase
        .from('custody_overrides')
        .select('id, child_id, date, assigned_user_id, assigned_label, start_time, end_time, note')
        .in('child_id', childIds)
        // The day before too: the first day needs it to spot a handover.
        .gte('date', formatLocalDateKey(getShiftedDate(firstDay, 'prev')))
        .lte('date', formatLocalDateKey(lastDay))

      let { data: custodyData, error: custodyError } = await supabase
        .from('custody_schedules')
        .select('id, child_id, days_of_week, color, user_id, day_time_ranges, week_pattern')
        .in('child_id', childIds)

      // Older databases may not have week_pattern yet.
      if (custodyError && isMissingWeekPatternColumnError(custodyError)) {
        const fallback = await supabase
          .from('custody_schedules')
          .select('id, child_id, days_of_week, color, user_id, day_time_ranges')
          .in('child_id', childIds)
        custodyData = fallback.data as typeof custodyData
        custodyError = fallback.error
      }

      const custodySchedules: FamilyCustodySchedule[] = custodyError
        ? []
        : (custodyData ?? []).map((schedule) => ({
            ...schedule,
            day_time_ranges:
              schedule.day_time_ranges &&
              typeof schedule.day_time_ranges === 'object' &&
              !Array.isArray(schedule.day_time_ranges)
                ? (schedule.day_time_ranges as unknown as Record<number, DayTimeRange>)
                : {},
            week_pattern: (schedule.week_pattern === 'odd' ||
            schedule.week_pattern === 'even'
              ? schedule.week_pattern
              : 'all') as WeekPattern,
          }))

      const { data: userChildrenData } = await supabase
        .from('user_children')
        .select('user_id')
        .in('child_id', childIds)

      const guardianIds = Array.from(
        new Set((userChildrenData ?? []).map((row) => row.user_id)),
      )

      let guardians: FamilyGuardian[] = []
      if (guardianIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('user_profiles')
          .select('user_id, email, display_name, first_name, last_name, color')
          .in('user_id', guardianIds)

        guardians = (profilesData ?? []).map((profile) => {
          const name =
            profile.display_name ||
            [profile.first_name, profile.last_name].filter(Boolean).join(' ') ||
            profile.email ||
            ''
          return { id: profile.user_id, name, color: profile.color }
        })
      }

      return {
        children,
        events: (eventsRes.data ?? []).flatMap((event) =>
          event.activity_name === null
            ? []
            : [{ ...event, activity_name: event.activity_name, child_id: event.child_id ?? PERSONAL_ID }],
        ),
        recurringActivities: recurringRes.data ?? [],
        exceptions,
        overrides: (overrideRows ?? []) as CustodyOverride[],
        custodySchedules,
        guardians,
      }
    },
  })

const onlyChild = (data: FamilyCalendarData, childId: string): FamilyCalendarData => {
  const own = <T extends { child_id: string }>(rows: T[]) =>
    rows.filter((row) => row.child_id === childId)
  return {
    ...data,
    children: data.children.filter((child) => child.id === childId),
    events: own(data.events),
    recurringActivities: own(data.recurringActivities),
    overrides: own(data.overrides),
    custodySchedules: own(data.custodySchedules),
  }
}

export function useFamilyCalendar(
  userId: string | undefined,
  childId: string | undefined,
  month: Date,
) {
  const queryClient = useQueryClient()
  return useQuery({
    ...familyCalendarQuery(userId, childId, month),
    // The whole family's month has it all, and is what is saved for offline.
    placeholderData: () => {
      if (!childId) return undefined
      const family = queryClient.getQueryData<FamilyCalendarData>(
        familyCalendarKey(userId, undefined, month),
      )
      return family && onlyChild(family, childId)
    },
  })
}
