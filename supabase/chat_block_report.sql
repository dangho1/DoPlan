-- Block and report in chat (App Store guideline 1.2: user-generated content).
--
-- * `user_blocks`      who has blocked whom. Only the blocker can read a row.
-- * `block_user()`     records the block, ends the friendship and deletes the
--                      two-person chat. In group chats the blocker simply stops
--                      seeing the blocked person's messages.
-- * `content_reports`  reports from users. Nobody can read it from the app; it
--                      is reviewed in the Supabase dashboard (service role).
-- * `submit_report()`  files a report about a message or a person, keeping a
--                      snapshot of the text so the evidence survives deletion.
--
-- The block rules are RESTRICTIVE policies layered on top of the existing
-- permissive ones, so none of the earlier message policies have to be rewritten
-- (production carries several overlapping copies of them).
--
-- Run after chat_cleanup.sql, chat_attachments.sql and push_notifications.sql.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------------------

create table if not exists public.user_blocks (
    blocker_id uuid not null references auth.users(id) on delete cascade,
    blocked_id uuid not null references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (blocker_id, blocked_id),
    constraint no_self_block check (blocker_id <> blocked_id)
);

create index if not exists user_blocks_blocked_id_idx
    on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;

revoke all on public.user_blocks from anon;
revoke insert, update on public.user_blocks from authenticated;

-- A user sees only the blocks they made; nobody can see who blocked them.
drop policy if exists "Users read their own blocks" on public.user_blocks;
create policy "Users read their own blocks"
on public.user_blocks for select
to authenticated
using (blocker_id = auth.uid());

-- Unblocking is a plain delete. Blocking goes through block_user() below.
drop policy if exists "Users remove their own blocks" on public.user_blocks;
create policy "Users remove their own blocks"
on public.user_blocks for delete
to authenticated
using (blocker_id = auth.uid());

-- True when the caller has a block with any of the given users, in either
-- direction. SECURITY DEFINER because the caller cannot read blocks that
-- others made against them, and the policies below need to enforce those.
create or replace function public.has_block_with_any(p_user_ids uuid[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
          from public.user_blocks b
         where (b.blocker_id = auth.uid() and b.blocked_id = any (p_user_ids))
            or (b.blocked_id = auth.uid() and b.blocker_id = any (p_user_ids))
    );
$$;

-- True when a new message would go to someone the sender has a block with.
-- Only two-person chats are checked: in a group the blocker just does not see
-- the blocked person's messages, and everyone else keeps talking.
create or replace function public.message_blocked(
    p_conversation_id uuid,
    p_receiver_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select case
        when p_conversation_id is null then
            p_receiver_id is not null
            and public.has_block_with_any(array[p_receiver_id])
        else coalesce((
            select public.has_block_with_any(c.participant_ids)
              from public.conversations c
             where c.id = p_conversation_id
               and cardinality(c.participant_ids) = 2
        ), false)
    end;
$$;

revoke all on function public.has_block_with_any(uuid[]) from public, anon;
revoke all on function public.message_blocked(uuid, uuid) from public, anon;
grant execute on function public.has_block_with_any(uuid[]) to authenticated;
grant execute on function public.message_blocked(uuid, uuid) to authenticated;

-- Blocked people can no longer send messages to the blocker (or receive them).
drop policy if exists "Blocked users cannot message" on public.messages;
create policy "Blocked users cannot message"
on public.messages
as restrictive
for insert
to authenticated
with check (not public.message_blocked(conversation_id, receiver_id));

-- The blocker no longer sees the blocked person's messages: not in group
-- chats, not in search, not in unread counts, not over Realtime.
drop policy if exists "Hide messages from blocked users" on public.messages;
create policy "Hide messages from blocked users"
on public.messages
as restrictive
for select
to authenticated
using (
    not exists (
        select 1
          from public.user_blocks b
         where b.blocker_id = auth.uid()
           and b.blocked_id = messages.sender_id
    )
);

-- A blocked person cannot send a friend request, and a blocker cannot
-- re-add them without unblocking first.
drop policy if exists "No friend requests across a block" on public.friendships;
create policy "No friend requests across a block"
on public.friendships
as restrictive
for insert
to authenticated
with check (not public.has_block_with_any(array[user_id, friend_id]));

-- Nobody can open a new conversation with someone they have a block with.
drop policy if exists "No conversations across a block" on public.conversations;
create policy "No conversations across a block"
on public.conversations
as restrictive
for insert
to authenticated
with check (not public.has_block_with_any(participant_ids));

-- create_conversation() is SECURITY DEFINER, so it skips the policy above and
-- used to trust the creator id it was given and to skip the friendship check
-- ("can add friendship check later"). Any signed-in user who knew someone's id
-- could therefore open a chat with them. Now: the creator is the caller, every
-- other participant is an accepted friend, and nobody is blocked.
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
           and not exists (
               select 1
                 from public.friendships f
                where f.status = 'accepted'
                  and (
                      (f.user_id = auth.uid() and f.friend_id = p.id)
                      or (f.user_id = p.id and f.friend_id = auth.uid())
                  )
           )
    ) then
        raise exception 'You can only start chats with your friends';
    end if;

    if public.has_block_with_any(v_ids) then
        raise exception 'You can only start chats with your friends';
    end if;

    insert into public.conversations (created_by, participant_ids, title)
    values (auth.uid(), v_ids, p_title)
    returning id into v_conversation_id;

    insert into public.conversation_participants (conversation_id, user_id)
    select v_conversation_id, unnest(v_ids);

    return v_conversation_id;
end;
$$;

-- Block someone: ends the friendship, deletes the two-person chat (its
-- messages go with it) and hides them from now on.
create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if auth.uid() is null then
        raise exception 'Not signed in';
    end if;
    if p_user_id is null or p_user_id = auth.uid() then
        raise exception 'You cannot block yourself';
    end if;

    insert into public.user_blocks (blocker_id, blocked_id)
    values (auth.uid(), p_user_id)
    on conflict do nothing;

    delete from public.friendships
     where (user_id = auth.uid() and friend_id = p_user_id)
        or (user_id = p_user_id and friend_id = auth.uid());

    delete from public.conversations
     where cardinality(participant_ids) = 2
       and participant_ids @> array[auth.uid(), p_user_id];
end;
$$;

-- The blocker's own list. The blocked person's profile is no longer readable
-- once the friendship is gone, so the name comes through this function.
create or replace function public.list_blocked_users()
returns table (
    user_id uuid,
    display_name text,
    username text,
    avatar_url text,
    blocked_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select b.blocked_id,
           coalesce(nullif(p.display_name, ''), 'DoPlan member'),
           p.username,
           p.avatar_url,
           b.created_at
      from public.user_blocks b
      left join public.user_profiles p on p.user_id = b.blocked_id
     where b.blocker_id = auth.uid()
     order by b.created_at desc;
$$;

revoke all on function public.create_conversation(uuid, uuid[], text) from public, anon;
revoke all on function public.block_user(uuid) from public, anon;
revoke all on function public.list_blocked_users() from public, anon;
grant execute on function public.create_conversation(uuid, uuid[], text) to authenticated;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.list_blocked_users() to authenticated;

-- Do not push a notification to someone who blocked the sender (group chats).
create or replace function public.notify_on_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    sender_name text;
begin
    if new.conversation_id is not null then
        select array_agg(cp.user_id)
          into recipients
          from public.conversation_participants cp
         where cp.conversation_id = new.conversation_id
           and cp.user_id <> new.sender_id;
    end if;

    if recipients is null and new.receiver_id <> new.sender_id then
        recipients := array[new.receiver_id];
    end if;

    select array_agg(r)
      into recipients
      from unnest(recipients) as r
     where not exists (
         select 1
           from public.user_blocks b
          where b.blocker_id = r
            and b.blocked_id = new.sender_id
     );

    if recipients is null then
        return new;
    end if;

    select coalesce(nullif(display_name, ''), 'Someone')
      into sender_name
      from public.user_profiles
     where user_id = new.sender_id;

    perform public.send_push_to_users(
        recipients,
        coalesce(sender_name, 'New message'),
        left(coalesce(new.content, 'New message'), 140),
        jsonb_build_object(
            'target', 'chat',
            'conversationId', new.conversation_id
        )
    );

    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------

create table if not exists public.content_reports (
    id uuid primary key default gen_random_uuid(),
    reporter_id uuid references auth.users(id) on delete set null,
    reported_user_id uuid references auth.users(id) on delete set null,
    reported_user_name text,
    message_id uuid,
    conversation_id uuid,
    reason text not null
        check (reason in ('spam', 'harassment', 'inappropriate', 'threat', 'other')),
    details text check (details is null or char_length(details) <= 1000),
    -- What the message said when it was reported, so deleting it afterwards
    -- does not erase the evidence.
    message_content text,
    attachment_url text,
    attachment_type text,
    message_sent_at timestamptz,
    status text not null default 'open'
        check (status in ('open', 'reviewing', 'actioned', 'dismissed')),
    created_at timestamptz not null default now(),
    reviewed_at timestamptz
);

create unique index if not exists content_reports_one_per_message_idx
    on public.content_reports (reporter_id, message_id)
    where message_id is not null;

create index if not exists content_reports_open_idx
    on public.content_reports (created_at)
    where status = 'open';

-- No policies on purpose: the app can neither read nor write this table. Only
-- submit_report() inserts, and moderators read it with the service role.
alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;

create or replace function public.submit_report(
    p_message_id uuid,
    p_user_id uuid,
    p_reason text,
    p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_msg public.messages%rowtype;
    v_target uuid := p_user_id;
    v_conversation uuid;
    v_name text;
    v_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Not signed in';
    end if;

    if p_reason is null
       or p_reason not in ('spam', 'harassment', 'inappropriate', 'threat', 'other') then
        raise exception 'Unknown reason';
    end if;

    -- Keep a determined reporter from flooding the queue.
    if (select count(*)
          from public.content_reports
         where reporter_id = auth.uid()
           and created_at > now() - interval '1 day') >= 20 then
        raise exception 'Too many reports today';
    end if;

    if p_message_id is not null then
        select * into v_msg from public.messages where id = p_message_id;

        if not found then
            raise exception 'Message not found';
        end if;

        if v_msg.sender_id = auth.uid() then
            raise exception 'You cannot report your own message';
        end if;

        -- The reporter must be able to see the message: a participant of its
        -- conversation, or the receiver of a legacy direct message.
        -- (coalesce: receiver_id is NULL for group messages, and `not NULL`
        -- would let the check pass.)
        if not (
            coalesce(v_msg.receiver_id = auth.uid(), false)
            or exists (
                select 1
                  from public.conversations c
                 where c.id = v_msg.conversation_id
                   and auth.uid() = any (c.participant_ids)
            )
        ) then
            raise exception 'Message not found';
        end if;

        v_target := v_msg.sender_id;
        v_conversation := v_msg.conversation_id;
    else
        if v_target is null or v_target = auth.uid() then
            raise exception 'Nothing to report';
        end if;

        -- Without a message, you can only report someone you share a chat with.
        select c.id
          into v_conversation
          from public.conversations c
         where auth.uid() = any (c.participant_ids)
           and v_target = any (c.participant_ids)
         limit 1;

        if v_conversation is null then
            raise exception 'Nothing to report';
        end if;
    end if;

    select coalesce(nullif(display_name, ''), username)
      into v_name
      from public.user_profiles
     where user_id = v_target;

    insert into public.content_reports (
        reporter_id, reported_user_id, reported_user_name,
        message_id, conversation_id, reason, details,
        message_content, attachment_url, attachment_type, message_sent_at
    )
    values (
        auth.uid(), v_target, v_name,
        p_message_id, v_conversation, p_reason, nullif(trim(p_details), ''),
        v_msg.content, v_msg.attachment_url, v_msg.attachment_type, v_msg.created_at
    )
    on conflict (reporter_id, message_id) where message_id is not null
    do update set reason = excluded.reason, details = excluded.details
    returning id into v_id;

    return v_id;
end;
$$;

revoke all on function public.submit_report(uuid, uuid, text, text) from public, anon;
grant execute on function public.submit_report(uuid, uuid, text, text) to authenticated;

notify pgrst, 'reload schema';

-- Review open reports (SQL editor, service role). Aim to act within 24 hours:
--   select created_at, reason, reported_user_name, message_content, details, id
--     from public.content_reports
--    where status = 'open'
--    order by created_at;
-- Then mark the outcome:
--   update public.content_reports
--      set status = 'actioned', reviewed_at = now()
--    where id = '<report id>';
