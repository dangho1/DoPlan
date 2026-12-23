import type { CustodyDrafts } from '@/lib/calendar/custodyPlan'
import { newPhoneContacts } from '@/lib/contactImport'
import {
  activitiesToCopy,
  activityCopy,
  contactCopy,
  sameGuardians,
  scheduleDrafts,
} from '@/lib/copyChild'
import { supabase } from '@/lib/supabase'
import type { Contact, RecurringActivity } from '@/lib/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

const fetchSchedules = async (childIds: string[]) => {
  const { data, error } = await supabase
    .from('custody_schedules')
    .select('id, child_id, user_id, color, days_of_week, day_time_ranges, week_pattern')
    .in('child_id', childIds)
  if (error) throw error
  return data ?? []
}

/** The saved custody schedules of some children, without the changes for single days. */
export function useCustodySchedules(childIds: string[], enabled: boolean) {
  const ids = [...childIds].sort()

  return useQuery({
    // Under familyCalendar, so every change to custody refreshes this too.
    queryKey: ['familyCalendar', 'schedules', ids],
    queryFn: () => fetchSchedules(ids),
    enabled: enabled && ids.length > 0,
    staleTime: 60 * 1000,
  })
}

/**
 * Gives a child some of what another one has. What is already there is left
 * out when it is saved too, so trying again after an error makes no doubles.
 */
export function useCopyToChild(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      fromId,
      toId,
      schedule,
      activities,
      contacts,
    }: {
      fromId: string
      toId: string
      schedule: boolean
      activities: RecurringActivity[]
      contacts: Contact[]
    }) => {
      if (contacts.length > 0) {
        const { data, error } = await supabase
          .from('contacts')
          .select('name, phone_number, email')
          .eq('child_id', toId)
        if (error) throw error
        const rows = newPhoneContacts(contacts.map(contactCopy), data ?? []).map((contact) => ({
          ...contact,
          child_id: toId,
          created_by: userId!,
        }))
        if (rows.length > 0) {
          const { error: insertError } = await supabase.from('contacts').insert(rows)
          if (insertError) throw insertError
        }
      }

      if (activities.length > 0) {
        const { data, error } = await supabase
          .from('recurring_activities')
          .select('*')
          .eq('child_id', toId)
        if (error) throw error
        const rows = activitiesToCopy(activities, (data ?? []) as RecurringActivity[]).map(
          (activity) => ({ ...activityCopy(activity), child_id: toId, user_id: userId! }),
        )
        if (rows.length > 0) {
          const { error: insertError } = await supabase.from('recurring_activities').insert(rows)
          if (insertError) throw insertError
        }
      }

      if (schedule) await copySchedule(fromId, toId, userId!)
    },
    onSettled: () => {
      for (const key of [
        'activities',
        'contacts',
        'familyCalendar',
        'upcomingEvents',
        'pendingActivities',
        'custodyScheduleProposals',
        'childGuardians',
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
  })
}

/**
 * Same way as from the schedule itself: a proposal the others answer, and only
 * my latest one is left for them to see.
 */
export async function proposeSchedule(childId: string, userId: string, drafts: CustodyDrafts) {
  const { data: sent, error } = await supabase
    .from('custody_schedule_change_requests')
    .insert({ child_id: childId, requested_by: userId, proposed_schedules: drafts as any, status: 'pending' })
    .select('id')
    .single()
  if (error) throw error
  const { error: oldError } = await supabase
    .from('custody_schedule_change_requests')
    .delete()
    .eq('child_id', childId)
    .eq('requested_by', userId)
    .eq('status', 'pending')
    .neq('id', sent.id)
  if (oldError) throw oldError
}

async function copySchedule(fromId: string, toId: string, userId: string) {
  // Asked again here: somebody may have joined or left since the sheet opened.
  const { data: links, error: linksError } = await supabase
    .from('user_children')
    .select('child_id, user_id')
    .in('child_id', [fromId, toId])
  if (linksError) throw linksError
  const guardiansOf = (id: string) =>
    (links ?? []).filter((link) => link.child_id === id).map((link) => link.user_id)
  const guardianIds = guardiansOf(toId)
  if (!sameGuardians(guardiansOf(fromId), guardianIds)) throw new Error('different-guardians')

  const rows = await fetchSchedules([fromId, toId])
  const drafts = scheduleDrafts(rows.filter((row) => row.child_id === fromId), guardianIds)
  if (Object.values(drafts).every((draft) => draft.days.length === 0)) throw new Error('no-schedule')

  if (guardianIds.some((id) => id !== userId)) {
    await proposeSchedule(toId, userId, drafts)
    return
  }

  const mine = drafts[userId]
  const values = {
    color: rows.find((row) => row.child_id === fromId && row.user_id === userId)!.color,
    days_of_week: mine.days,
    day_time_ranges: mine.dayTimeRanges as any,
    week_pattern: mine.weekPattern,
  }
  const existing = rows.find((row) => row.child_id === toId && row.user_id === userId)
  const { error } = existing
    ? await supabase.from('custody_schedules').update(values).eq('id', existing.id)
    : await supabase.from('custody_schedules').insert({ ...values, child_id: toId, user_id: userId })
  if (error) throw error
}
