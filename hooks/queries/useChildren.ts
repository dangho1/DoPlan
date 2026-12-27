import { supabase } from '@/lib/supabase'
import { isValidBirthDate } from '@/lib/dateUtils'
import { currencyForRegion } from '@/lib/currency'
import { getCountry } from '@/lib/country'
import { formatLocalDateKey } from '@/lib/calendar/utils'
import { withItemsOn } from '@/lib/packing'
import { track } from '@/lib/analytics'
import { CHILD_COLOR_SWATCHES } from '@/constants/ChildColors'
import type { Child } from '@/lib/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export function useChildren(userId: string | undefined) {
  return useQuery({
    queryKey: ['children', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_children')
        .select('children(*)')
        .eq('user_id', userId!)

      if (error) throw error

      return (data ?? [])
        .map((item) => item.children)
        .filter((c): c is Child => c !== null)
        .flat()
    },
    enabled: !!userId,
    staleTime: 2 * 60 * 1000,
  })
}

export function useChild(childId: string | undefined) {
  return useQuery({
    queryKey: ['child', childId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('children')
        .select('*')
        .eq('id', childId!)
        .single()

      if (error) throw error
      return data as Child
    },
    enabled: !!childId,
  })
}

export function useAddChild(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      name,
      dateOfBirth,
    }: {
      name: string
      dateOfBirth: string
    }) => {
      const normalizedName = name.trim()

      // The date picker only produces ISO dates, but a stale value (or a
      // future integration) must never reach the database: "0000-00-00" used
      // to be stored and rendered as "Invalid Date / NaN years old".
      if (dateOfBirth && !isValidBirthDate(dateOfBirth)) {
        throw new Error('invalid-birth-date')
      }

      const { data: existingChildren, error: existingChildrenError } = await supabase
        .from('user_children')
        .select('children(name, color)')
        .eq('user_id', userId!)

      if (existingChildrenError) throw existingChildrenError

      const hasDuplicateName = (existingChildren ?? []).some((item) => {
        const child = Array.isArray(item.children) ? item.children[0] : item.children
        return child?.name.trim().toLowerCase() === normalizedName.toLowerCase()
      })

      if (hasDuplicateName) {
        throw new Error('duplicate-child-name')
      }

      // Assign a color not already used by this user's other children so each
      // child keeps a single, distinct color everywhere (DOP-143).
      const usedColors = new Set(
        (existingChildren ?? [])
          .map((item) =>
            Array.isArray(item.children) ? item.children[0] : item.children,
          )
          .map((child) => child?.color)
          .filter((c): c is string => typeof c === 'string' && c.length > 0),
      )
      const color =
        CHILD_COLOR_SWATCHES.find((swatch) => !usedColors.has(swatch)) ??
        CHILD_COLOR_SWATCHES[
          (existingChildren ?? []).length % CHILD_COLOR_SWATCHES.length
        ]

      const { data: childData, error: childError } = await supabase
        .from('children')
        .insert({
          name: normalizedName,
          date_of_birth: dateOfBirth || null,
          avatar_url: null,
          color,
          currency: currencyForRegion(getCountry()),
        })
        .select()
        .single()

      if (childError) throw childError

      const { error: linkError } = await supabase
        .from('user_children')
        .insert({ user_id: userId!, child_id: childData.id })

      if (linkError) {
        await supabase.from('children').delete().eq('id', childData.id)
        throw linkError
      }

      track('child_created')
      return childData
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['children', userId] })
    },
  })
}

/** Saves what some children take along when they change hands. */
export function useSavePackingLists(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      day,
      lists,
    }: {
      day: string
      lists: { childId: string; always: string[]; onlyThen: string[] }[]
    }) => {
      for (const { childId, always, onlyThen } of lists) {
        // Asked again here: the other parent may have written for another day.
        const { data: child, error: readError } = await supabase
          .from('children')
          .select('packing_once')
          .eq('id', childId)
          .single()
        if (readError) throw readError
        const { error } = await supabase
          .from('children')
          .update({
            packing_list: always,
            packing_once: withItemsOn(child.packing_once, day, onlyThen, formatLocalDateKey(new Date())),
          })
          .eq('id', childId)
          .select('id')
          .single()
        if (error) throw error
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['child'] })
      return queryClient.invalidateQueries({ queryKey: ['children', userId] })
    },
  })
}

/**
 * Takes a child away from this user. The others keep the child and everything
 * about it; only when no other guardian is left is it deleted.
 */
export function useDeleteChild(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    // What the user was told: that others keep the child, or that it is deleted.
    mutationFn: async ({ childId, isShared }: { childId: string; isShared: boolean }) => {
      const { data: others, error: othersError } = await supabase
        .from('user_children')
        .select('user_id')
        .eq('child_id', childId)
        .eq('role', 'guardian')
        .neq('user_id', userId!)
      if (othersError) throw othersError
      // Somebody joined or left since then, so it is not what they agreed to.
      if (others.length > 0 !== isShared) throw new Error('guardians-changed')

      // An older database deletes the child for everyone in delete_child().
      const { error } =
        others.length > 0
          ? await supabase
              .from('user_children')
              .delete()
              .eq('child_id', childId)
              .eq('user_id', userId!)
          : await supabase.rpc('delete_child', { child_uuid: childId })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['children', userId] })
    },
  })
}
