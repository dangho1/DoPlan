import { supabase } from '@/lib/supabase'
import { track } from '@/lib/analytics'
import type { Message } from '@/lib/types'
import { isNotInstalled } from '@/hooks/queries/useExpenses'
import { newId } from '@/lib/outbox'
import { saveOrQueue } from '@/lib/outboxStore'
import { afterDeleting } from '@/lib/chat/deletedMessage'
import { applyReaction } from '@/lib/chat/reactions'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export const MESSAGE_PAGE_SIZE = 40;

/** Prefix shared by every paged query for one chat. */
export const messageQueryKeyBase = (
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
) => ['messages', conversationId ?? friendId, currentUserId, friendId] as const;

export const messagesQuery = (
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
) =>
  queryOptions({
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
        query = query.or(searchFilter(search));
      }

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(searchOffset, searchOffset + limit - 1)

      if (error) throw error

      // Newest first from the database, oldest first for the list.
      return (data ?? []).reverse() as Message[]
    },
    // Paging back (or jumping to a search hit) changes the key; keep the
    // messages on screen meanwhile, but never carry them into another chat.
    placeholderData: (
      previous: Message[] | undefined,
      previousQuery: { queryKey: readonly unknown[] } | undefined,
    ) => {
      const base = messageQueryKeyBase(currentUserId, friendId, conversationId)
      const key = previousQuery?.queryKey
      const sameChat =
        !!key &&
        base.every((part, index) => key[index] === part) &&
        key[base.length + 1] === search &&
        key[base.length + 3] === since
      return sameChat ? previous : undefined
    },
    enabled: ready && !!(currentUserId && (conversationId || friendId)),
    staleTime: 0,
  })

export function useMessages(...args: Parameters<typeof messagesQuery>) {
  return useQuery(messagesQuery(...args))
}

export type MessageMatch = Pick<Message, 'id' | 'created_at'>;

/** Escape a search for PostgreSQL's regex, then quote it for PostgREST's OR grammar. */
const searchFilter = (search: string) => {
  const pattern = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = '"' + pattern.replace(/["\\]/g, '\\$&') + '"';
  return `content.imatch.${filter},attachment_name.imatch.${filter}`;
};

/**
 * Ids of the messages that match a search, newest first. The chat keeps
 * showing the whole history and only highlights these.
 */
export function useMessageMatches(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId: string | null | undefined,
  search: string,
  since: string | null = null,
  ready = true,
) {
  return useQuery({
    queryKey: [
      ...messageQueryKeyBase(currentUserId, friendId, conversationId),
      'matches',
      search,
      since,
    ],
    queryFn: async () => {
      let query = supabase.from('messages').select('id, created_at')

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

      const { data, error } = await query
        .or(searchFilter(search))
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(500)

      if (error) throw error
      return (data ?? []) as MessageMatch[]
    },
    enabled:
      ready && !!search && !!(currentUserId && (conversationId || friendId)),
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
    /** Null while the message waits for internet. */
    mutationFn: async (payload: string | OutgoingMessage): Promise<Message | null> => {
      const outgoing =
        typeof payload === 'string' ? { content: payload } : payload;
      const row = {
          id: newId(),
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
      }
      let saved: Message | null = null
      await saveOrQueue(
        currentUserId!,
        'messages',
        [row],
        row.content || row.attachment_name || '',
        async () => {
          const { data, error } = await supabase.from('messages').insert(row).select().single()
          if (error) throw error
          saved = data as Message
        },
      )
      track('chat_message_sent', { attachment: !!outgoing.attachment })
      return saved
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
        payment_id: null,
        care_request_id: null,
        poll_id: null,
        list_id: null,
        deleted_at: null,
        pinned_at: null,
        pinned_by: null,
      }
      updateCachedMessages((old) => [...old, optimisticMsg])
      return { optimisticId: optimisticMsg.id }
    },
    onSuccess: (data, _vars, context) => {
      updateCachedMessages((old) => {
        const filtered = old.filter((m) => m.id !== context?.optimisticId)
        if (!data) return filtered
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

/** The pinned messages of a chat, latest pin first. */
export function usePinnedMessages(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId: string | undefined,
  since: string | null = null,
  ready = true,
) {
  return useQuery({
    // Same shape as the search key, so changes in the chat refresh it too.
    queryKey: [
      ...messageQueryKeyBase(currentUserId, friendId, conversationId),
      'pinned',
      'all',
      since,
    ],
    queryFn: async () => {
      let query = supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId!)
        .not('pinned_at', 'is', null)
      if (since) query = query.gt('created_at', since)
      const { data, error } = await query.order('pinned_at', { ascending: false }).limit(50)
      // chat_pins_deleted.sql has not been run yet.
      if (error && isNotInstalled(error)) return []
      if (error) throw error
      return data as Message[]
    },
    enabled: ready && !!currentUserId && !!conversationId,
  })
}

/** Messages that are quoted in the chat but lie further back than what is loaded. */
export function useQuotedMessages(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId: string | undefined,
  ids: string[],
  since: string | null = null,
  ready = true,
) {
  return useQuery({
    // Same shape as the search key, so changes in the chat refresh it too.
    queryKey: [
      ...messageQueryKeyBase(currentUserId, friendId, conversationId),
      'quoted',
      ids.join(),
      since,
    ],
    queryFn: async () => {
      let query = supabase.from('messages').select('*').in('id', ids)
      if (since) query = query.gt('created_at', since)
      const { data, error } = await query
      if (error) throw error
      return data as Message[]
    },
    enabled: ready && !!currentUserId && ids.length > 0,
  })
}

/** Pin a message for everyone in the chat, or unpin it. */
export function useSetMessagePinned(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
) {
  const queryClient = useQueryClient()
  const baseKey = messageQueryKeyBase(currentUserId, friendId, conversationId)

  return useMutation({
    mutationFn: async ({ messageId, pinned }: { messageId: string; pinned: boolean }) => {
      const { error } = await supabase.rpc('set_message_pinned', {
        p_message_id: messageId,
        p_pinned: pinned,
      })
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: baseKey }),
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

/**
 * Delete one of your own messages (DOP-152). The database keeps an empty one, so
 * the others can see that something was removed.
 */
export function useDeleteMessage(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId?: string | null,
) {
  const queryClient = useQueryClient()
  const baseKey = messageQueryKeyBase(currentUserId, friendId, conversationId)

  return useMutation({
    mutationFn: async ({ id: messageId, attachment_url }: Message) => {
      const { error } = await supabase
        .from('messages')
        .delete()
        .eq('id', messageId)
        .eq('sender_id', currentUserId!)
      if (error) throw error
      // The picture or file goes too. The message is gone even if this fails.
      if (attachment_url) {
        await supabase.storage.from('chat-attachments').remove([attachment_url]).catch(() => {})
      }
    },
    onMutate: async ({ id }) => {
      const isHistory = (key: readonly unknown[]) => key[baseKey.length + 1] === ''
      queryClient.setQueriesData<Message[]>(
        { queryKey: baseKey, predicate: ({ queryKey }) => isHistory(queryKey) },
        (old = []) => afterDeleting(old, id, new Date().toISOString()),
      )
      // Search hits, pinned messages, pictures and files.
      queryClient.setQueriesData<{ id: string }[]>(
        { queryKey: baseKey, predicate: ({ queryKey }) => !isHistory(queryKey) },
        (old = []) => old.filter((message) => message.id !== id),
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
