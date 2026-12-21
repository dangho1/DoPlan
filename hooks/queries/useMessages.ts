import { supabase } from '@/lib/supabase'
import { track } from '@/lib/analytics'
import type { Message } from '@/lib/types'
import { applyReaction } from '@/lib/chat/reactions'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export const MESSAGE_PAGE_SIZE = 40;

/** Prefix shared by every paged query for one chat. */
export const messageQueryKeyBase = (
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
) => ['messages', conversationId ?? friendId, currentUserId, friendId] as const;

export function useMessages(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
  /** Number of newest messages to fetch; the screen grows this to page back. */
  limit = MESSAGE_PAGE_SIZE,
  search = '',
  searchOffset = 0,
  /** Only messages after this time: the chat was left and came back (DOP-183). */
  since: string | null = null,
  /** False while it is not yet known whether older messages are hidden. */
  ready = true,
) {
  return useQuery({
    queryKey: [
      ...messageQueryKeyBase(currentUserId, friendId, conversationId),
      limit,
      search,
      searchOffset,
      since,
    ],
    queryFn: async () => {
      let query = supabase.from('messages').select('*')

      if (conversationId) {
        query = query.eq('conversation_id', conversationId)
      } else if (currentUserId && friendId) {
        query = query.or(
          `and(sender_id.eq.${currentUserId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${currentUserId})`,
        )
      }

      if (since) {
        query = query.gt('created_at', since)
      }

      if (search) {
        // Escape the literal for PostgreSQL, then quote it for PostgREST's OR grammar.
        const pattern = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const filter = '"' + pattern.replace(/["\\]/g, '\\$&') + '"';
        query = query.or(`content.imatch.${filter},attachment_name.imatch.${filter}`);
      }

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(searchOffset, searchOffset + limit - 1)

      if (error) throw error

      // Newest first from the database, oldest first for the list.
      return (data ?? []).reverse() as Message[]
    },
    enabled: ready && !!(currentUserId && (conversationId || friendId)),
    staleTime: 0,
  })
}

export type OutgoingMessage = {
  content?: string;
  attachment?: { path: string; type: string; name: string };
  /** Quote the message being replied to (DOP-152). */
  replyToId?: string | null;
};

export function useSendMessage(
  currentUserId: string | undefined,
  receiverId: string | undefined,
  conversationId?: string | null,
  /** Direct chats keep a receiver_id for legacy messages; group chats do not. */
  isDirect = true,
) {
  const queryClient = useQueryClient()
  const baseKey = messageQueryKeyBase(currentUserId, receiverId, conversationId)

  const updateCachedMessages = (
    updater: (messages: Message[]) => Message[],
  ) => {
    queryClient.setQueriesData<Message[]>({
      queryKey: baseKey,
      predicate: (query) => query.queryKey[baseKey.length + 1] === '',
    }, (old = []) => updater(old))
  }

  return useMutation({
    mutationFn: async (payload: string | OutgoingMessage) => {
      const outgoing =
        typeof payload === 'string' ? { content: payload } : payload;
      const { data, error } = await supabase
        .from('messages')
        .insert({
          sender_id: currentUserId!,
          receiver_id: isDirect ? receiverId! : null,
          content: outgoing.content ?? '',
          attachment_url: outgoing.attachment?.path ?? null,
          attachment_type: outgoing.attachment?.type ?? null,
          attachment_name: outgoing.attachment?.name ?? null,
          // Only send the column when replying so a database that has not run
          // chat_reactions_replies.sql keeps accepting normal messages.
          ...(outgoing.replyToId ? { reply_to_id: outgoing.replyToId } : {}),
          read: false,
          conversation_id: conversationId || null,
        })
        .select()
        .single()

      if (error) throw error
      track('chat_message_sent', { attachment: !!outgoing.attachment })
      return data as Message
    },
    onMutate: async (payload) => {
      const outgoing =
        typeof payload === 'string' ? { content: payload } : payload;
      const optimisticMsg: Message = {
        id: `optimistic-${Date.now()}`,
        sender_id: currentUserId!,
        receiver_id: isDirect ? (receiverId ?? null) : null,
        attachment_url: outgoing.attachment?.path ?? null,
        attachment_type: outgoing.attachment?.type ?? null,
        attachment_name: outgoing.attachment?.name ?? null,
        content: outgoing.content ?? '',
        read: false,
        conversation_id: conversationId || null,
        created_at: new Date().toISOString(),
        updated_at: null,
        reactions: {},
        reply_to_id: outgoing.replyToId ?? null,
      }
      updateCachedMessages((old) => [...old, optimisticMsg])
      return { optimisticId: optimisticMsg.id }
    },
    onSuccess: (data, _vars, context) => {
      updateCachedMessages((old) => {
        const filtered = old.filter((m) => m.id !== context?.optimisticId)
        if (filtered.some((m) => m.id === data.id)) return filtered
        return [...filtered, data]
      })
      queryClient.invalidateQueries({
        queryKey: baseKey,
        predicate: (query) => Boolean(query.queryKey[baseKey.length + 1]),
      })
      queryClient.invalidateQueries({ queryKey: ['conversations', currentUserId] })
    },
    onError: (_err, _vars, context) => {
      updateCachedMessages((old) =>
        old.filter((m) => m.id !== context?.optimisticId),
      )
    },
  })
}

/** Toggle one emoji on a message (DOP-152). */
export function useSetMessageReaction(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
) {
  const queryClient = useQueryClient()
  const baseKey = messageQueryKeyBase(currentUserId, friendId, conversationId)

  const updateEveryMessageList = (updater: (messages: Message[]) => Message[]) => {
    queryClient.setQueriesData<Message[]>({ queryKey: baseKey }, (old = []) =>
      updater(old),
    )
  }

  return useMutation({
    mutationFn: async ({
      messageId,
      emoji,
    }: {
      messageId: string
      emoji: string | null
    }) => {
      const { error } = await supabase.rpc('set_message_reaction', {
        p_message_id: messageId,
        p_emoji: emoji,
      })
      if (error) throw error
    },
    onMutate: async ({ messageId, emoji }) => {
      if (!currentUserId) return
      updateEveryMessageList((old) =>
        old.map((message) =>
          message.id === messageId
            ? {
                ...message,
                reactions: applyReaction(message.reactions, currentUserId, emoji),
              }
            : message,
        ),
      )
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: baseKey })
    },
  })
}

/** Delete one of your own messages (DOP-152). */
export function useDeleteMessage(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
) {
  const queryClient = useQueryClient()
  const baseKey = messageQueryKeyBase(currentUserId, friendId, conversationId)

  return useMutation({
    mutationFn: async (messageId: string) => {
      const { error } = await supabase
        .from('messages')
        .delete()
        .eq('id', messageId)
        .eq('sender_id', currentUserId!)
      if (error) throw error
    },
    onMutate: async (messageId) => {
      queryClient.setQueriesData<Message[]>({ queryKey: baseKey }, (old = []) =>
        old.filter((message) => message.id !== messageId),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations', currentUserId] })
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: baseKey })
    },
  })
}

export function useMarkMessagesRead(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      if (conversationId) {
        const { error } = await supabase
          .from('messages')
          .update({ read: true })
          .eq('conversation_id', conversationId)
          .neq('sender_id', currentUserId!)
          .eq('read', false)
        if (error) throw error
        return
      }

      let query = supabase
        .from('messages')
        .update({ read: true })
        .eq('sender_id', friendId!)
        .eq('receiver_id', currentUserId!)
        .eq('read', false)

      await query
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['friends'] })
    },
  })
}

/** Mark every unread message in every chat as read (DOP-106). */
export function useMarkAllMessagesRead(currentUserId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('mark_all_messages_read')
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['messages'] })
      queryClient.invalidateQueries({ queryKey: ['conversations', currentUserId] })
      queryClient.invalidateQueries({ queryKey: ['friends', currentUserId] })
    },
  })
}
