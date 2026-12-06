-- DOP-144/149: group chat messages (including images) could not be sent.
--
-- The INSERT policy required `receiver_id = ANY(c.participant_ids)`. Group
-- messages set receiver_id to NULL (there is no single recipient), and in
-- Postgres `NULL = ANY(...)` is NULL, so the policy rejected every group
-- message. Allow receiver_id IS NULL for conversations while still requiring
-- the sender to be a participant.
--
-- Idempotent: safe to re-run.

drop policy if exists "Users can insert messages to conversations" on public.messages;

create policy "Users can insert messages to conversations"
on public.messages
for insert
to authenticated
with check (
  auth.uid() = sender_id
  and (
    -- Legacy: direct messages between accepted friends (no conversation row).
    (
      conversation_id is null
      and exists (
        select 1
          from public.friendships
         where status = 'accepted'
           and (
             (user_id = auth.uid() and friend_id = receiver_id)
             or (user_id = receiver_id and friend_id = auth.uid())
           )
      )
    )
    or
    -- Conversations: direct (receiver_id set) or group (receiver_id null).
    (
      conversation_id is not null
      and exists (
        select 1
          from public.conversations c
         where c.id = conversation_id
           and auth.uid() = any (c.participant_ids)
           and (receiver_id is null or receiver_id = any (c.participant_ids))
      )
    )
  )
);

notify pgrst, 'reload schema';
