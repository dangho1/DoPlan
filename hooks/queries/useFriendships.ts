import { fetchBlockedUsers } from '@/hooks/queries/useModeration'
import { translate } from '@/lib/i18n'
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

async function fetchProfiles(userIds: string[]) {
  if (userIds.length === 0) return new Map<string, never>()
  const { data, error } = await supabase
    .from('user_profiles')
    .select('user_id, first_name, display_name, username, avatar_url')
    .in('user_id', userIds)
  if (error) throw error
  return new Map(data.map((profile) => [profile.user_id, profile]))
}

/** When something was last written to or by each person, going by the latest messages. */
async function fetchLastWrote(userId: string) {
  const { data, error } = await supabase
    .from('messages')
    .select('sender_id, receiver_id, created_at')
    .not('receiver_id', 'is', null)
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(300)
  // It only decides the order: the people are there without it.
  if (error) return new Map<string, string>()
  const latest = new Map<string, string>()
  for (const { sender_id, receiver_id, created_at } of data) {
    const other = sender_id === userId ? receiver_id : sender_id
    if (other && created_at && !latest.has(other)) latest.set(other, created_at)
  }
  return latest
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

      // Asked once for everybody, however many they are.
      const [profiles, lastWrote] = await Promise.all([
        fetchProfiles(people.map(({ person }) => person)),
        fetchLastWrote(userId!),
      ])
      const friendsData: FriendWithMessages[] = people.flatMap(({ id, person, status, created_at }) => {
        const profile = profiles.get(person)
        if (!profile) return []
        return {
          ...profile,
          friendship_id: id,
          is_family: familyIds.includes(person),
          status,
          created_at,
          last_message_time: lastWrote.get(person) ?? null,
        }
      })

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

      const profiles = await fetchProfiles(data.map((request) => request.user_id))
      return data.flatMap((request): FriendRequest[] => {
        const profile = profiles.get(request.user_id)
        if (!profile) return []
        const { user_id, display_name, username, avatar_url } = profile
        return [
          {
            friendship_id: request.id,
            user_id,
            display_name,
            username,
            avatar_url,
            created_at: request.created_at,
          },
        ]
      })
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

      if (data.length === 0) return []

      // Whoever is asked keeps their profile to themselves until they say yes.
      const { data: found } = await supabase
        .from('profile_directory')
        .select('user_id, display_name, username, avatar_url')
        .in('user_id', data.map((request) => request.friend_id))
      return data.map((request): FriendRequest => {
        const person = found?.find(({ user_id }) => user_id === request.friend_id)
        // Without a name it is still there, so that it can be taken back.
        return {
          friendship_id: request.id,
          user_id: request.friend_id,
          display_name: person?.display_name || translate('messages.member'),
          username: person?.username ?? null,
          avatar_url: person?.avatar_url ?? null,
          created_at: request.created_at,
        }
      })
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
