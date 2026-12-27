-- Polls in a chat, and to-do lists shared with whoever you like.
--
-- * A poll is a message (messages.poll_id) with a question and what to choose
--   between. Everyone in the chat votes, changes their vote and sees who voted
--   for what, until whoever asked ends it.
-- * A shared list is a to-do like those in todos.sql, with the same days and
--   notes, and if you like several things to tick off. It is not about a child:
--   whoever makes it picks people among their friends and those they share a
--   child with. Sending it in a chat (messages.list_id) lets
--   everyone in that chat see it and tick things off as well, for as long as they
--   are in the chat and the message is there.
--
-- To-dos for a child or for yourself are still in todos.sql.
--
-- Run after chat_block_report.sql, chat_pins_deleted.sql, push_language.sql,
-- change_settings.sql and care_requests.sql. Idempotent.

begin;

-- ---------------------------------------------------------------------------
-- Polls
-- ---------------------------------------------------------------------------

create table if not exists public.polls (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations(id) on delete cascade,
    created_by uuid default auth.uid() references auth.users(id) on delete set null,
    question text not null check (char_length(btrim(question)) between 1 and 200),
    options text[] not null check (cardinality(options) between 2 and 10),
    -- Whether one person can vote for several.
    multiple boolean not null default false,
    closed_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists polls_conversation_idx on public.polls (conversation_id);

create table if not exists public.poll_votes (
    poll_id uuid not null references public.polls(id) on delete cascade,
    -- Not a foreign key: a vote still counts when the account is deleted.
    user_id uuid not null,
    -- Places in polls.options, from 1.
    choices integer[] not null check (cardinality(choices) > 0),
    voted_at timestamptz not null default now(),
    primary key (poll_id, user_id)
);

alter table public.messages
    add column if not exists poll_id uuid references public.polls(id) on delete set null;
create index if not exists messages_poll_idx on public.messages (poll_id) where poll_id is not null;

alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;
revoke all on public.polls, public.poll_votes from anon, authenticated;
grant select, insert on public.polls to authenticated;
grant select on public.poll_votes to authenticated;
grant all on public.polls, public.poll_votes to service_role;

drop policy if exists "Those in the chat see polls" on public.polls;
create policy "Those in the chat see polls"
on public.polls for select
to authenticated
using (exists (
    select 1 from public.conversations chat
     where chat.id = conversation_id and auth.uid() = any (chat.participant_ids)
));

drop policy if exists "Those in the chat ask" on public.polls;
create policy "Those in the chat ask"
on public.polls for insert
to authenticated
with check (
    created_by = auth.uid()
    and closed_at is null
    and exists (
        select 1 from public.conversations chat
         where chat.id = conversation_id and auth.uid() = any (chat.participant_ids)
    )
);

-- Seen by those who see the poll. Votes are only given with vote_poll().
drop policy if exists "Those in the chat see votes" on public.poll_votes;
create policy "Those in the chat see votes"
on public.poll_votes for select
to authenticated
using (exists (select 1 from public.polls poll where poll.id = poll_id));

-- Runs as the person using the app: the rules above and those for writing in a
-- chat apply. The poll and its message are saved together or not at all.
create or replace function public.create_poll(
    p_conversation uuid,
    p_question text,
    p_options text[],
    p_multiple boolean,
    p_message text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    people uuid[];
    new_poll uuid := gen_random_uuid();
begin
    if exists (select 1 from unnest(p_options) as choice(label)
                where label is null or char_length(btrim(label)) not between 1 and 100) then
        raise exception 'Every choice needs a text of at most 100 characters';
    end if;
    select chat.participant_ids into people
      from public.conversations chat where chat.id = p_conversation;

    insert into public.polls (id, conversation_id, created_by, question, options, multiple)
    values (new_poll, p_conversation, me, btrim(p_question),
            array(select btrim(label) from unnest(p_options) with ordinality choice(label, place) order by place),
            coalesce(p_multiple, false));

    insert into public.messages (sender_id, receiver_id, content, read, conversation_id, poll_id)
    values
        (me,
         case when cardinality(people) = 2
              then (select person.id from unnest(people) as person(id) where person.id <> me limit 1) end,
         p_message, false, p_conversation, new_poll);
    return new_poll;
end;
$$;
revoke all on function public.create_poll(uuid, text, text[], boolean, text) from public, anon;
grant execute on function public.create_poll(uuid, text, text[], boolean, text) to authenticated;

-- `p_choices` is everything this person votes for; empty takes the vote back.
-- Returns saved, closed or not_found.
create or replace function public.vote_poll(p_id uuid, p_choices integer[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    poll public.polls%rowtype;
    picked integer[] := array(select distinct choice.place from unnest(p_choices) as choice(place)
                               where choice.place is not null order by 1);
begin
    -- Locked, so that nobody votes while it is being ended.
    select asked.* into poll
      from public.polls asked
      join public.conversations chat on chat.id = asked.conversation_id
     where asked.id = p_id and me = any (chat.participant_ids)
       and exists (select 1 from public.messages message
                    where message.poll_id = asked.id and message.deleted_at is null)
       for share of asked;
    if not found then return 'not_found'; end if;
    if poll.closed_at is not null then return 'closed'; end if;
    if picked[1] < 1 or picked[cardinality(picked)] > cardinality(poll.options)
       or (cardinality(picked) > 1 and not poll.multiple) then
        raise exception 'Not one of the choices';
    end if;

    if cardinality(picked) = 0 then
        delete from public.poll_votes vote where vote.poll_id = p_id and vote.user_id = me;
    else
        insert into public.poll_votes (poll_id, user_id, choices) values (p_id, me, picked)
        on conflict (poll_id, user_id) do update set choices = excluded.choices, voted_at = now();
    end if;
    -- Open chats listen to the message.
    update public.messages set updated_at = now() where poll_id = p_id;
    return 'saved';
end;
$$;
revoke all on function public.vote_poll(uuid, integer[]) from public, anon;
grant execute on function public.vote_poll(uuid, integer[]) to authenticated;

create or replace function public.close_poll(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.polls poll set closed_at = now()
     where poll.id = p_id and poll.created_by = auth.uid() and poll.closed_at is null
       and exists (select 1 from public.conversations chat
                    where chat.id = poll.conversation_id and auth.uid() = any (chat.participant_ids));
    if found then
        update public.messages set updated_at = now() where poll_id = p_id;
    end if;
end;
$$;
revoke all on function public.close_poll(uuid) from public, anon;
grant execute on function public.close_poll(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Shared lists
-- ---------------------------------------------------------------------------

create table if not exists public.shared_lists (
    id uuid primary key default gen_random_uuid(),
    title text not null check (char_length(btrim(title)) between 1 and 120),
    notes text check (char_length(notes) <= 2000),
    start_date date not null,
    due_date date not null,
    -- Only for one with nothing to tick off in it.
    done boolean not null default false,
    done_by uuid references auth.users(id) on delete set null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    check (start_date <= due_date)
);

-- Those who were picked, and whoever made it.
create table if not exists public.shared_list_members (
    list_id uuid not null references public.shared_lists(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    primary key (list_id, user_id)
);
create index if not exists shared_list_members_user_idx on public.shared_list_members (user_id);

create table if not exists public.shared_list_items (
    id uuid primary key default gen_random_uuid(),
    list_id uuid not null references public.shared_lists(id) on delete cascade,
    title text not null check (char_length(btrim(title)) between 1 and 120),
    done boolean not null default false,
    done_by uuid references auth.users(id) on delete set null,
    done_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default clock_timestamp()
);
create index if not exists shared_list_items_list_idx on public.shared_list_items (list_id);

alter table public.messages
    add column if not exists list_id uuid references public.shared_lists(id) on delete set null;
create index if not exists messages_list_idx on public.messages (list_id) where list_id is not null;

create or replace function public.can_see_shared_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.shared_list_members member
                    where member.list_id = p_list and member.user_id = auth.uid())
        or exists (select 1 from public.messages message
                     join public.conversations chat on chat.id = message.conversation_id
                    where message.list_id = p_list and message.deleted_at is null
                      and auth.uid() = any (chat.participant_ids));
$$;
revoke all on function public.can_see_shared_list(uuid) from public, anon;
grant execute on function public.can_see_shared_list(uuid) to authenticated;

-- Whoever made it. When that account is deleted: those who were picked.
create or replace function public.owns_shared_list(p_list uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1 from public.shared_lists list
         where list.id = p_list
           and (list.created_by = auth.uid()
                or (list.created_by is null
                    and exists (select 1 from public.shared_list_members member
                                 where member.list_id = list.id and member.user_id = auth.uid()))));
$$;
revoke all on function public.owns_shared_list(uuid) from public, anon;
grant execute on function public.owns_shared_list(uuid) to authenticated;

alter table public.shared_lists enable row level security;
alter table public.shared_list_members enable row level security;
alter table public.shared_list_items enable row level security;
revoke all on public.shared_lists, public.shared_list_members, public.shared_list_items from anon, authenticated;
grant select, delete on public.shared_lists to authenticated;
grant select, delete on public.shared_list_items to authenticated;
grant insert (id, list_id, title), update (title, done) on public.shared_list_items to authenticated;
grant all on public.shared_lists, public.shared_list_members, public.shared_list_items to service_role;

drop policy if exists "Those it is shared with see a list" on public.shared_lists;
create policy "Those it is shared with see a list"
on public.shared_lists for select
to authenticated
using (public.can_see_shared_list(id));

drop policy if exists "Whoever made a list deletes it" on public.shared_lists;
create policy "Whoever made a list deletes it"
on public.shared_lists for delete
to authenticated
using (public.owns_shared_list(id));

drop policy if exists "Those it is shared with use a list" on public.shared_list_items;
create policy "Those it is shared with use a list"
on public.shared_list_items for all
to authenticated
using (public.can_see_shared_list(list_id))
with check (public.can_see_shared_list(list_id));

-- Who did what is recorded here, not taken from the app.
create or replace function public.guard_shared_list_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' then
        new.created_by := auth.uid();
    elsif new.done is distinct from old.done then
        new.done_by := case when new.done then auth.uid() end;
        new.done_at := case when new.done then now() end;
    end if;
    return new;
end;
$$;
revoke all on function public.guard_shared_list_item() from public, anon, authenticated;
drop trigger if exists guard_shared_list_item on public.shared_list_items;
create trigger guard_shared_list_item
before insert or update on public.shared_list_items
for each row execute function public.guard_shared_list_item();

-- A message opens the list to the chat, so only those who see it can send it.
create or replace function public.guard_message_list()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user in ('authenticated', 'anon') and not public.can_see_shared_list(new.list_id) then
        raise exception 'List not found or access denied';
    end if;
    return new;
end;
$$;
revoke all on function public.guard_message_list() from public, anon, authenticated;
drop trigger if exists guard_message_list on public.messages;
create trigger guard_message_list
before insert on public.messages
for each row when (new.list_id is not null)
execute function public.guard_message_list();

-- A list that nobody can open any more goes away.
create or replace function public.remove_unseen_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    delete from public.shared_lists list
     where list.id = old.list_id
       and not exists (select 1 from public.shared_list_members member where member.list_id = list.id)
       and not exists (select 1 from public.messages message
                        where message.list_id = list.id and message.deleted_at is null);
    return null;
end;
$$;
revoke all on function public.remove_unseen_list() from public, anon, authenticated;
drop trigger if exists remove_unseen_list on public.shared_list_members;
create trigger remove_unseen_list
after delete on public.shared_list_members
for each row execute function public.remove_unseen_list();

-- Sets who a list is shared with and tells those who are new. Only friends and
-- those who share a child can be picked, and nobody where one has blocked the
-- other. Those already in it can stay.
create or replace function public.set_shared_list_people(p_list uuid, p_people uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    added uuid[];
    list_title text;
    my_name text;
begin
    if not public.owns_shared_list(p_list) then
        raise exception 'List not found or access denied';
    end if;

    select coalesce(array_agg(distinct person.id), '{}') into added
      from unnest(p_people) as person(id)
     where person.id <> me
       and not exists (select 1 from public.shared_list_members member
                        where member.list_id = p_list and member.user_id = person.id);
    if cardinality(added) > 50 or exists (
        select 1 from unnest(added) as person(id)
         where not exists (select 1 from public.friendships friend
                            where friend.status = 'accepted'
                              and ((friend.user_id = me and friend.friend_id = person.id)
                                   or (friend.friend_id = me and friend.user_id = person.id)))
           and not exists (select 1 from public.user_children mine
                             join public.user_children theirs on theirs.child_id = mine.child_id
                            where mine.user_id = me and theirs.user_id = person.id)
    ) or (cardinality(added) > 0 and public.has_block_with_any(added)) then
        raise exception 'A list can only be shared with friends and family';
    end if;

    insert into public.shared_list_members (list_id, user_id)
    select p_list, person.id from unnest(added || me) as person(id)
    on conflict do nothing;
    delete from public.shared_list_members member
     where member.list_id = p_list and member.user_id <> me
       and member.user_id <> all (coalesce(p_people, '{}'));

    -- Best-effort: a failed push must never stop the list.
    begin
        select array_agg(person.id) into added
          from unnest(added) as person(id) where not public.push_muted(person.id, 'todo');
        if added is not null then
            select list.title into list_title from public.shared_lists list where list.id = p_list;
            select profile.display_name into my_name
              from public.user_profiles profile where profile.user_id = me;
            perform public.send_translated_push(
                added,
                'New shared list',
                format('%s shared "%s" with you', coalesce(my_name, 'Someone'), list_title),
                'Ny gemensam lista',
                format('%s delar "%s" med dig', coalesce(my_name, 'Någon'), list_title),
                jsonb_build_object('target', 'todos')
            );
        end if;
    exception when others then
        null;
    end;
end;
$$;
-- Only used by the two below.
revoke all on function public.set_shared_list_people(uuid, uuid[]) from public, anon, authenticated;

-- With an id from the phone, so that trying again cannot make two of it.
create or replace function public.create_shared_list(
    p_id uuid,
    p_title text,
    p_notes text,
    p_start date,
    p_due date,
    p_items text[],
    p_people uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
begin
    if me is null then raise exception 'Not authenticated'; end if;
    if cardinality(p_items) > 100 then raise exception 'Too many on the list'; end if;
    insert into public.shared_lists (id, title, notes, start_date, due_date, created_by)
    values (p_id, btrim(p_title), nullif(btrim(p_notes), ''), p_start, p_due, me)
    on conflict (id) do nothing;
    if not found then
        if public.owns_shared_list(p_id) then return p_id; end if;
        raise exception 'List not found or access denied';
    end if;
    -- A time of its own for each, or they could be shown in any order.
    insert into public.shared_list_items (list_id, title, created_at)
    select p_id, btrim(item.title), clock_timestamp() + item.place * interval '1 millisecond'
      from unnest(p_items) with ordinality item(title, place)
     where btrim(item.title) <> '';
    perform public.set_shared_list_people(p_id, p_people);
    return p_id;
end;
$$;
revoke all on function public.create_shared_list(uuid, text, text, date, date, text[], uuid[]) from public, anon;
grant execute on function public.create_shared_list(uuid, text, text, date, date, text[], uuid[]) to authenticated;

create or replace function public.change_shared_list(
    p_list uuid,
    p_title text,
    p_notes text,
    p_start date,
    p_due date,
    p_people uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not public.owns_shared_list(p_list) then
        raise exception 'List not found or access denied';
    end if;
    update public.shared_lists
       set title = btrim(p_title), notes = nullif(btrim(p_notes), ''),
           start_date = p_start, due_date = p_due
     where id = p_list;
    perform public.set_shared_list_people(p_list, p_people);
end;
$$;
revoke all on function public.change_shared_list(uuid, text, text, date, date, uuid[]) from public, anon;
grant execute on function public.change_shared_list(uuid, text, text, date, date, uuid[]) to authenticated;

-- Everyone who sees it can tick it off.
create or replace function public.set_shared_list_done(p_list uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not public.can_see_shared_list(p_list) then
        raise exception 'List not found or access denied';
    end if;
    update public.shared_lists
       set done = p_done, done_by = case when p_done then auth.uid() end
     where id = p_list and done is distinct from p_done;
end;
$$;
revoke all on function public.set_shared_list_done(uuid, boolean) from public, anon;
grant execute on function public.set_shared_list_done(uuid, boolean) to authenticated;

create or replace function public.leave_shared_list(p_list uuid)
returns void
language sql
security definer
set search_path = ''
as $$
    delete from public.shared_list_members where list_id = p_list and user_id = auth.uid();
$$;
revoke all on function public.leave_shared_list(uuid) from public, anon;
grant execute on function public.leave_shared_list(uuid) to authenticated;

-- Runs as the person using the app: the rules for writing in a chat apply, and
-- guard_message_list() checks that the list is theirs to share.
create or replace function public.send_list_in_chat(p_list uuid, p_conversation uuid, p_message text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    people uuid[];
begin
    select chat.participant_ids into people
      from public.conversations chat where chat.id = p_conversation;
    insert into public.messages (sender_id, receiver_id, content, read, conversation_id, list_id)
    values
        (me,
         case when cardinality(people) = 2
              then (select person.id from unnest(people) as person(id) where person.id <> me limit 1) end,
         p_message, false, p_conversation, p_list);
end;
$$;
revoke all on function public.send_list_in_chat(uuid, uuid, text) from public, anon;
grant execute on function public.send_list_in_chat(uuid, uuid, text) to authenticated;

-- Every list this person can open, with what is on it and everyone who sees it:
-- those who were picked and those in the chats it was sent to.
create or replace function public.get_shared_lists()
returns table (
    id uuid,
    title text,
    notes text,
    start_date date,
    due_date date,
    done boolean,
    done_by uuid,
    created_at timestamptz,
    is_owner boolean,
    is_member boolean,
    in_chat boolean,
    member_ids uuid[],
    people jsonb,
    items jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
    with mine as (
        select member.list_id from public.shared_list_members member where member.user_id = auth.uid()
        union
        select message.list_id
          from public.conversations chat
          join public.messages message on message.conversation_id = chat.id
         where auth.uid() = any (chat.participant_ids)
           and message.list_id is not null and message.deleted_at is null
    )
    select list.id, list.title, list.notes, list.start_date, list.due_date,
           list.done, list.done_by, list.created_at,
           public.owns_shared_list(list.id),
           auth.uid() = any (picked.ids),
           exists (select 1 from public.messages message
                    where message.list_id = list.id and message.deleted_at is null),
           picked.ids,
           (select coalesce(jsonb_agg(jsonb_build_object('user_id', person.id, 'name', profile.display_name)
                                      order by profile.display_name), '[]')
              from (select unnest(picked.ids) as id
                    union
                    select unnest(chat.participant_ids)
                      from public.messages message
                      join public.conversations chat on chat.id = message.conversation_id
                     where message.list_id = list.id and message.deleted_at is null) person
              left join public.user_profiles profile on profile.user_id = person.id),
           (select coalesce(jsonb_agg(jsonb_build_object(
                       'id', item.id, 'title', item.title, 'done', item.done, 'done_by', item.done_by)
                       order by item.created_at, item.id), '[]')
              from public.shared_list_items item where item.list_id = list.id)
      from mine
      join public.shared_lists list on list.id = mine.list_id
     cross join lateral (
        select coalesce(array_agg(member.user_id), '{}') as ids
          from public.shared_list_members member where member.list_id = list.id
     ) picked
     order by list.created_at desc;
$$;
revoke all on function public.get_shared_lists() from public, anon;
grant execute on function public.get_shared_lists() to authenticated;

-- Realtime: what one ticks off is ticked off for the others.
do $$
declare
    tbl text;
begin
    foreach tbl in array array['shared_lists', 'shared_list_items'] loop
        if not exists (
            select 1 from pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl
        ) then
            execute format('alter publication supabase_realtime add table public.%I', tbl);
        end if;
    end loop;
end;
$$;

commit;

notify pgrst, 'reload schema';
