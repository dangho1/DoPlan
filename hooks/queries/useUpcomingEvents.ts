import { notRemoved } from '@/lib/removals'
import { supabase } from '@/lib/supabase'
import {
  indexOccurrenceExceptions,
  resolveOccurrence,
  type OccurrenceExceptions,
} from '@/lib/calendar/exceptions'
import { isCancelled } from '@/lib/calendar/cancelled'
import { fetchOccurrenceExceptions } from '@/lib/calendar/exceptionsApi'
import { activityOccursOnDate, formatLocalDateKey } from '@/lib/calendar/utils'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { translate } from '@/lib/i18n'

// How many days ahead to expand recurring activities into individual occurrences.
// Keeps the "rolling" upcoming list populated even for children whose only
// scheduled items are weekly recurring activities.
const RECURRING_LOOKAHEAD_DAYS = 45
const MAX_UPCOMING_EVENTS = 8

export interface UpcomingEventItem {
  id: string
  activityName: string
  startTime: Date
  endTime: Date
  isRecurring: boolean
  location: string | null
  notes: string | null
  color: string | null
}

interface RawCalendarEvent {
  id: string
  start_time: string
  end_time: string
  activity_name: string | null
  child_id: string | null
  notes: string | null
  location: string | null
  event_type: string | null
}

interface RawRecurringActivity {
  id: string
  activity_name: string
  days_of_week: number[]
  recurrence?: string | null
  recurrence_start?: string | null
  start_time: string
  end_time: string
  color: string | null
  child_id: string
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate())

const addDays = (date: Date, amount: number) => {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

const parseTimeOfDay = (time: string) => {
  const [rawHours = '0', rawMinutes = '0'] = time.split(':')
  return {
    hours: Number.parseInt(rawHours, 10) || 0,
    minutes: Number.parseInt(rawMinutes, 10) || 0,
  }
}

function expandRecurringOccurrences(
  activity: RawRecurringActivity,
  now: Date,
  exceptions: OccurrenceExceptions,
): UpcomingEventItem[] {
  const occurrences: UpcomingEventItem[] = []
  const today = startOfDay(now)

  for (let offset = 0; offset <= RECURRING_LOOKAHEAD_DAYS; offset++) {
    const candidateDay = addDays(today, offset)
    if (!activityOccursOnDate(activity, candidateDay)) continue

    // Cancelled (or moved) for this date only.
    const occurrence = resolveOccurrence(
      activity.id,
      formatLocalDateKey(candidateDay),
      {
        name: activity.activity_name,
        start: activity.start_time.slice(0, 5),
        end: activity.end_time.slice(0, 5),
      },
      exceptions,
    )
    if (!occurrence) continue

    const start = parseTimeOfDay(occurrence.start)
    const end = parseTimeOfDay(occurrence.end)
    const occurrenceStart = new Date(
      candidateDay.getFullYear(),
      candidateDay.getMonth(),
      candidateDay.getDate(),
      start.hours,
      start.minutes,
    )
    const occurrenceEnd = new Date(
      candidateDay.getFullYear(),
      candidateDay.getMonth(),
      candidateDay.getDate(),
      end.hours,
      end.minutes,
    )

    // Skip occurrences that have already fully ended (only relevant for today).
    if (occurrenceEnd.getTime() < now.getTime()) continue

    occurrences.push({
      id: `recurring-${activity.id}-${candidateDay.getFullYear()}-${candidateDay.getMonth()}-${candidateDay.getDate()}`,
      activityName: occurrence.name,
      startTime: occurrenceStart,
      endTime: occurrenceEnd,
      isRecurring: true,
      location: null,
      notes: null,
      color: activity.color,
    })
  }

  return occurrences
}

/**
 * Returns the next few upcoming events (today or future) for a child, merging
 * one-off `calendar_events` rows with expanded occurrences of active
 * `recurring_activities`. Sorted ascending by start time; the first item is
 * the single "next" event.
 */
export const upcomingEventsQuery = (childId: string | undefined) =>
  queryOptions({
    queryKey: ['upcomingEvents', childId],
    queryFn: async (): Promise<UpcomingEventItem[]> => {
      const now = new Date()
      const nowISO = now.toISOString()

      const [eventsResult, recurringResult] = await Promise.all([
        supabase
          .from('calendar_events')
          .select("*")
          .eq('child_id', childId!)
          .gte('end_time', nowISO)
          .order('start_time', { ascending: true })
          .limit(20),
        supabase
          .from('recurring_activities')
          .select("*")
          .eq('child_id', childId!)
          .eq('is_active', true),
      ])

      if (eventsResult.error) throw eventsResult.error
      if (recurringResult.error) throw recurringResult.error

      const dedicatedEvents: UpcomingEventItem[] = (
        notRemoved(eventsResult.data ?? []) as RawCalendarEvent[]
      ).filter((event) => !isCancelled(event)).map((event) => ({
        id: event.id,
        activityName: event.activity_name || translate("event.untitled"),
        startTime: new Date(event.start_time),
        endTime: new Date(event.end_time),
        isRecurring: false,
        location: event.location,
        notes: event.notes,
        color: null,
      }))

      const recurringActivities = notRemoved(recurringResult.data ?? []) as RawRecurringActivity[]
      const exceptions = indexOccurrenceExceptions(
        await fetchOccurrenceExceptions(
          recurringActivities,
          formatLocalDateKey(now),
          formatLocalDateKey(addDays(now, RECURRING_LOOKAHEAD_DAYS)),
        ),
      )

      const recurringEvents = recurringActivities.flatMap((activity) =>
        expandRecurringOccurrences(activity, now, exceptions),
      )

      return [...dedicatedEvents, ...recurringEvents]
        .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
        .slice(0, MAX_UPCOMING_EVENTS)
    },
    enabled: !!childId,
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
  })

export function useUpcomingEvents(childId: string | undefined) {
  return useQuery({
    ...upcomingEventsQuery(childId),
    // A list saved before going offline may hold what is over by now.
    select: (events) => {
      const now = Date.now()
      return events.filter((event) => new Date(event.endTime).getTime() >= now)
    },
  })
}
