import { isNotInstalled } from '@/hooks/queries/useExpenses'
import { newId } from '@/lib/outbox'
import type { SharedList, SharedListItem } from '@/lib/sharedLists'
import { supabase } from '@/lib/supabase'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

export const sharedListsKey = (userId: string | undefined) => ['sharedLists', userId] as const

/** Every list this person can open. Null when chat_polls_lists.sql has not been run yet. */
export function useSharedLists(userId: string | undefined) {
  return useQuery({
    queryKey: sharedListsKey(userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_shared_lists')
      if (error && isNotInstalled(error)) return null
      if (error) throw error
      return data as unknown as SharedList[]
    },
    enabled: !!userId,
    staleTime: 60 * 1000,
  })
}

/** What one ticks off is ticked off for the others while the app is open. */
export function useSharedListUpdates(userId: string | undefined) {
  const queryClient = useQueryClient()
  const { data } = useSharedLists(userId)
  const live = !!data
  useEffect(() => {
    if (!userId || !live) return
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ['sharedLists'] })
    const channel = supabase
      .channel(`shared-lists-${userId}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_lists' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_list_items' }, refresh)
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [live, queryClient, userId])
}

type SharedListInput = Pick<SharedList, 'title' | 'notes' | 'start_date' | 'due_date'>

const daysAndText = (input: SharedListInput) => ({
  p_title: input.title,
  p_notes: input.notes,
  p_start: input.start_date,
  p_due: input.due_date,
})

/** Making, sending and changing a list. */
export function useSharedListActions() {
  const queryClient = useQueryClient()
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['sharedLists'] })

  const create = useMutation({
    mutationFn: async (input: SharedListInput & { id: string; items: string[]; people: string[] }) => {
      const { error } = await supabase.rpc('create_shared_list', {
        p_id: input.id,
        ...daysAndText(input),
        p_items: input.items,
        p_people: input.people,
      })
      if (error) throw error
    },
    onSettled,
  })

  const send = useMutation({
    mutationFn: async (input: { id: string; conversationId: string; message: string }) => {
      const { error } = await supabase.rpc('send_list_in_chat', {
        p_list: input.id,
        p_conversation: input.conversationId,
        p_message: input.message,
      })
      if (error) throw error
    },
    onSettled,
  })

  const change = useMutation({
    mutationFn: async (input: SharedListInput & { id: string; people: string[] }) => {
      const { error } = await supabase.rpc('change_shared_list', {
        p_list: input.id,
        ...daysAndText(input),
        p_people: input.people,
      })
      if (error) throw error
    },
    onSettled,
  })

  const leave = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('leave_shared_list', { p_list: id })
      if (error) throw error
    },
    onSettled,
  })

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('shared_lists').delete().eq('id', id)
      if (error) throw error
    },
    onSettled,
  })

  return { create, send, change, leave, remove }
}

type ItemChange =
  | { kind: 'add'; title: string; id?: string }
  | { kind: 'tick'; id: string; done: boolean }
  | { kind: 'remove'; id: string }

const applyChange = (
  items: SharedListItem[],
  change: ItemChange & { id: string },
  userId: string | undefined,
): SharedListItem[] => {
  if (change.kind === 'add')
    return [...items, { id: change.id, title: change.title, done: false, done_by: null }]
  if (change.kind === 'remove') return items.filter(({ id }) => id !== change.id)
  return items.map((item) =>
    item.id === change.id
      ? { ...item, done: change.done, done_by: change.done ? (userId ?? null) : null }
      : item,
  )
}

/** What is on a list. Shown at once, and put back when it could not be saved. */
export function useSharedListItems(listId: string, userId: string | undefined) {
  const queryClient = useQueryClient()
  const queryKey = sharedListsKey(userId)

  const mutation = useMutation({
    mutationKey: ['sharedListItems'],
    scope: { id: `list-${listId}` },
    mutationFn: async (change: ItemChange & { id: string }) => {
      const table = supabase.from('shared_list_items')
      const { error } =
        change.kind === 'add'
          ? await table.insert({ id: change.id, list_id: listId, title: change.title })
          : change.kind === 'tick'
            ? await table.update({ done: change.done }).eq('id', change.id)
            : await table.delete().eq('id', change.id)
      if (error) throw error
    },
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<SharedList[] | null>(queryKey, (lists) =>
        lists?.map((list) =>
          list.id === listId ? { ...list, items: applyChange(list.items, change, userId) } : list,
        ),
      )
    },
    onSettled: () => {
      // With several taps in a row only the last one loads it again.
      if (queryClient.isMutating({ mutationKey: ['sharedListItems'] }) > 1) return
      return queryClient.invalidateQueries({ queryKey })
    },
  })

  return (change: ItemChange, onError: () => void) =>
    mutation.mutate({ ...change, id: change.id ?? newId() }, { onError })
}

/** Ticks off one with nothing on it. Shown at once, and put back when it could not be saved. */
export function useSharedListDone(userId: string | undefined) {
  const queryClient = useQueryClient()
  const queryKey = sharedListsKey(userId)
  return useMutation({
    mutationKey: ['sharedListItems'],
    mutationFn: async ({ id, done }: { id: string; done: boolean }) => {
      const { error } = await supabase.rpc('set_shared_list_done', { p_list: id, p_done: done })
      if (error) throw error
    },
    onMutate: async ({ id, done }) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<SharedList[] | null>(queryKey, (lists) =>
        lists?.map((list) =>
          list.id === id ? { ...list, done, done_by: done ? (userId ?? null) : null } : list,
        ),
      )
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ['sharedListItems'] }) > 1) return
      return queryClient.invalidateQueries({ queryKey })
    },
  })
}
