import { useCurrentUser } from '@/hooks/useCurrentUser'
import { translate } from '@/lib/i18n'
import { supabase } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'

type FormerPeople = {
  /** What to call them, by id: their name, or that the account is deleted. */
  names: Record<string, string>
  /** Those whose account is deleted. */
  deleted: string[]
}

export const formerPeopleKey = (userId: string | undefined) => ['peopleInHistory', userId]

/** Those in the history of the family, who may not be a guardian any more. */
export async function fetchFormerPeople(): Promise<FormerPeople> {
  const { data, error } = await supabase.rpc('former_people')
  // PGRST202: family_safety.sql has not been run yet.
  if (error?.code === 'PGRST202') return NOBODY
  if (error) throw error
  return {
    names: Object.fromEntries(
      data.flatMap(({ user_id, name, deleted }) => {
        const shown = deleted ? translate('chat.deletedAccount') : name
        return shown ? [[user_id, shown]] : []
      }),
    ),
    deleted: data.flatMap(({ user_id, deleted }) => (deleted ? [user_id] : [])),
  }
}

const NOBODY: FormerPeople = { names: {}, deleted: [] }

function usePeopleInHistory() {
  const { data: user } = useCurrentUser()
  const { data = NOBODY } = useQuery({
    queryKey: formerPeopleKey(user?.id),
    queryFn: fetchFormerPeople,
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
  })
  return data
}

export const useFormerPeople = () => usePeopleInHistory().names

/** Whoever deleted their account cannot be answered. */
export const useDeletedAccounts = () => usePeopleInHistory().deleted
