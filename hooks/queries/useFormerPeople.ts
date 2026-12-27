import { useCurrentUser } from '@/hooks/useCurrentUser'
import { translate } from '@/lib/i18n'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

/**
 * What to call those in the history of the family who may not be a guardian any
 * more, by id: their name, or that the account is deleted.
 */
export async function fetchFormerPeople(): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc('former_people')
  // PGRST202: family_safety.sql has not been run yet.
  if (error?.code === 'PGRST202') return {}
  if (error) throw error
  return Object.fromEntries(
    data.flatMap(({ user_id, name, deleted }) => {
      const shown = deleted ? translate('chat.deletedAccount') : name
      return shown ? [[user_id, shown]] : []
    }),
  )
}

const NOBODY: Record<string, string> = {}

export function useFormerPeople(): Record<string, string> {
  const { data: user } = useCurrentUser()
  const { data = NOBODY } = useQuery({
    queryKey: ['formerPeople', user?.id],
    queryFn: fetchFormerPeople,
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
  })
  return data
}
