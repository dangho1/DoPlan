-- One parent cannot take the children, or what is saved about them, from the other.
--
-- * Removing a child removes it for whoever does it. Everything is deleted only
--   when the last guardian goes.
-- * A guardian cannot be removed by another one, except on the first day, in case
--   the wrong person was let in. They can always leave themselves, and a child
--   with an account of their own can be removed by the guardians.
-- * Deleting an account leaves what was added for shared children: events,
--   costs and payments. It used to take them along, or stop at the events. Chats
--   stay for the others too, also what the deleted account wrote, but no longer
--   who it was: `conversations.departures` gets kind 'deleted' and no name.
-- * A chat can be deleted only by the last one in it. Others leave it.
-- * Asking to be somebody's friend no longer shows their e-mail, phone number
--   and birthday before they have said yes. Nobody can be put in a chat, made a
--   friend or linked to a child behind their back to see it either.
--
-- Replaces delete_child() from child_accounts.sql, delete_my_account() from
-- account_cleanup.sql (and uses leave_conversation() from chat_leave.sql), can_view_profile() from profile_privacy.sql and the
-- triggers gate_activity_approval from activity_approvals.sql: run this again
-- after re-running any of them. Run last. Idempotent.

begin;

-- ---------------------------------------------------------------------------
-- Leaving a child
-- ---------------------------------------------------------------------------

-- Somebody else who is a guardian, and not there as a child. Longest first.
create or replace function public.other_guardian(p_child uuid, p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select link.user_id
      from public.user_children link
     where link.child_id = p_child and link.user_id <> p_user and link.role = 'guardian'
     order by link.created_at, link.user_id
     limit 1;
$$;
revoke all on function public.other_guardian(uuid, uuid) from public, anon, authenticated;

create or replace function public.i_am_only_guardian(p_child uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_child_guardian(p_child) and not public.am_kid_of(p_child)
       and public.other_guardian(p_child, auth.uid()) is null;
$$;
revoke all on function public.i_am_only_guardian(uuid) from public, anon;
grant execute on function public.i_am_only_guardian(uuid) to authenticated;

-- Whoever made the child can always link themselves to it. That right goes to
-- somebody who is still there when they leave.
create or replace function public.pass_on_child()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.children child
       set created_by = public.other_guardian(old.child_id, old.user_id)
     where child.id = old.child_id and child.created_by = old.user_id
       and public.other_guardian(old.child_id, old.user_id) is not null;
    return null;
end;
$$;
revoke all on function public.pass_on_child() from public, anon, authenticated;

drop trigger if exists pass_on_child on public.user_children;
create trigger pass_on_child
after delete on public.user_children
for each row execute function public.pass_on_child();

-- Those who have left already.
update public.children child
   set created_by = public.other_guardian(child.id, child.created_by)
 where child.created_by is not null
   and not exists (select 1 from public.user_children link
                    where link.child_id = child.id and link.user_id = child.created_by)
   and public.other_guardian(child.id, child.created_by) is not null;

-- For everyone. Only used when no guardian is left.
create or replace function public.erase_child(p_child uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- The files are not a reason to keep the rest.
    begin
        perform set_config('storage.allow_delete_query', 'true', true);
        delete from storage.objects
         where bucket_id = 'receipts' and (storage.foldername(name))[1] = p_child::text;
    exception when others then
        raise warning 'receipts of %: %', p_child, sqlerrm;
    end;
    delete from public.calendar_events where child_id = p_child;
    delete from public.custody_schedules where child_id = p_child;
    delete from public.expenses where child_id = p_child;
    delete from public.recurring_activities where child_id = p_child;
    delete from public.user_children where child_id = p_child;
    delete from public.children where id = p_child;
end;
$$;
revoke all on function public.erase_child(uuid) from public, anon, authenticated;

create or replace function public.delete_child(child_uuid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Not authenticated';
    end if;
    -- Two who go at the same time: the second one has to see that the first is gone.
    perform 1 from public.children where id = child_uuid for update;
    if not public.is_child_guardian(child_uuid) or public.am_kid_of(child_uuid) then
        raise exception 'Not allowed to delete this child';
    end if;

    if public.other_guardian(child_uuid, auth.uid()) is not null then
        delete from public.user_children where child_id = child_uuid and user_id = auth.uid();
    else
        perform public.erase_child(child_uuid);
    end if;
end;
$$;
revoke all on function public.delete_child(uuid) from public, anon;
grant execute on function public.delete_child(uuid) to authenticated;

drop policy if exists "Only the last guardian deletes a child" on public.children;
create policy "Only the last guardian deletes a child"
on public.children as restrictive for delete
to authenticated
using (public.i_am_only_guardian(id));

-- ---------------------------------------------------------------------------
-- Who is linked to a child
-- ---------------------------------------------------------------------------

drop policy if exists "Guardians do not remove each other" on public.user_children;
create policy "Guardians do not remove each other"
on public.user_children as restrictive for delete
to authenticated
using (
    user_id = auth.uid()
    or role = 'child'
    or created_at > now() - interval '1 day'
);

-- Everybody else is invited, and says yes.
drop policy if exists "Nobody links somebody else" on public.user_children;
create policy "Nobody links somebody else"
on public.user_children as restrictive for insert
to authenticated
with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Deleting an account
-- ---------------------------------------------------------------------------

-- Payments are kept for the other one, without saying who it was with.
alter table public.expense_settlements alter column created_by drop not null;
alter table public.expense_settlements alter column from_user_id drop not null;
alter table public.expense_settlements alter column to_user_id drop not null;

do $$
declare
    col text;
    fk text;
begin
    foreach col in array array['created_by', 'from_user_id', 'to_user_id'] loop
        for fk in
            select con.conname from pg_constraint con
              join pg_attribute att on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
             where con.conrelid = 'public.expense_settlements'::regclass and con.contype = 'f'
               and cardinality(con.conkey) = 1 and att.attname = col
        loop
            execute format('alter table public.expense_settlements drop constraint %I', fk);
        end loop;
        execute format('alter table public.expense_settlements add constraint %I
                        foreign key (%I) references auth.users(id) on delete set null',
                       'expense_settlements_' || col || '_fkey', col);
    end loop;
end;
$$;

-- What somebody wrote stays when their account goes. The id then points at nobody.
do $$
declare
    fk text;
begin
    for fk in
        select con.conname from pg_constraint con
          join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
         where con.conrelid = 'public.messages'::regclass and con.contype = 'f'
           and att.attname in ('sender_id', 'receiver_id')
    loop
        execute format('alter table public.messages drop constraint %I', fk);
    end loop;
end;
$$;

-- An activity never changes who added it, except when they delete their account.
-- The setting can only be made in the database.
do $$
declare
    tbl text;
begin
    foreach tbl in array array['calendar_events', 'recurring_activities'] loop
        execute format('drop trigger if exists gate_activity_approval on public.%I', tbl);
        execute format('create trigger gate_activity_approval before insert or update on public.%I
                        for each row
                        when (current_setting(''doplan.passing_on'', true) is distinct from ''on'')
                        execute function public.gate_activity_approval()', tbl);
    end loop;
end;
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    account_id uuid := auth.uid();
    child uuid;
    chat_id uuid;
    heir uuid;
begin
    if account_id is null then
        raise exception 'Not authenticated';
    end if;

    perform set_config('storage.allow_delete_query', 'true', true);
    perform set_config('doplan.passing_on', 'on', true);

    for child in
        select link.child_id from public.user_children link
          join public.children locked on locked.id = link.child_id
         where link.user_id = account_id and link.role = 'guardian'
         order by link.child_id
           for update of locked
    loop
        if public.other_guardian(child, account_id) is null then
            perform public.erase_child(child);
        end if;
    end loop;
    -- Made, but never linked to anybody.
    for child in
        select made.id from public.children made
         where made.created_by = account_id
           and not exists (select 1 from public.user_children link where link.child_id = made.id)
    loop
        perform public.erase_child(child);
    end loop;

    -- What still waits for an answer goes. The rest stays with whoever has shared
    -- the child the longest, also for children this account has left.
    for child in
        select child_id from public.calendar_events where user_id = account_id and child_id is not null
        union select child_id from public.recurring_activities where user_id = account_id
        union select activity.child_id from public.recurring_activity_exceptions day
                join public.recurring_activities activity on activity.id = day.activity_id
               where day.user_id = account_id
        union select child_id from public.expenses where user_id = account_id
        union select child_id from public.recurring_expenses
               where user_id = account_id and payer_user_id <> account_id
    loop
        heir := public.other_guardian(child, account_id);
        delete from public.calendar_events
         where child_id = child and user_id = account_id and approval_status <> 'approved';
        delete from public.recurring_activities
         where child_id = child and user_id = account_id and approval_status <> 'approved';
        continue when heir is null;
        update public.calendar_events set user_id = heir where child_id = child and user_id = account_id;
        update public.recurring_activities set user_id = heir where child_id = child and user_id = account_id;
        update public.recurring_activity_exceptions day set user_id = heir
          from public.recurring_activities activity
         where activity.id = day.activity_id and activity.child_id = child and day.user_id = account_id;
        update public.expenses set user_id = heir where child_id = child and user_id = account_id;
        -- One they pay themselves does not go on.
        update public.recurring_expenses set user_id = heir
         where child_id = child and user_id = account_id and payer_user_id <> account_id;
    end loop;
    update public.children made set created_by = public.other_guardian(made.id, account_id)
     where made.created_by = account_id;
    -- A chat they started would otherwise go, with what the others have written.
    update public.conversations chat
       set created_by = (select member from unnest(chat.participant_ids) member
                          where member <> account_id limit 1)
     where chat.created_by = account_id
       and exists (select 1 from unnest(chat.participant_ids) member where member <> account_id);
    for chat_id in
        select chat.id from public.conversations chat where account_id = any (chat.participant_ids)
    loop
        perform public.leave_conversation(chat_id);
    end loop;
    -- Also in chats they had left before.
    update public.conversations chat
       set departures = (
           select jsonb_agg(case when item ->> 'user_id' = account_id::text
                                 then item || '{"name": null, "kind": "deleted"}'
                                 else item end order by place)
             from jsonb_array_elements(chat.departures) with ordinality gone(item, place))
     where chat.departures @> jsonb_build_array(jsonb_build_object('user_id', account_id));
    -- From before there were chats: nobody can open these when one of the two is gone.
    delete from public.messages
     where conversation_id is null and account_id in (sender_id, receiver_id);
    -- Nobody can answer these any more.
    delete from public.expense_settlements
     where account_id in (from_user_id, to_user_id) and status = 'requested';
    -- Their own, which is not about a child.
    delete from public.calendar_events where user_id = account_id;

    -- Their pictures, but not one of a child that others still have.
    delete from storage.objects file
     where file.bucket_id = 'avatars'
       and (storage.foldername(file.name))[1] = account_id::text
       and not exists (
           select 1 from public.children kept
            where position(file.name in kept.avatar_url) > 0
       );

    delete from public.user_profiles where user_id = account_id;
    delete from auth.users where id = account_id;
    perform set_config('doplan.passing_on', '', true);
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Chats
-- ---------------------------------------------------------------------------

drop policy if exists "Only the last one deletes a chat" on public.conversations;
create policy "Only the last one deletes a chat"
on public.conversations as restrictive for delete
to authenticated
using (participant_ids <@ array[auth.uid()]);

-- create_conversation() and add_conversation_participant() check that they are friends.
revoke insert on public.conversations from authenticated, anon;
revoke insert on public.conversation_participants from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Who sees an e-mail address, a phone number and a birthday
-- ---------------------------------------------------------------------------

drop policy if exists "Friends are asked first" on public.friendships;
create policy "Friends are asked first"
on public.friendships as restrictive for insert
to authenticated
with check (status = 'pending');

-- The one who is asked says yes, and changes nothing else, such as who it is with.
revoke update on public.friendships from authenticated, anon;
grant update (status) on public.friendships to authenticated;

create or replace function public.can_view_profile(target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select target_user = auth.uid()
        or exists (
            select 1
              from public.user_children mine
              join public.user_children theirs on theirs.child_id = mine.child_id
             where mine.user_id = auth.uid() and theirs.user_id = target_user
        )
        or exists (
            -- Whoever asks shows who they are. Whoever is asked does not, until they say yes.
            select 1
              from public.friendships f
             where (f.friend_id = auth.uid() and f.user_id = target_user and f.status in ('pending', 'accepted'))
                or (f.user_id = auth.uid() and f.friend_id = target_user and f.status = 'accepted')
        )
        or exists (
            select 1
              from public.conversation_participants mine
              join public.conversation_participants theirs
                on theirs.conversation_id = mine.conversation_id
             where mine.user_id = auth.uid() and theirs.user_id = target_user
        );
$$;
revoke all on function public.can_view_profile(uuid) from public, anon;
grant execute on function public.can_view_profile(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
