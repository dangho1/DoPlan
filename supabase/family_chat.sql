-- Those who share a child can write to each other at once
-- =======================================================
-- Until now only two people where one had said yes to a request from the other
-- could start a chat. Parents who share a child have already said yes to each
-- other when the child was shared, so they are not asked again.
--
-- Blocking works as before: nobody starts a chat across a block.
--
-- Replaces `create_conversation()` and `add_conversation_participant()`. Run
-- it after `chat_block_report.sql`, `chat_leave.sql` and `child_accounts.sql`,
-- and again after re-running either of the first two. Safe to run again.

begin;

-- Whether the caller may start a chat with somebody, or add them to one.
create or replace function public.can_start_chat_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
            select 1
              from public.friendships f
             where f.status = 'accepted'
               and ((f.user_id = auth.uid() and f.friend_id = p_user_id)
                    or (f.user_id = p_user_id and f.friend_id = auth.uid()))
        )
        or exists (
            select 1
              from public.user_children mine
              join public.user_children theirs on theirs.child_id = mine.child_id
             where mine.user_id = auth.uid() and theirs.user_id = p_user_id
        );
$$;

create or replace function public.create_conversation(
    p_created_by uuid,
    p_participant_ids uuid[],
    p_title text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_ids uuid[];
    v_conversation_id uuid;
begin
    if auth.uid() is null or p_created_by is distinct from auth.uid() then
        raise exception 'Not allowed';
    end if;

    select array_agg(distinct x)
      into v_ids
      from unnest(p_participant_ids) as x;

    if v_ids is null or not (auth.uid() = any (v_ids)) then
        raise exception 'Creator must be in participant list';
    end if;

    if cardinality(v_ids) < 2 then
        raise exception 'A conversation needs at least two people';
    end if;

    if exists (
        select 1
          from unnest(v_ids) as p(id)
         where p.id <> auth.uid()
           and not public.can_start_chat_with(p.id)
    ) then
        raise exception 'You can only start chats with people you know';
    end if;

    if public.has_block_with_any(v_ids) then
        raise exception 'You can only start chats with people you know';
    end if;

    insert into public.conversations (created_by, participant_ids, title)
    values (auth.uid(), v_ids, p_title)
    returning id into v_conversation_id;

    insert into public.conversation_participants (conversation_id, user_id)
    select v_conversation_id, unnest(v_ids);

    return v_conversation_id;
end;
$$;

-- As in chat_leave.sql, but whoever shares a child with you can be added too.
create or replace function public.add_conversation_participant(
  p_conversation_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_participant_ids uuid[];
  v_departures jsonb;
begin
  select participant_ids, departures
    into v_participant_ids, v_departures
    from public.conversations
   where id = p_conversation_id
     and auth.uid() = any (participant_ids)
   for update;

  if not found then
    raise exception 'Conversation not found or access denied';
  end if;

  if p_user_id = any (v_participant_ids) then
    return;
  end if;

  if v_departures @> jsonb_build_array(
       jsonb_build_object('user_id', p_user_id, 'kind', 'left')
     ) then
    raise exception 'This person has left the conversation';
  end if;

  if not public.can_start_chat_with(p_user_id) then
    raise exception 'Only people you know can be added to a conversation';
  end if;

  if public.has_block_with_any(array[p_user_id]) then
    raise exception 'Only people you know can be added to a conversation';
  end if;

  update public.conversations
     set participant_ids = array_append(participant_ids, p_user_id)
   where id = p_conversation_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (p_conversation_id, p_user_id)
  on conflict (conversation_id, user_id) do nothing;
end;
$$;

revoke all on function public.can_start_chat_with(uuid) from public, anon;
revoke all on function public.create_conversation(uuid, uuid[], text) from public, anon;
revoke all on function public.add_conversation_participant(uuid, uuid) from public, anon;
grant execute on function public.can_start_chat_with(uuid) to authenticated;
grant execute on function public.create_conversation(uuid, uuid[], text) to authenticated;
grant execute on function public.add_conversation_participant(uuid, uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
