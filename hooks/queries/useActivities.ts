import { supabase } from '@/lib/supabase'
import type { RecurringActivity, RecurringActivityInsert, RecurringActivityUpdate } from '@/lib/types'
import { newId } from '@/lib/outbox'
import { saveOrQueue } from '@/lib/outboxStore'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export const activitiesQuery = (childId: string | undefined) =>
  queryOptions({
    queryKey: ['activities', childId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recurring_activities')
        .select('*')
        .eq('child_id', childId!)
        .order('activity_name')

      if (error) throw error
      return (data ?? []) as RecurringActivity[]
    },
    enabled: !!childId,
    staleTime: 2 * 60 * 1000,
  })

export function useActivities(childId: string | undefined) {
  return useQuery(activitiesQuery(childId))
}

export function useSaveActivity(childId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      activity,
      userId,
      editingIds = [],
    }: {
      activity: Omit<RecurringActivityInsert, 'child_id' | 'user_id'>
      userId: string
      /** The activity being changed, and the same one for other children. */
      editingIds?: string[]
    }) => {
      const payload = { ...activity, child_id: childId!, user_id: userId }

      if (editingIds.length > 0) {
        const { error } = await supabase
          .from('recurring_activities')
          .update(activity as RecurringActivityUpdate)
          .in('id', editingIds)

        if (error) throw error
        return editingIds
      } else {
        const row = { ...payload, id: newId() }
        await saveOrQueue(userId, 'recurring_activities', [row], activity.activity_name)
        return [row.id]
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['familyCalendar'] })
    },
  })
}

export function useDeleteActivity() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (activityIds: string[]) => {
      const { error } = await supabase
        .from('recurring_activities')
        .delete()
        .in('id', activityIds)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['familyCalendar'] })
    },
  })
}

export function useToggleActivity() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ activityId, isActive }: { activityId: string; isActive: boolean }) => {
      const { error } = await supabase
        .from('recurring_activities')
        .update({ is_active: !isActive })
        .eq('id', activityId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['familyCalendar'] })
    },
  })
}

/**
 * This activity and the ones added together with it for other children, as far
 * as they still wait for an answer. One question gets one answer.
 */
export async function fetchPendingTogether(
  table: 'calendar_events' | 'recurring_activities',
  id: string,
): Promise<string[]> {
  const { data: row, error } = await supabase
    .from(table)
    .select('created_at, user_id, activity_name, start_time')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!row?.created_at || !row.user_id || !row.activity_name) return [id]

  const { data, error: togetherError } = await supabase
    .from(table)
    .select('id')
    .eq('created_at', row.created_at)
    .eq('user_id', row.user_id)
    .eq('activity_name', row.activity_name)
    .eq('start_time', row.start_time)
    .eq('approval_status', 'pending')
  if (togetherError) throw togetherError
  return data.length > 0 ? data.map((other) => other.id) : [id]
}

export function useApproveActivity() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      table,
      decision = 'approved',
    }: {
      id: string
      table: 'calendar_events' | 'recurring_activities'
      /** A pending activity can be approved or declined (DOP-189). */
      decision?: 'approved' | 'declined'
    }) => {
      const { data, error } = await supabase
        .from(table)
        .update({ approval_status: decision })
        .in('id', await fetchPendingTogether(table, id))
        .eq('approval_status', 'pending')
        .select('id')

      if (error) throw error
      if (data.length === 0) throw new Error('activity-already-decided')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['familyCalendar'] })
      queryClient.invalidateQueries({ queryKey: ['pendingActivities'] })
    },
  })
}

export type ActivityException = {
  id: string
  occurrence_date: string
  is_cancelled: boolean
}

export function useActivityExceptions(activityId: string | undefined) {
  return useQuery({
    queryKey: ['activityExceptions', activityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recurring_activity_exceptions')
        .select('id, occurrence_date, is_cancelled')
        .eq('activity_id', activityId!)

      if (error) throw error
      return (data ?? []) as ActivityException[]
    },
    enabled: !!activityId,
    staleTime: 30 * 1000,
  })
}

export function useClearActivityExceptions() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (activityIds: string[]) => {
      const { error } = await supabase
        .from('recurring_activity_exceptions')
        .delete()
        .in('activity_id', activityIds)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activityExceptions'] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['familyCalendar'] })
    },
  })
}
