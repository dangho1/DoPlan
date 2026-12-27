import { withVote, type Poll } from '@/lib/polls'
import { supabase } from '@/lib/supabase'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

const pollsKey = (conversationId: string | undefined) => ['polls', conversationId] as const

/** The polls in a chat, with who voted for what. */
export function usePolls(conversationId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: pollsKey(conversationId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('polls')
        .select('id, created_by, question, options, multiple, closed_at, poll_votes(user_id, choices)')
        .eq('conversation_id', conversationId!)
      if (error) throw error
      return data as Poll[]
    },
    enabled: !!conversationId && enabled,
  })
}

export function useCreatePoll(conversationId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: {
      question: string
      options: string[]
      multiple: boolean
      /** What the chat says to those with an older version. */
      message: string
    }) => {
      const { error } = await supabase.rpc('create_poll', {
        p_conversation: conversationId,
        p_question: input.question,
        p_options: input.options,
        p_multiple: input.multiple,
        p_message: input.message,
      })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: pollsKey(conversationId) }),
  })
}

/** Shown at once, and put back when it could not be saved. */
export function useVote(conversationId: string | undefined, userId: string | undefined) {
  const queryClient = useQueryClient()
  const queryKey = pollsKey(conversationId)

  return useMutation({
    // One at a time, so that the last tap is the one that counts.
    scope: { id: `vote-${conversationId}` },
    mutationFn: async ({ id, choices }: { id: string; choices: number[] }) => {
      const { data, error } = await supabase.rpc('vote_poll', { p_id: id, p_choices: choices })
      if (error) throw error
      return data as 'saved' | 'closed' | 'not_found'
    },
    onMutate: async ({ id, choices }) => {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<Poll[]>(queryKey, (polls) =>
        polls?.map((poll) => (poll.id === id && userId ? withVote(poll, userId, choices) : poll)),
      )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}

export function useClosePoll(conversationId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('close_poll', { p_id: id })
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: pollsKey(conversationId) }),
  })
}
