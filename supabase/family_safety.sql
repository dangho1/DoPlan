-- One parent cannot take the children, or what is saved about them, from the other.
--
-- * Removing a child removes it for whoever does it. Everything is deleted only
--   when the last guardian goes.
-- * A guardian cannot be removed by another one, except on the first day, in case
--   the wrong person was let in. They can always leave themselves, and a child
--   with an account of their own can be removed by the guardians.
-- * Deleting an account leaves what was added for shared children: events,
--   costs, payments, the custody schedule and the list of changes. It used to take
--   them along, or stop at the events. Chats stay too, also what the deleted
--   account wrote. It no longer says who it was: former_people() and
--   `conversations.departures` tell that the account is deleted. A payment to them
--   that they had not confirmed is closed as 'unconfirmed', and counts as paid.
-- * A chat can be deleted only by the last one in it. Others leave it.
-- * Asking to be somebody's friend no longer shows their e-mail, phone number
--   and birthday before they have said yes. Nobody can be put in a chat, made a
--   friend or linked to a child behind their back to see it either.
--
-- Replaces delete_child() from child_accounts.sql, delete_my_account() from
-- account_cleanup.sql and can_view_profile() from profile_privacy.sql, and uses
-- leave_conversation() from chat_leave.sql, and changes what expense_payments.sql
-- says about payments: run this again after re-running any of them. Run last. Idempotent.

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

-- What somebody did or wrote stays for the others when the account goes, and is
-- still told apart from what others did. The id then points at nobody, and
-- former_people() below says so.
do $$
declare
    kept record;
    fk text;
begin
    for kept in
        select * from (values
            ('messages', 'sender_id'), ('messages', 'receiver_id'),
            ('calendar_events', 'user_id'), ('calendar_events', 'decided_by'),
            ('recurring_activities', 'user_id'), ('recurring_activities', 'decided_by'),
            ('recurring_activity_exceptions', 'user_id'),
            ('custody_schedules', 'user_id'),
            ('custody_overrides', 'assigned_user_id'),
            ('custody_override_requests', 'assigned_user_id'),
            ('custody_override_requests', 'requested_by'),
            ('custody_override_requests', 'reviewed_by'),
            ('custody_schedule_change_requests', 'requested_by'),
            ('care_requests', 'requested_by'), ('care_requests', 'accepted_by'),
            ('expenses', 'user_id'), ('recurring_expenses', 'user_id'),
            ('expense_settlements', 'created_by'),
            ('expense_settlements', 'from_user_id'),
            ('expense_settlements', 'to_user_id'),
            ('change_log', 'user_id')
        ) as rows_of (tbl, col)
    loop
        for fk in
            select con.conname from pg_constraint con
              join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
             where con.conrelid = to_regclass('public.' || kept.tbl) and con.contype = 'f'
               and att.attname = kept.col
        loop
            execute format('alter table public.%I drop constraint %I', kept.tbl, fk);
        end loop;
    end loop;
end;
$$;

-- A payment that whoever got the money never confirmed, and no longer can. It is
-- final, and counts as paid just as 'pending' does: the payer says it is paid,
-- and nobody has said that the money did not come. Taking it out of the balance
-- would make them owe the same money again.
alter table public.expense_settlements drop constraint if exists expense_settlements_status_check;
alter table public.expense_settlements
    add constraint expense_settlements_status_check
    check (status in ('requested', 'refused', 'cancelled', 'pending', 'confirmed', 'declined',
                      'unconfirmed'));

-- Also when the payer says so only after the account is gone.
create or replace function public.close_unconfirmed_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.status = 'pending'
       and not exists (select 1 from auth.users account where account.id = new.to_user_id) then
        new.status := 'unconfirmed';
        new.answered_at := now();
    end if;
    return new;
end;
$$;
revoke all on function public.close_unconfirmed_payment() from public, anon, authenticated;

-- Triggers go by name: this one comes after set_payment_status.
drop trigger if exists z_close_unconfirmed_payment on public.expense_settlements;
create trigger z_close_unconfirmed_payment
before insert or update of status on public.expense_settlements
for each row execute function public.close_unconfirmed_payment();

-- The payer is not told that the money never arrived.
drop trigger if exists notify_on_payment on public.expense_settlements;
create trigger notify_on_payment
after insert or update of status on public.expense_settlements
for each row when (new.status <> 'unconfirmed')
execute function public.notify_on_payment();

-- As with a confirmed one, only the payer can take it back.
drop policy if exists "Creators delete settlements" on public.expense_settlements;
create policy "Creators delete settlements"
on public.expense_settlements for delete
to authenticated
using (
    case when status in ('confirmed', 'unconfirmed') then from_user_id else created_by end = auth.uid()
);

update public.expense_settlements payment
   set status = 'unconfirmed', answered_at = now()
 where payment.status = 'pending'
   and not exists (select 1 from auth.users account where account.id = payment.to_user_id);

-- What was asked but never answered stays to be seen. It is closed ('lapsed'),
-- so that it does not stand in the way of a new request for the same day.
do $$
declare
    tbl text;
    rule text;
begin
    foreach tbl in array array['custody_override_requests', 'custody_schedule_change_requests'] loop
        for rule in
            select con.conname from pg_constraint con
              join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
             where con.conrelid = to_regclass('public.' || tbl) and con.contype = 'c'
               and att.attname = 'status'
        loop
            execute format('alter table public.%I drop constraint %I', tbl, rule);
        end loop;
        execute format('alter table public.%I add constraint %I
                        check (status in (''pending'', ''approved'', ''rejected'', ''lapsed''))',
                       tbl, tbl || '_status_check');
    end loop;
end;
$$;

-- Activities stay pending, but nobody can answer them any more.
create or replace function public.no_answer_to_deleted_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if old.approval_status = 'pending' and new.approval_status is distinct from 'pending'
       and not exists (select 1 from auth.users account where account.id = old.user_id) then
        raise exception 'The account that asked is deleted';
    end if;
    return new;
end;
$$;
revoke all on function public.no_answer_to_deleted_account() from public, anon, authenticated;

drop trigger if exists no_answer_to_deleted_account on public.calendar_events;
create trigger no_answer_to_deleted_account
before update on public.calendar_events
for each row execute function public.no_answer_to_deleted_account();
drop trigger if exists no_answer_to_deleted_account on public.recurring_activities;
create trigger no_answer_to_deleted_account
before update on public.recurring_activities
for each row execute function public.no_answer_to_deleted_account();

-- Approving a schedule takes the colour from the profile, which may be gone.
create or replace function public.keep_schedule_color()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if new.color is null then
        new.color := case when tg_op = 'UPDATE' then old.color else '#2E6B55' end;
    end if;
    return new;
end;
$$;

drop trigger if exists keep_schedule_color on public.custody_schedules;
create trigger keep_schedule_color
before insert or update on public.custody_schedules
for each row execute function public.keep_schedule_color();

-- Everybody else in the history of the caller's children, also those who have
-- left them: by name, and without one when the account is deleted.
create or replace function public.former_people()
returns table (user_id uuid, name text, deleted boolean)
language sql
stable
security definer
set search_path = ''
as $$
    with mine as (
        select link.child_id from public.user_children link where link.user_id = auth.uid()
    ),
    seen (id, child_id) as (
        select r.user_id, r.child_id from public.calendar_events r
        union select r.decided_by, r.child_id from public.calendar_events r
        union select r.user_id, r.child_id from public.recurring_activities r
        union select r.decided_by, r.child_id from public.recurring_activities r
        union select r.user_id, r.child_id from public.custody_schedules r
        union select r.assigned_user_id, r.child_id from public.custody_overrides r
        union select r.requested_by, r.child_id from public.custody_override_requests r
        union select r.assigned_user_id, r.child_id from public.custody_override_requests r
        union select r.reviewed_by, r.child_id from public.custody_override_requests r
        union select r.requested_by, r.child_id from public.custody_schedule_change_requests r
        union select r.user_id, r.child_id from public.expenses r
        union select r.user_id, r.child_id from public.change_log r
    ),
    people (id) as (
        select seen.id from seen where seen.child_id in (select child_id from mine)
        union
        select person from public.expense_settlements payment,
               unnest(array[payment.from_user_id, payment.to_user_id]) person
         where auth.uid() in (payment.from_user_id, payment.to_user_id)
            or payment.child_id in (select child_id from mine)
    )
    select people.id,
           coalesce(nullif(btrim(profile.first_name), ''), nullif(btrim(profile.display_name), '')),
           account.id is null
      from people
      left join auth.users account on account.id = people.id
      left join public.user_profiles profile on profile.user_id = people.id
     where people.id is not null and people.id <> auth.uid();
$$;
revoke all on function public.former_people() from public, anon;
grant execute on function public.former_people() to authenticated;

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
begin
    if account_id is null then
        raise exception 'Not authenticated';
    end if;

    perform set_config('storage.allow_delete_query', 'true', true);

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

    -- What was only their own.
    delete from public.calendar_events where user_id = account_id and child_id is null;
    -- What nobody has answered can still be seen, but not answered. Taken back
    -- by hand has a time in answered_at, and this has not.
    update public.custody_override_requests set status = 'lapsed'
     where requested_by = account_id and status = 'pending';
    update public.custody_schedule_change_requests set status = 'lapsed'
     where requested_by = account_id and status = 'pending';
    update public.care_requests set status = 'cancelled'
     where requested_by = account_id and status = 'open';
    update public.expense_settlements set status = 'cancelled'
     where account_id in (from_user_id, to_user_id) and status = 'requested';
    -- Paid to them, and never confirmed. It still counts as paid.
    update public.expense_settlements set status = 'unconfirmed', answered_at = now()
     where to_user_id = account_id and status = 'pending';
    -- One they pay themselves does not go on.
    delete from public.recurring_expenses
     where payer_user_id = account_id or (user_id = account_id and payer_user_id is null);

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
