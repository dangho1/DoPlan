-- DOP-106: mark every unread conversation message as read in one call.
--
-- The chat screen already marks a conversation read when opened. This adds the
-- "mark all read" action for the messages list.
--
-- Run after supabase/chat_cleanup.sql. Idempotent.

create or replace function public.mark_all_messages_read()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    updated integer;
begin
    if auth.uid() is null then
        return 0;
    end if;

    update public.messages message
       set read = true
     where message.read = false
       and message.sender_id <> auth.uid()
       and (
           message.receiver_id = auth.uid()
           or (
               message.conversation_id is not null
               and exists (
                   select 1 from public.conversations conversation
                    where conversation.id = message.conversation_id
                      and auth.uid() = any (conversation.participant_ids)
               )
           )
       );

    get diagnostics updated = row_count;
    return updated;
end;
$$;

revoke all on function public.mark_all_messages_read() from public;
revoke all on function public.mark_all_messages_read() from anon;
grant execute on function public.mark_all_messages_read() to authenticated;

notify pgrst, 'reload schema';
