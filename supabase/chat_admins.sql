-- DOP-183: leave a chat without deleting it for everyone, and chat admins.
-- Run after chat_schema.sql, chat_membership.sql, chat_cleanup.sql and
-- chat_block_report.sql. Idempotent.
--
-- * Whoever starts a chat is its admin; an admin can make other members admin
--   (or take it back). Existing chats: the creator, or the first member when
--   the creator has left.
-- * Only admins can delete a chat for everyone or remove someone from it.
-- * Anyone can leave. Leaving a group removes you from it; when the last admin
--   leaves, the next member becomes admin. Leaving a two-person chat hides it
--   from you only: the other person keeps it, and it comes back for you, from
--   that point on, when a new message arrives.
-- * Members, admins and the creator can no longer be rewritten with a plain
--   UPDATE; only the functions below change them.

begin;

alter table public.conversations
  add column if not exists admin_ids uuid[] not null default '{}';

alter table public.conversation_participants
  add column if not exists cleared_at timestamptz;

update public.conversations
   set admin_ids = case
     when created_by = any (participant_ids) then array[created_by]
     else participant_ids[1:1]
   end
 where cardinality(admin_ids) = 0;

-- The creator is admin of a new chat, however it is created.
create or replace function public.set_conversation_admins()
returns trigger language plpgsql set search_path = public, pg_temp
as $$
begin
  if new.admin_ids is null or cardinality(new.admin_ids) = 0 then
    new.admin_ids := array[new.created_by];
  end if;
  return new;
end;
$$;

drop trigger if exists set_conversation_admins on public.conversations;
create trigger set_conversation_admins
  before insert on public.conversations
  for each row execute function public.set_conversation_admins();

-- The app may still rename a chat or change its theme and photo directly, but
-- membership and admin rights only change through the functions below.
create or replace function public.guard_conversation_membership()
returns trigger language plpgsql set search_path = public, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.participant_ids is distinct from old.participant_ids
          or new.admin_ids is distinct from old.admin_ids
          or new.created_by is distinct from old.created_by) then
    raise exception 'Use the chat membership functions to change members or admins';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_conversation_membership on public.conversations;
create trigger guard_conversation_membership
  before update on public.conversations
  for each row execute function public.guard_conversation_membership();

drop policy if exists "Users can delete their conversations" on public.conversations;
drop policy if exists "Admins can delete conversations" on public.conversations;
create policy "Admins can delete conversations"
  on public.conversations
  for delete
  to authenticated
  using (auth.uid() = any (admin_ids));

drop policy if exists "Users can remove participants" on public.conversation_participants;
drop policy if exists "Admins can remove participants" on public.conversation_participants;
create policy "Admins can remove participants"
  on public.conversation_participants
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.conversations c
       where c.id = conversation_participants.conversation_id
         and auth.uid() = any (c.admin_ids)
    )
  );

create or replace function public.leave_conversation(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_participant_ids uuid[];
  v_admin_ids uuid[];
  v_remaining uuid[];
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

  -- Two people: hide the chat for me and keep it for the other person.
  if cardinality(v_participant_ids) <= 2 then
    insert into public.conversation_participants (conversation_id, user_id, cleared_at)
    values (p_conversation_id, auth.uid(), now())
    on conflict (conversation_id, user_id) do update set cleared_at = now();
    return;
  end if;

  v_remaining := array_remove(v_participant_ids, auth.uid());
  v_admin_ids := array_remove(v_admin_ids, auth.uid());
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
         admin_ids = v_admin_ids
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
         admin_ids = array_remove(admin_ids, p_user_id)
   where id = p_conversation_id;

  delete from public.conversation_participants
   where conversation_id = p_conversation_id
     and user_id = p_user_id;
end;
$$;

create or replace function public.set_conversation_admin(
  p_conversation_id uuid,
  p_user_id uuid,
  p_is_admin boolean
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
    raise exception 'Only a chat admin can change admins';
  end if;

  if not p_user_id = any (v_participant_ids) then
    raise exception 'Not a member of this chat';
  end if;

  if p_is_admin then
    if p_user_id = any (v_admin_ids) then return; end if;
    v_admin_ids := array_append(v_admin_ids, p_user_id);
  else
    v_admin_ids := array_remove(v_admin_ids, p_user_id);
    if cardinality(v_admin_ids) = 0 then
      raise exception 'A chat needs at least one admin';
    end if;
  end if;

  update public.conversations set admin_ids = v_admin_ids where id = p_conversation_id;
end;
$$;

revoke all on function public.leave_conversation(uuid) from public;
revoke all on function public.remove_conversation_participant(uuid, uuid) from public;
revoke all on function public.set_conversation_admin(uuid, uuid, boolean) from public;
grant execute on function public.leave_conversation(uuid) to authenticated;
grant execute on function public.remove_conversation_participant(uuid, uuid) to authenticated;
grant execute on function public.set_conversation_admin(uuid, uuid, boolean) to authenticated;

-- A hidden chat only counts and shows what arrived after it was hidden.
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
               and (cp.cleared_at is null or m.created_at > cp.cleared_at)
        ), 0) as unread_count,
        last_msg.id as last_message_id,
        last_msg.content as last_message,
        last_msg.created_at as last_message_time,
        last_msg.sender_id as last_message_sender_id,
        last_msg.read as last_message_read
      from public.conversations c
      left join public.conversation_participants cp
        on cp.conversation_id = c.id and cp.user_id = auth.uid()
      left join lateral (
          select m.id, m.content, m.created_at, m.sender_id, m.read
            from public.messages m
           where m.conversation_id = c.id
             and (cp.cleared_at is null or m.created_at > cp.cleared_at)
           order by m.created_at desc
           limit 1
      ) last_msg on true
     where auth.uid() = any (c.participant_ids);
$$;

commit;

notify pgrst, 'reload schema';
