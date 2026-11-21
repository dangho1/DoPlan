-- DOP-105: remove the chat N+1 and let group messages stand on their own.
--
-- `useConversations` used to run three queries per conversation (profile,
-- unread count, last message). `conversation_overview()` returns the unread
-- count and the last message for every conversation the caller belongs to in a
-- single query; profiles are then fetched in one `.in()`.
--
-- `messages.receiver_id` is now nullable: it only exists for legacy direct
-- messages. Conversation messages are addressed by `conversation_id` and the
-- participant list, which is what group chats actually mean.
--
-- Run after supabase/chat_schema.sql. Idempotent.

alter table public.messages
    alter column receiver_id drop not null;

drop policy if exists "Users can insert messages to conversations" on public.messages;
create policy "Users can insert messages to conversations"
on public.messages for insert
to authenticated
with check (
    auth.uid() = sender_id
    and (
        -- Legacy: direct message between friends, no conversation row.
        (
            conversation_id is null
            and exists (
                select 1 from public.friendships
                 where status = 'accepted'
                   and (
                       (user_id = auth.uid() and friend_id = receiver_id)
                       or (user_id = receiver_id and friend_id = auth.uid())
                   )
            )
        )
        -- Conversation message: the sender is a participant and the stored
        -- receiver (if any) is also a participant of the same conversation.
        or (
            conversation_id is not null
            and exists (
                select 1 from public.conversations c
                 where c.id = messages.conversation_id
                   and auth.uid() = any (c.participant_ids)
                   and (
                       receiver_id is null
                       or receiver_id = any (c.participant_ids)
                   )
            )
        )
    )
);

create or replace function public.conversation_overview()
returns table (
    conversation_id uuid,
    unread_count bigint,
    last_message_id uuid,
    last_message text,
    last_message_time timestamptz,
    last_message_sender_id uuid,
    last_message_read boolean
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
    select
        c.id as conversation_id,
        coalesce((
            select count(*)
              from public.messages m
             where m.conversation_id = c.id
               and m.sender_id <> auth.uid()
               and m.read = false
        ), 0) as unread_count,
        last_msg.id as last_message_id,
        last_msg.content as last_message,
        last_msg.created_at as last_message_time,
        last_msg.sender_id as last_message_sender_id,
        last_msg.read as last_message_read
      from public.conversations c
      left join lateral (
          select m.id, m.content, m.created_at, m.sender_id, m.read
            from public.messages m
           where m.conversation_id = c.id
           order by m.created_at desc
           limit 1
      ) last_msg on true
     where auth.uid() = any (c.participant_ids);
$$;

revoke all on function public.conversation_overview() from public;
revoke all on function public.conversation_overview() from anon;
grant execute on function public.conversation_overview() to authenticated;

notify pgrst, 'reload schema';

-- Verification: this must be one query, not three per chat.
--   select * from public.conversation_overview();
