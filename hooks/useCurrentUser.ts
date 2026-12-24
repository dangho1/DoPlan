import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

export function useCurrentUser() {
  return useQuery({
    queryKey: ['auth', 'currentUser'],
    queryFn: async () => {
      const { data: { user }, error } = await supabase.auth.getUser()
      if (error) throw error
      return user
    },
    // Known on the phone too, so this must not wait for internet.
    networkMode: 'always',
    staleTime: 5 * 60 * 1000,
  })
}
