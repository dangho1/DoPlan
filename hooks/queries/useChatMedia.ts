import { messageQueryKeyBase } from '@/hooks/queries/useMessages'
import type { ChatMediaItem } from '@/lib/chat/media'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

const LINK_SECONDS = 60 * 60

export type ChatMedia = ChatMediaItem & {
  /** Temporary link to the private file; null when it could not be made. */
  url: string | null
}

/** Everything sent in a chat that is not only text, newest first. */
export function useChatMedia(
  currentUserId: string | undefined,
  friendId: string | undefined,
  conversationId: string | undefined,
  since: string | null = null,
  ready = true,
) {
  return useQuery({
    // Same shape as the search key, so a new message refreshes this list too.
    queryKey: [
      ...messageQueryKeyBase(currentUserId, friendId, conversationId),
      'media',
      'all',
      since,
    ],
    queryFn: async (): Promise<ChatMedia[]> => {
      let query = supabase
        .from('messages')
        .select('id, created_at, sender_id, attachment_url, attachment_type, attachment_name')
        .not('attachment_url', 'is', null)

      if (conversationId) {
        query = query.eq('conversation_id', conversationId)
      } else {
        query = query.or(
          `and(sender_id.eq.${currentUserId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${currentUserId})`,
        )
      }
      if (since) query = query.gt('created_at', since)

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(500)
      if (error) throw error

      const items = (data ?? []) as ChatMediaItem[]
      if (items.length === 0) return []

      const { data: links, error: linksError } = await supabase.storage
        .from('chat-attachments')
        .createSignedUrls(items.map((item) => item.attachment_url), LINK_SECONDS)
      if (linksError) throw linksError

      const urlByPath = new Map((links ?? []).map((link) => [link.path, link.signedUrl]))
      return items.map((item) => ({ ...item, url: urlByPath.get(item.attachment_url) || null }))
    },
    enabled: ready && !!currentUserId && !!(conversationId || friendId),
    // Fetched again well before the links run out.
    staleTime: (LINK_SECONDS / 2) * 1000,
  })
}
