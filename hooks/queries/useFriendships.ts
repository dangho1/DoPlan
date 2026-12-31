import { fetchBlockedUsers } from '@/hooks/queries/useModeration'
import { shownNames } from '@/lib/names'
import { supabase } from '@/lib/supabase'
import type { FriendRequest, FriendWithMessages } from '@/lib/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

/** There is already a friendship row between the two people. */
export class FriendshipExistsError extends Error {
  constructor(readonly status: string | null) {
    super('friendship-exists')
  }
}

/** Those who share any of the children, except whoever has been blocked. */
export async function fetchFamilyIds(userId: string) {
  const { data: mine, error } = await supabase
    .from('user_children')
    .select('child_id')
    .eq('user_id', userId)
  if (error) throw error
  if (mine.length === 0) return []

  const [family, blocked] = await Promise.all([
    supabase
      .from('user_children')
      .select('user_id')
      .in('child_id', mine.map(({ child_id }) => child_id))
      .neq('user_id', userId),
    fetchBlockedUsers(),
  ])
  if (family.error) throw family.error
  return [...new Set(family.data.map(({ user_id }) => user_id))].filter(
    (id) => !blocked.some((person) => person.user_id === id),
  )
}

/** Everyone to write to: those who share a child, first, and those who said yes. */
export function useFriends(userId: string | undefined) {
  return useQuery({
    queryKey: ['friends', userId],
    queryFn: async () => {
      const { data: friendships, error } = await supabase
        .from('friendships')
        .select('id, user_id, friend_id, status, created_at')
        .eq('status', 'accepted')
        .or(`user_id.eq.${userId},friend_id.eq.${userId}`)

      if (error) throw error

      const familyIds = await fetchFamilyIds(userId!)
      const known = (friendships ?? []).map((friendship) => ({
        ...friendship,
        person: friendship.user_id === userId ? friendship.friend_id : friendship.user_id,
      }))
      const people = [
        ...known,
        ...familyIds
          .filter((id) => !known.some(({ person }) => person === id))
          .map((person) => ({ id: null, person, status: 'accepted', created_at: null })),
      ]

      const friendsData: FriendWithMessages[] = []

      for (const friendship of people) {
        const friendUserId = friendship.person

        const { data: profile } = await supabase
          .from('user_profiles')
          .select('user_id, first_name, display_name, username, avatar_url')
          .eq('user_id', friendUserId)
          .single()

        if (!profile) continue

        const { count: unreadCount } = await supabase
          .from('messages')
          .select('*', { count: 'exact', head: true })
          .eq('sender_id', friendUserId)
          .eq('receiver_id', userId!)
          .eq('read', false)

        const { data: lastMsg } = await supabase
          .from('messages')
          .select('content, created_at')
          .or(
            `and(sender_id.eq.${userId},receiver_id.eq.${friendUserId}),and(sender_id.eq.${friendUserId},receiver_id.eq.${userId})`,
          )
          .order('created_at', { ascending: false })
          .limit(1)
          .single()

        friendsData.push({
          friendship_id: friendship.id,
          is_family: familyIds.includes(profile.user_id),
          user_id: profile.user_id,
          display_name: profile.display_name,
          username: profile.username,
          avatar_url: profile.avatar_url,
          status: friendship.status,
          created_at: friendship.created_at,
          first_name: profile.first_name,
          unread_count: unreadCount ?? 0,
          last_message: lastMsg?.content ?? null,
          last_message_time: lastMsg?.created_at ?? null,
        })
      }

      const names = shownNames(friendsData)
      for (const friend of friendsData) {
        friend.display_name = names.get(friend.user_id) || friend.display_name
      }
      return friendsData.sort((a, b) => {
        if (a.is_family !== b.is_family) return a.is_family ? -1 : 1
        if (!a.last_message_time && !b.last_message_time) return 0
        if (!a.last_message_time) return 1
        if (!b.last_message_time) return -1
        return (
          new Date(b.last_message_time).getTime() -
          new Date(a.last_message_time).getTime()
        )
      })
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  })
}

export function useFriendRequests(userId: string | undefined) {
  return useQuery({
    queryKey: ['friendRequests', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('friendships')
        .select('id, user_id, created_at')
        .eq('friend_id', userId!)
        .eq('status', 'pending')

      if (error) throw error

      const requestsData: FriendRequest[] = []

      for (const request of data ?? []) {
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, username, avatar_url')
          .eq('user_id', request.user_id)
          .single()

        if (profile) {
          requestsData.push({
            friendship_id: request.id,
            user_id: profile.user_id,
            display_name: profile.display_name,
            username: profile.username,
            avatar_url: profile.avatar_url,
            created_at: request.created_at,
          })
        }
      }

      return requestsData
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  })
}

export function useSentRequests(userId: string | undefined) {
  return useQuery({
    queryKey: ['sentRequests', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('friendships')
        .select('id, friend_id, created_at')
        .eq('user_id', userId!)
        .eq('status', 'pending')

      if (error) throw error

      const sentData: FriendRequest[] = []

      for (const request of data ?? []) {
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, username, avatar_url')
          .eq('user_id', request.friend_id)
          .single()

        if (profile) {
          sentData.push({
            friendship_id: request.id,
            user_id: profile.user_id,
            display_name: profile.display_name,
            username: profile.username,
            avatar_url: profile.avatar_url,
            created_at: request.created_at,
          })
        }
      }

      return sentData
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  })
}

function invalidateFriendshipQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
) {
  queryClient.invalidateQueries({ queryKey: ['friends', userId] })
  queryClient.invalidateQueries({ queryKey: ['friendRequests', userId] })
  queryClient.invalidateQueries({ queryKey: ['sentRequests', userId] })
}

export function useSendFriendRequest(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (targetUserId: string) => {
      const { data: existing } = await supabase
        .from('friendships')
        .select('id, status')
        .or(
          `and(user_id.eq.${userId},friend_id.eq.${targetUserId}),and(user_id.eq.${targetUserId},friend_id.eq.${userId})`,
        )
        .single()

      if (existing) {
        throw new FriendshipExistsError(existing.status)
      }

      const { error } = await supabase.from('friendships').insert({
        user_id: userId!,
        friend_id: targetUserId,
        status: 'pending',
      })

      if (error) throw error
    },
    onSuccess: () => {
      if (userId) invalidateFriendshipQueries(queryClient, userId)
    },
  })
}

export function useAcceptFriendRequest(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (friendshipId: string) => {
      const { error } = await supabase
        .from('friendships')
        .update({ status: 'accepted' })
        .eq('id', friendshipId)

      if (error) throw error
    },
    onSuccess: () => {
      if (userId) invalidateFriendshipQueries(queryClient, userId)
    },
  })
}

export function useDenyFriendRequest(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (friendshipId: string) => {
      const { error } = await supabase.from('friendships').delete().eq('id', friendshipId)
      if (error) throw error
    },
    onSuccess: () => {
      if (userId) invalidateFriendshipQueries(queryClient, userId)
    },
  })
}

export function useCancelSentRequest(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (friendshipId: string) => {
      const { error } = await supabase.from('friendships').delete().eq('id', friendshipId)
      if (error) throw error
    },
    onSuccess: () => {
      if (userId) invalidateFriendshipQueries(queryClient, userId)
    },
  })
}

export function useRemoveFriend(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (friendshipId: string) => {
      const { error } = await supabase.from('friendships').delete().eq('id', friendshipId)
      if (error) throw error
    },
    onSuccess: () => {
      if (userId) invalidateFriendshipQueries(queryClient, userId)
    },
  })
}
