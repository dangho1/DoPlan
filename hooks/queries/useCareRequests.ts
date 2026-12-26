import type { CareDay, CareRequest } from '@/lib/careRequests'
import { supabase } from '@/lib/supabase'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

/** The questions about who can have a child that have been asked in a chat. */
export function useCareRequests(conversationId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['careRequests', conversationId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_care_requests', {
        p_conversation: conversationId!,
      })
      if (error) throw error
      return data as unknown as CareRequest[]
    },
    enabled: !!conversationId && enabled,
  })
}

export function useRequestCare() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      conversationId: string
      childIds: string[]
      childNames: string
      days: CareDay[]
      /** What the chat says to those with an older version. */
      message: string
      note: string
    }) => {
      const { error } = await supabase.rpc('request_care', {
        p_conversation: input.conversationId,
        p_children: input.childIds,
        p_child_names: input.childNames,
        p_days: input.days,
        p_message: input.message,
        p_note: input.note || undefined,
      })
      if (error) throw error
    },
    onSuccess: (_, { conversationId }) =>
      queryClient.invalidateQueries({ queryKey: ['careRequests', conversationId] }),
  })
}

export type CareAnswer = 'yes' | 'no' | 'cancel'
export type CareResult =
  | 'accepted'
  | 'waiting'
  | 'declined'
  | 'cancelled'
  | 'taken'
  | 'already_asked'
  | 'not_allowed'
  | 'not_found'

/** A yes changes who has the child, so the calendar is loaded again too. */
export function useAnswerCareRequest() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, answer }: { id: string; answer: CareAnswer }) => {
      const { data, error } = await supabase.rpc('answer_care_request', {
        p_id: id,
        p_answer: answer,
      })
      if (error) throw error
      return data as CareResult
    },
    onSettled: () =>
      Promise.all(
        ['careRequests', 'familyCalendar', 'custodyOverrideRequests', 'answeredRequests'].map(
          (key) => queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  })
}
