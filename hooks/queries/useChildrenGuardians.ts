import { supabase } from '@/lib/supabase'
import { useQuery, useQueryClient } from '@tanstack/react-query'

export type ChildGuardian = { id: string; name: string }

/** The guardians of each of these children, by child id. */
export function useChildrenGuardians(childIds: string[]) {
  const ids = [...childIds].sort()
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: ['childrenGuardians', ids],
    enabled: ids.length > 0,
    staleTime: 60 * 1000,
    // The profile page has them all, and is what is saved for offline.
    placeholderData: () => {
      const saved = queryClient
        .getQueriesData<Record<string, { userId: string; name: string | null; isKid?: boolean }[]>>({
          queryKey: ['childGuardians'],
        })
        .map(([, byChild]) => byChild)
        .find((byChild) => byChild && ids.every((id) => byChild[id]?.length))
      return (
        saved &&
        Object.fromEntries(
          ids.map((id) => [
            id,
            saved[id]
              .filter(({ isKid }) => !isKid)
              .map(({ userId, name }) => ({ id: userId, name: name ?? '' })),
          ]),
        )
      )
    },
    queryFn: async (): Promise<Record<string, ChildGuardian[]>> => {
      const { data: links, error } = await supabase
        .from('user_children')
        .select('*')
        .in('child_id', ids)
      if (error) throw error

      const { data: profiles, error: profilesError } = await supabase
        .from('user_profiles')
        .select('user_id, email, display_name, first_name, last_name')
        .in('user_id', Array.from(new Set((links ?? []).map((link) => link.user_id))))
      if (profilesError) throw profilesError

      const names = new Map(
        (profiles ?? []).map((profile) => [
          profile.user_id,
          profile.display_name ||
            [profile.first_name, profile.last_name].filter(Boolean).join(' ') ||
            profile.email ||
            '',
        ]),
      )
      return Object.fromEntries(
        ids.map((id) => [
          id,
          (links ?? [])
            // A child with an account is never the one to look after another.
            .filter((link) => link.child_id === id && link.role !== 'child')
            .map((link) => ({ id: link.user_id, name: names.get(link.user_id) ?? '' })),
        ]),
      )
    },
  })
}
