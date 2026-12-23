import { supabase } from '@/lib/supabase'
import { newPhoneContacts } from '@/lib/contactImport'
import type { Contact, ContactInsert } from '@/lib/types'
import { newId } from '@/lib/outbox'
import { saveOrQueue } from '@/lib/outboxStore'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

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

export function useSaveContact(childId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      contact,
      userId,
      editingId,
    }: {
      contact: Omit<ContactInsert, 'child_id' | 'created_by' | 'id' | 'created_at' | 'updated_at'>
      userId: string
      editingId?: string
    }) => {
      if (editingId) {
        const { error } = await supabase
          .from('contacts')
          .update(contact)
          .eq('id', editingId)

        if (error) throw error
      } else {
        await saveOrQueue(
          userId,
          'contacts',
          [{ ...contact, id: newId(), child_id: childId!, created_by: userId }],
          contact.name,
        )
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts', childId] })
    },
  })
}

export function useDeleteContact(childId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (contactId: string) => {
      const { error } = await supabase.from('contacts').delete().eq('id', contactId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts', childId] })
    },
  })
}

export function useImportContacts(childId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    scope: { id: `import-contacts-${childId}` },
    mutationFn: async ({
      contacts,
      userId,
    }: {
      contacts: Omit<ContactInsert, 'child_id' | 'created_by' | 'id' | 'created_at' | 'updated_at'>[]
      userId: string
    }) => {
      const { data: existing, error: existingError } = await supabase
        .from('contacts')
        .select('name, phone_number, email')
        .eq('child_id', childId!)
      if (existingError) throw existingError

      const rows = newPhoneContacts(contacts, existing ?? []).map((contact) => ({
        ...contact,
        child_id: childId!,
        created_by: userId,
      }))
      if (rows.length === 0) return 0
      const { error } = await supabase.from('contacts').insert(rows)
      if (error) throw error
      return rows.length
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts', childId] })
    },
  })
}
