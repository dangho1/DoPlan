import { supabase } from '@/lib/supabase'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export type ReportReason = 'harassment' | 'threat' | 'inappropriate' | 'spam' | 'other'

export const REPORT_REASONS: ReportReason[] = [
  'harassment',
  'threat',
  'inappropriate',
  'spam',
  'other',
]

export interface BlockedUser {
  user_id: string
  display_name: string
  username: string | null
  avatar_url: string | null
  blocked_at: string
}

// The block and report functions come from supabase/chat_block_report.sql and
// are not in database.types.ts until `npm run codegen` has been run against a
// project that has the file applied.
type LooseRpc = (
  fn: string,
  args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>
const rpc = supabase.rpc.bind(supabase) as unknown as LooseRpc

export async function fetchBlockedUsers() {
  const { data, error } = await rpc('list_blocked_users')
  if (error) throw error
  return (data ?? []) as BlockedUser[]
}

export function useBlockedUsers(userId: string | undefined) {
  return useQuery({
    queryKey: ['blockedUsers', userId],
    queryFn: fetchBlockedUsers,
    enabled: !!userId,
    staleTime: 30 * 1000,
  })
}

/** Blocking ends the friendship and removes the two-person chat. */
export function useBlockUser(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (blockedUserId: string) => {
      const { error } = await rpc('block_user', { p_user_id: blockedUserId })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blockedUsers', userId] })
      queryClient.invalidateQueries({ queryKey: ['friends', userId] })
      queryClient.invalidateQueries({ queryKey: ['friendRequests', userId] })
      queryClient.invalidateQueries({ queryKey: ['sentRequests', userId] })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
      queryClient.invalidateQueries({ queryKey: ['conversation'] })
      queryClient.invalidateQueries({ queryKey: ['messages'] })
    },
  })
}

export function useUnblockUser(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (blockedUserId: string) => {
      const { error } = await supabase
        .from('user_blocks' as never)
        .delete()
        .eq('blocker_id', userId!)
        .eq('blocked_id', blockedUserId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blockedUsers', userId] })
      queryClient.invalidateQueries({ queryKey: ['friends', userId] })
      // Their old group messages become visible again.
      queryClient.invalidateQueries({ queryKey: ['messages'] })
      queryClient.invalidateQueries({ queryKey: ['conversations', userId] })
    },
  })
}

export interface ReportInput {
  /** Report a specific message (the person is taken from it)... */
  messageId?: string | null
  /** ...or a person you share a chat with. */
  userId?: string | null
  reason: ReportReason
  details?: string
}

export function useSubmitReport() {
  return useMutation({
    mutationFn: async ({ messageId, userId, reason, details }: ReportInput) => {
      const { error } = await rpc('submit_report', {
        p_message_id: messageId ?? null,
        p_user_id: userId ?? null,
        p_reason: reason,
        p_details: details?.trim() ? details.trim() : null,
      })
      if (error) throw error
    },
  })
}
