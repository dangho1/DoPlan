-- Leaving a chat is final, and the others can see it.
-- Run after chat_admins.sql and chat_block_report.sql, and run it again after
-- re-running either of them or chat_membership.sql. Idempotent.
--
-- * Leaving a two-person chat used to hide it only until the other person wrote
--   again. Now it works like a group: whoever leaves is taken out of the chat,
--   gets nothing more from it and it never comes back for them. The last one
--   to leave takes the chat with them.
-- * `conversations.departures` keeps who left or was removed, and when, so the
--   chat can say so: [{ user_id, name, at, kind: 'left' | 'removed' }].
-- * Someone who left cannot be put back into the same chat. A new chat is
--   needed, and that still requires being friends and not blocked.
-- * Nobody can write in a chat where they are the only one left.
--
-- Chats left before this file was run (`cleared_at`) are not changed.

begin;

alter table public.conversations
  add column if not exists departures jsonb not null default '[]'::jsonb;

-- One person may be left in a chat, with its history.
alter table public.conversations
  drop constraint if exists at_least_two_participants;
alter table public.conversations
  drop constraint if exists at_least_one_participant;
alter table public.conversations
  add constraint at_least_one_participant check (cardinality(participant_ids) >= 1);

-- A new chat has no history of people leaving, whatever the client sends.
create or replace function public.set_conversation_admins()
returns trigger language plpgsql set search_path = public, pg_temp
as $$
begin
  if new.admin_ids is null or cardinality(new.admin_ids) = 0 then
    new.admin_ids := array[new.created_by];
  end if;
  new.departures := '[]'::jsonb;
  return new;
end;
$$;

create or replace function public.guard_conversation_membership()
returns trigger language plpgsql set search_path = public, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.participant_ids is distinct from old.participant_ids
          or new.admin_ids is distinct from old.admin_ids
          or new.created_by is distinct from old.created_by
          or new.departures is distinct from old.departures) then
    raise exception 'Use the chat membership functions to change members or admins';
  end if;
  return new;
end;
$$;

-- Internal: one line for `departures`. The name is kept because the profile may
-- no longer be readable for the others once the person has left.
create or replace function public.conversation_departure(p_user_id uuid, p_kind text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'user_id', p_user_id,
    'name', (select nullif(trim(p.display_name), '')
               from public.user_profiles p
              where p.user_id = p_user_id),
    'at', now(),
    'kind', p_kind
  );
$$;

revoke all on function public.conversation_departure(uuid, text) from public, anon, authenticated;

create or replace function public.leave_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin_ids uuid[];
  v_remaining uuid[];
begin
  select array_remove(participant_ids, auth.uid()), array_remove(admin_ids, auth.uid())
    into v_remaining, v_admin_ids
    from public.conversations
   where id = p_conversation_id
     and auth.uid() = any (participant_ids)
   for update;

  if not found then
    raise exception 'Conversation not found or access denied';
  end if;

  -- Nobody is left to read it.
  if cardinality(v_remaining) = 0 then
    delete from public.conversations where id = p_conversation_id;
    return;
  end if;

  if cardinality(v_admin_ids) = 0 then
    select array[cp.user_id]
      into v_admin_ids
      from public.conversation_participants cp
     where cp.conversation_id = p_conversation_id
       and cp.user_id = any (v_remaining)
     order by cp.joined_at nulls last, cp.id
     limit 1;
    v_admin_ids := coalesce(v_admin_ids, v_remaining[1:1]);
  end if;

  update public.conversations
     set participant_ids = v_remaining,
         admin_ids = v_admin_ids,
         departures = departures || public.conversation_departure(auth.uid(), 'left')
   where id = p_conversation_id;

  delete from public.conversation_participants
   where conversation_id = p_conversation_id
     and user_id = auth.uid();
end;
$$;

create or replace function public.remove_conversation_participant(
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
  v_admin_ids uuid[];
begin
  select participant_ids, admin_ids
    into v_participant_ids, v_admin_ids
    from public.conversations
   where id = p_conversation_id
     and auth.uid() = any (participant_ids)
   for update;

  if not found then
    raise exception 'Conversation not found or access denied';
  end if;

  if not auth.uid() = any (v_admin_ids) then
    raise exception 'Only a chat admin can remove members';
  end if;

  if cardinality(v_participant_ids) <= 2 then
    raise exception 'A two-person chat has nobody to remove';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Use leave_conversation to remove yourself';
  end if;

  if not p_user_id = any (v_participant_ids) then
    return;
  end if;

  update public.conversations
     set participant_ids = array_remove(participant_ids, p_user_id),
         admin_ids = array_remove(admin_ids, p_user_id),
         departures = departures || public.conversation_departure(p_user_id, 'removed')
   where id = p_conversation_id;

  delete from public.conversation_participants
   where conversation_id = p_conversation_id
     and user_id = p_user_id;
end;
$$;

-- As in chat_membership.sql, but someone who chose to leave stays out.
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

  if not exists (
    select 1
      from public.friendships
     where status = 'accepted'
       and (
         (user_id = auth.uid() and friend_id = p_user_id)
         or (user_id = p_user_id and friend_id = auth.uid())
       )
  ) then
    raise exception 'Only accepted friends can be added to a conversation';
  end if;

  update public.conversations
     set participant_ids = array_append(participant_ids, p_user_id)
   where id = p_conversation_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (p_conversation_id, p_user_id)
  on conflict (conversation_id, user_id) do nothing;
end;
$$;

revoke all on function public.leave_conversation(uuid) from public, anon;
revoke all on function public.remove_conversation_participant(uuid, uuid) from public, anon;
revoke all on function public.add_conversation_participant(uuid, uuid) from public, anon;
grant execute on function public.leave_conversation(uuid) to authenticated;
grant execute on function public.remove_conversation_participant(uuid, uuid) to authenticated;
grant execute on function public.add_conversation_participant(uuid, uuid) to authenticated;

-- Restrictive, on top of the existing policies: nobody writes to an empty chat.
drop policy if exists "Nobody writes in an empty chat" on public.messages;
create policy "Nobody writes in an empty chat"
on public.messages
as restrictive
for insert
to authenticated
with check (
  conversation_id is null
  or exists (
    select 1
      from public.conversations c
     where c.id = messages.conversation_id
       and cardinality(c.participant_ids) >= 2
  )
);

-- Pushes go to `conversation_participants`. A row there can only belong to
-- someone who is in the chat, so nobody who left can be signed up for them.
drop policy if exists "Only members are chat participants" on public.conversation_participants;
create policy "Only members are chat participants"
on public.conversation_participants
as restrictive
for insert
to authenticated
with check (
  exists (
    select 1
      from public.conversations c
     where c.id = conversation_participants.conversation_id
       and conversation_participants.user_id = any (c.participant_ids)
  )
);

commit;

notify pgrst, 'reload schema';
