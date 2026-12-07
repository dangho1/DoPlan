-- DOP-152: message reactions and quoted replies in chat.
--
-- `reactions` is a per-message map of `{ user_id: emoji }`. Storing one emoji
-- per user lets the chat group them into iMessage-style chips while keeping the
-- write atomic through `set_message_reaction`.
--
-- `reply_to_id` points at the quoted message. The row is nullable and cleared
-- when the original is deleted so a reply never blocks a cleanup.
--
-- Run after supabase/chat_attachments.sql. Idempotent.

alter table public.messages
    add column if not exists reactions jsonb not null default '{}'::jsonb;

alter table public.messages
    add column if not exists reply_to_id uuid
    references public.messages(id) on delete set null;

create index if not exists messages_reply_to_id_idx
    on public.messages(reply_to_id);

-- Toggle the caller's reaction on one message. Passing null removes it.
-- Security definer because the message UPDATE policy only allows receivers and
-- conversation participants, and the function performs the membership check
-- itself before writing.
create or replace function public.set_message_reaction(
    p_message_id uuid,
    p_emoji text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_conversation_id uuid;
    v_sender uuid;
    v_receiver uuid;
    v_reactions jsonb;
begin
    select conversation_id, sender_id, receiver_id, coalesce(reactions, '{}'::jsonb)
      into v_conversation_id, v_sender, v_receiver, v_reactions
      from public.messages
     where id = p_message_id;

    if not found then
        raise exception 'Message not found';
    end if;

    if not (
        auth.uid() = v_sender
        or auth.uid() = v_receiver
        or (
            v_conversation_id is not null
            and exists (
                select 1
                  from public.conversations conversation
                 where conversation.id = v_conversation_id
                   and auth.uid() = any (conversation.participant_ids)
            )
        )
    ) then
        raise exception 'Not allowed to react to this message';
    end if;

    -- Keep the column small and predictable: only the reactions the UI offers.
    if p_emoji is not null and p_emoji not in (
        '❤️', '😂', '😮', '😢', '😡', '👍',
        '👎', '🎉', '🙏', '😍', '🔥', '✅'
    ) then
        raise exception 'Unsupported reaction';
    end if;

    if p_emoji is null then
        v_reactions := v_reactions - auth.uid()::text;
    else
        v_reactions := jsonb_set(
            v_reactions,
            array[auth.uid()::text],
            to_jsonb(p_emoji),
            true
        );
    end if;

    update public.messages
       set reactions = v_reactions
     where id = p_message_id;
end;
$$;

revoke all on function public.set_message_reaction(uuid, text) from public;
grant execute on function public.set_message_reaction(uuid, text) to authenticated;

notify pgrst, 'reload schema';
