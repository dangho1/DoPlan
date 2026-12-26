import { readDepartures } from '@/lib/chat/departures'
import { findMainChat } from '@/lib/chat/mainChat'
import { shownNames } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import type { ConversationDetails, ConversationWithDetails } from '@/lib/types'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export function useConversations(userId: string | undefined) {
  return useQuery({
    queryKey: ['conversations', userId],
    queryFn: async () => {
      const { data: conversations, error } = await supabase
        .from('conversations')
        .select('*')
        .contains('participant_ids', [userId!])
        .order('created_at', { ascending: false })

      if (error) throw error

      const { data: overview, error: overviewError } = await supabase.rpc(
        'conversation_overview',
      )
      if (overviewError) throw overviewError

      const overviewById = new Map(
        (overview ?? []).map((row) => [row.conversation_id, row]),
      )

      // Two-person chats this user has left stay hidden until a new message
      // arrives (DOP-183); the overview only counts messages after that.
      const { data: ownRows, error: ownRowsError } = await supabase
        .from('conversation_participants')
        .select('conversation_id, cleared_at')
        .eq('user_id', userId!)
      if (ownRowsError) throw ownRowsError
      const clearedById = new Map(
        (ownRows ?? []).map((row) => [row.conversation_id, row.cleared_at]),
      )
      const visibleConversations = (conversations ?? []).filter(
        (conversation) =>
          !clearedById.get(conversation.id) ||
          !!overviewById.get(conversation.id)?.last_message_time,
      )

      // A last message without text is a picture or file, or was deleted.
      const wordlessIds = (overview ?? [])
        .filter((row) => row.last_message_id && !row.last_message?.trim())
        .map((row) => row.last_message_id)
      const deletedIds = new Set<string>()
      if (wordlessIds.length > 0) {
        const { data: wordless, error: wordlessError } = await supabase
          .from('messages')
          .select('*')
          .in('id', wordlessIds)
        if (wordlessError) throw wordlessError
        for (const message of wordless ?? []) {
          if (message.deleted_at) deletedIds.add(message.id)
        }
      }

      const otherParticipantIds = Array.from(
        new Set(
          visibleConversations.flatMap((conversation) =>
            conversation.participant_ids.filter((id: string) => id !== userId),
          ),
        ),
      )

      // Whoever has left is still named in the list.
      const departedIds = visibleConversations.flatMap((conversation) =>
        (readDepartures(conversation.departures) ?? []).map((item) => item.user_id),
      )
      const shownIds = [...new Set([...otherParticipantIds, ...departedIds])]
      const profilesById = new Map<
        string,
        { display_name: string; avatar_url: string | null }
      >()

      if (shownIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from('user_profiles')
          .select('user_id, first_name, display_name, avatar_url')
          .in('user_id', shownIds)

        if (profilesError) throw profilesError

        const names = shownNames(profiles ?? [])
        for (const profile of profiles ?? []) {
          profilesById.set(profile.user_id, {
            display_name: names.get(profile.user_id) || profile.display_name,
            avatar_url: profile.avatar_url,
          })
        }
      }

      const conversationsWithDetails: ConversationWithDetails[] = visibleConversations.map((conversation) => {
        const otherParticipantId = conversation.participant_ids.find(
          (id: string) => id !== userId,
        )
        const otherProfile = otherParticipantId
          ? profilesById.get(otherParticipantId)
          : undefined
        const summary = overviewById.get(conversation.id)
        const departed = readDepartures(conversation.departures)?.at(-1)
        const lastDeparture = departed
          ? { ...departed, name: profilesById.get(departed.user_id)?.display_name ?? departed.name }
          : null
        const lastTime = summary?.last_message_time

        return {
          conversation_id: conversation.id,
          avatar_path: conversation.avatar_path,
          theme: conversation.theme,
          title: conversation.title,
          created_by: conversation.created_by,
          participant_ids: conversation.participant_ids,
          created_at: conversation.created_at,
          last_message_id: summary?.last_message_id ?? null,
          last_message: summary?.last_message ?? null,
          last_message_deleted: !!summary && deletedIds.has(summary.last_message_id),
          last_message_sender_id: summary?.last_message_sender_id ?? null,
          last_message_time: summary?.last_message_time ?? null,
          last_message_read: summary?.last_message_read ?? null,
          last_departure:
            lastDeparture && (!lastTime || Date.parse(lastDeparture.at) > Date.parse(lastTime))
              ? lastDeparture
              : null,
          participant_count: conversation.participant_ids.length,
          // Alone in the chat: it keeps the name of the one who left.
          other_participant_name: otherParticipantId
            ? otherProfile?.display_name
            : (lastDeparture?.name ?? undefined),
          other_participant_avatar: otherProfile?.avatar_url,
          other_participant_id: otherParticipantId,
          unread_count: Number(summary?.unread_count ?? 0),
        }
      })

      return conversationsWithDetails.sort((a, b) => {
        if (!a.last_message_time && !b.last_message_time) {
          return new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime()
        }
        if (!a.last_message_time) return 1
        if (!b.last_message_time) return -1
        return new Date(b.last_message_time).getTime() - new Date(a.last_message_time).getTime()
      })
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  })
}

export function useSetConversationPhoto(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      conversationId,
      avatarPath,
      previousPath,
    }: {
      conversationId: string
      avatarPath: string | null
      previousPath?: string | null
    }) => {
      const { error } = await supabase
        .from('conversations')
        .update({ avatar_path: avatarPath })
        .eq('id', conversationId)
        .select('id')
        .single()

      if (error) throw error
      if (previousPath && previousPath !== avatarPath) {
        void supabase.storage.from('chat-attachments').remove([previousPath])
      }
    },
    onSuccess: (_data, { conversationId }) => {
      void queryClient.invalidateQueries({ queryKey: ['conversation', conversationId] })
      void queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

export function useCreateConversation(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      participantIds,
      title,
    }: {
      participantIds: string[]
      title?: string
    }) => {
      const { data, error } = await supabase.rpc('create_conversation', {
        p_created_by: userId!,
        p_participant_ids: participantIds,
        p_title: title,
      })

      if (error) throw error
      return data as string
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

/**
 * The id of the main chat with a friend, started if there is none. Asks the
 * database first, so that both people end up in the same chat.
 */
export function useOpenMainChat(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (friendId: string) => {
      const { data: chats, error } = await supabase
        .from('conversations')
        .select('id, title, participant_ids, created_at')
        .contains('participant_ids', [userId!, friendId])
      if (error) throw error

      const existing = findMainChat(chats ?? [], userId!, friendId)
      if (existing) return existing.id

      const { data, error: createError } = await supabase.rpc('create_conversation', {
        p_created_by: userId!,
        p_participant_ids: [userId!, friendId],
      })
      if (createError) throw createError
      return data as string
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

export const conversationQuery = (
  conversationId: string | undefined,
  userId: string | undefined,
) =>
  queryOptions({
    queryKey: ['conversation', conversationId, userId],
    queryFn: async () => {
      const { data: conversation, error } = await supabase
        .from('conversations')
        .select('*')
        .eq('id', conversationId!)
        .single()

      if (error) throw error

      const departures = readDepartures(conversation.departures)
      const { data: profiles, error: profilesError } = await supabase
        .from('user_profiles')
        .select('user_id, first_name, display_name, username, avatar_url')
        .in('user_id', [
          ...new Set([
            ...conversation.participant_ids,
            ...(departures ?? []).map((item) => item.user_id),
          ]),
        ])

      if (profilesError) throw profilesError

      const names = shownNames(profiles ?? [])

      const { data: ownRow } = await supabase
        .from('conversation_participants')
        .select('cleared_at')
        .eq('conversation_id', conversationId!)
        .eq('user_id', userId!)
        .maybeSingle()

      return {
        ...conversation,
        ...(departures && {
          departures: departures.map((item) => ({
            ...item,
            name: names.get(item.user_id) || item.name,
          })),
        }),
        members: (profiles ?? [])
          .filter((profile) => conversation.participant_ids.includes(profile.user_id))
          .map((profile) => ({
            ...profile,
            display_name: names.get(profile.user_id) || profile.display_name,
          })),
        cleared_at: ownRow?.cleared_at ?? null,
      } as ConversationDetails
    },
    enabled: !!conversationId && !!userId,
    staleTime: 30 * 1000,
  })

export function useConversation(
  conversationId: string | undefined,
  userId: string | undefined,
) {
  return useQuery(conversationQuery(conversationId, userId))
}

export function useAddConversationParticipants(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      conversationId,
      participantIds,
    }: {
      conversationId: string
      participantIds: string[]
    }) => {
      const uniqueParticipantIds = Array.from(new Set(participantIds))

      if (uniqueParticipantIds.length === 0) return

      const { error } = await supabase.rpc('add_conversation_participants', {
        p_conversation_id: conversationId,
        p_user_ids: uniqueParticipantIds,
      })

      if (error) throw error
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['conversation', variables.conversationId],
      })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

export function useAddConversationParticipant(userId: string | undefined) {
  const addParticipants = useAddConversationParticipants(userId)

  return {
    ...addParticipants,
    mutate: (
      variables: { conversationId: string; participantId: string },
      options?: Parameters<typeof addParticipants.mutate>[1],
    ) =>
      addParticipants.mutate(
        {
          conversationId: variables.conversationId,
          participantIds: [variables.participantId],
        },
        options,
      ),
    mutateAsync: (
      variables: { conversationId: string; participantId: string },
      options?: Parameters<typeof addParticipants.mutateAsync>[1],
    ) =>
      addParticipants.mutateAsync(
        {
          conversationId: variables.conversationId,
          participantIds: [variables.participantId],
        },
        options,
      ),
  }
}

export function useRemoveConversationParticipant(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      conversationId,
      participantId,
    }: {
      conversationId: string
      participantId: string
    }) => {
      const { error } = await supabase.rpc('remove_conversation_participant', {
        p_conversation_id: conversationId,
        p_user_id: participantId,
      })

      if (error) throw error
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['conversation', variables.conversationId],
      })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

export function useLeaveConversation(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { error } = await supabase.rpc('leave_conversation', {
        p_conversation_id: conversationId,
      })

      if (error) throw error
    },
    onSuccess: (_data, conversationId) => {
      queryClient.removeQueries({ queryKey: ['conversation', conversationId] })
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

/** Deletes a chat and its messages for everyone. Only admins may (DOP-183). */
export function useDeleteConversation(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { data, error } = await supabase
        .from('conversations')
        .delete()
        .eq('id', conversationId)
        .select('id')

      if (error) throw error
      // RLS turns a refused delete into "nothing deleted", not an error.
      if (!data?.length) throw new Error('Only a chat admin can delete this chat')
    },
    onSuccess: (_data, conversationId) => {
      queryClient.removeQueries({ queryKey: ['conversation', conversationId] })
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

/** Make a member admin of a chat, or take it back (DOP-183). */
export function useSetConversationAdmin(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      conversationId,
      memberId,
      isAdmin,
    }: {
      conversationId: string
      memberId: string
      isAdmin: boolean
    }) => {
      const { error } = await supabase.rpc('set_conversation_admin', {
        p_conversation_id: conversationId,
        p_user_id: memberId,
        p_is_admin: isAdmin,
      })
      if (error) throw error
    },
    onSuccess: (_data, { conversationId }) => {
      queryClient.invalidateQueries({ queryKey: ['conversation', conversationId] })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

export function useRenameConversation(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      conversationId,
      title,
    }: {
      conversationId: string
      title: string
    }) => {
      const { error } = await supabase
        .from('conversations')
        .update({ title: title.trim() || null })
        .eq('id', conversationId)

      if (error) throw error
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['conversation', variables.conversationId],
      })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

/**
 * Set (or clear, with `null`) a conversation's theme (DOP-137). Applied to the
 * cached conversation straight away so the chat repaints at once; rolled back
 * if the update fails.
 */
export function useSetConversationTheme(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      conversationId,
      theme,
    }: {
      conversationId: string
      theme: string | null
    }) => {
      const { error } = await supabase
        .from('conversations')
        .update({ theme })
        .eq('id', conversationId)

      if (error) throw error
    },
    onMutate: async ({ conversationId, theme }) => {
      const queryKey = ['conversation', conversationId]
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueriesData<ConversationDetails>({ queryKey })
      queryClient.setQueriesData<ConversationDetails>({ queryKey }, (old) =>
        old ? { ...old, theme } : old,
      )
      return { previous }
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.previous ?? []) {
        queryClient.setQueryData(key, data)
      }
    },
    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({
        queryKey: ['conversation', variables.conversationId],
      })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}
