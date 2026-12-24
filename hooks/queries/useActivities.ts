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
      editingId,
    }: {
      activity: Omit<RecurringActivityInsert, 'child_id' | 'user_id'>
      userId: string
      editingId?: string
    }) => {
      const payload = { ...activity, child_id: childId!, user_id: userId }

      if (editingId) {
        const { error } = await supabase
          .from('recurring_activities')
          .update(activity as RecurringActivityUpdate)
          .eq('id', editingId)

        if (error) throw error
        return editingId
      } else {
        const row = { ...payload, id: newId() }
        await saveOrQueue(userId, 'recurring_activities', [row], activity.activity_name)
        return row.id
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activities', childId] })
    },
  })
}

export function useDeleteActivity(childId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (activityId: string) => {
      const { error } = await supabase
        .from('recurring_activities')
        .delete()
        .eq('id', activityId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activities', childId] })
    },
  })
}

export function useToggleActivity(childId: string | undefined) {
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
      queryClient.invalidateQueries({ queryKey: ['activities', childId] })
    },
  })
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
      const { error } = await supabase
        .from(table)
        .update({ approval_status: decision })
        .eq('id', id)
        .eq('approval_status', 'pending')
        .select('id')
        .single()

      if (error) throw error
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

export function useClearActivityExceptions(childId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (activityId: string) => {
      const { error } = await supabase
        .from('recurring_activity_exceptions')
        .delete()
        .eq('activity_id', activityId)

      if (error) throw error
    },
    onSuccess: (_data, activityId) => {
      queryClient.invalidateQueries({ queryKey: ['activityExceptions', activityId] })
      queryClient.invalidateQueries({ queryKey: ['activities', childId] })
    },
  })
}
