import { supabase } from '@/lib/supabase'
import { planContactSave, type ContactGroup } from '@/lib/contactGroups'
import { newPhoneContacts } from '@/lib/contactImport'
import type { Contact, ContactInsert } from '@/lib/types'
import { newId } from '@/lib/outbox'
import { saveOrQueue } from '@/lib/outboxStore'
import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query'

export const contactsQuery = (childId: string | undefined) =>
  queryOptions({
    queryKey: ['contacts', childId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contacts')
        .select('*')
        .eq('child_id', childId!)
        .order('name', { ascending: true })

      if (error) throw error
      return (data ?? []) as Contact[]
    },
    enabled: !!childId,
    staleTime: 2 * 60 * 1000,
  })

export function useContacts(childId: string | undefined) {
  return useQuery(contactsQuery(childId))
}

const combineContacts = (results: UseQueryResult<Contact[]>[]) => ({
  rows: results.flatMap((result) => result.data ?? []),
  isLoading: results.some((result) => result.isLoading),
})

/** The contacts of several children, from the same cache as each child's own. */
export function useContactsOf(childIds: string[]) {
  return useQueries({ queries: childIds.map((id) => contactsQuery(id)), combine: combineContacts })
}

type ContactFields = Omit<
  ContactInsert,
  'child_id' | 'created_by' | 'id' | 'created_at' | 'updated_at'
>

/** Saves one person for exactly the chosen children. */
export function useSaveContact() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      contact,
      userId,
      rows,
      childIds,
    }: {
      contact: ContactFields
      userId: string
      /** Where the contact is saved already; empty for a new one. */
      rows: ContactGroup['rows']
      childIds: string[]
    }) => {
      const { update, add, remove } = planContactSave(rows, childIds)

      if (update.length > 0) {
        const { error } = await supabase.from('contacts').update(contact).in('id', update)
        if (error) throw error
      }
      // Before removing, so that a failure never leaves the person nowhere.
      if (add.length > 0) {
        await saveOrQueue(
          userId,
          'contacts',
          add.map((childId) => ({
            ...contact,
            id: newId(),
            child_id: childId,
            created_by: userId,
          })),
          contact.name,
        )
      }
      if (remove.length > 0) {
        const { error } = await supabase.from('contacts').delete().in('id', remove)
        if (error) throw error
      }
    },
    // Also after a failure: some of the children may have been saved.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['contacts'] }),
  })
}

export function useDeleteContacts() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (contactIds: string[]) => {
      const { error } = await supabase.from('contacts').delete().in('id', contactIds)
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['contacts'] }),
  })
}

/** Adds people from the phone to the chosen children, skipping saved ones. */
export function useImportContacts() {
  const queryClient = useQueryClient()

  return useMutation({
    scope: { id: 'import-contacts' },
    mutationFn: async ({
      contacts,
      userId,
      childIds,
    }: {
      contacts: ContactFields[]
      userId: string
      childIds: string[]
    }) => {
      const { data: existing, error: existingError } = await supabase
        .from('contacts')
        .select('child_id, name, phone_number, email')
        .in('child_id', childIds)
      if (existingError) throw existingError

      const rows = childIds.flatMap((childId) =>
        newPhoneContacts(
          contacts,
          (existing ?? []).filter((contact) => contact.child_id === childId),
        ).map((contact) => ({ ...contact, child_id: childId, created_by: userId })),
      )
      if (rows.length === 0) return 0
      const { error } = await supabase.from('contacts').insert(rows)
      if (error) throw error
      return rows.length
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['contacts'] }),
  })
}
