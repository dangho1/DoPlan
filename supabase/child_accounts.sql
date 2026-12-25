-- Children with an account of their own see and change less than a guardian.
--
-- Whoever invites chooses "guardian" or "child", and the invited person accepts
-- it as that. Nobody can be made a child without accepting it, and a child
-- cannot turn into a guardian: a guardian has to remove and invite them again.
--
-- For a child they are linked to as a child, they
--   * see the calendar, who they are with, activities and contacts;
--   * can suggest an activity, which always waits for a guardian, and change or
--     take back their own suggestion until it is approved;
--   * have to-dos, but change and delete only those they added themselves;
--   * see only the expenses and payments they are a part of, and can pay, ask
--     for money and add what they have paid themselves;
--   * cannot change custody, contacts, the child or who has access, cannot
--     approve anything, and do not see what the guardians ask each other.
-- They are never asked to approve anything either.
--
-- Everyone who is linked today stays a guardian.
--
-- Run last, after the other files. Run it again after re-running
-- change_settings.sql, activity_decisions.sql or delete_child.sql: it replaces
-- needs_approval(), push_muted(), activity_needs_approval() and delete_child().
-- Idempotent.

begin;

alter table public.user_children add column if not exists role text not null default 'guardian';
alter table public.user_children drop constraint if exists user_children_role_check;
alter table public.user_children add constraint user_children_role_check
    check (role in ('guardian', 'child'));

alter table public.child_guardian_invites add column if not exists role text not null default 'guardian';
alter table public.child_guardian_invites drop constraint if exists child_guardian_invites_role_check;
alter table public.child_guardian_invites add constraint child_guardian_invites_role_check
    check (role in ('guardian', 'child'));

-- Linked as a child, and not as a guardian too.
create or replace function public.is_kid_of(p_child uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(bool_and(link.role = 'child'), false)
      from public.user_children link
     where link.child_id = p_child and link.user_id = p_user;
$$;
revoke all on function public.is_kid_of(uuid, uuid) from public, anon, authenticated;

-- The same for whoever is asking. This is what the policies use.
create or replace function public.am_kid_of(p_child uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select public.is_kid_of(p_child, auth.uid());
$$;
revoke all on function public.am_kid_of(uuid) from public, anon;
grant execute on function public.am_kid_of(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Inviting a child
-- ---------------------------------------------------------------------------

-- By e-mail or by user id, like the two functions it calls.
create or replace function public.invite_family_child(
    p_child uuid,
    p_email text default null,
    p_user uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    result jsonb;
begin
    perform set_config('doplan.invite_role', 'child', true);
    result := case when p_user is null
                   then public.invite_child_guardian(p_child, p_email)
                   else public.invite_child_guardian_by_user(p_child, p_user) end;
    perform set_config('doplan.invite_role', '', true);
    return result;
end;
$$;
revoke all on function public.invite_family_child(uuid, text, uuid) from public, anon;
grant execute on function public.invite_family_child(uuid, text, uuid) to authenticated;

-- Every way to invite, answer and withdraw ends up here.
create or replace function public.set_invite_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.status in ('pending', 'revoked') and public.am_kid_of(new.child_id) then
        raise exception 'Only a guardian can invite' using errcode = '42501';
    end if;
    if new.status = 'pending' then
        new.role := coalesce(nullif(current_setting('doplan.invite_role', true), ''), 'guardian');
    elsif tg_op = 'UPDATE' then
        new.role := old.role;
    end if;
    return new;
end;
$$;
revoke all on function public.set_invite_role() from public, anon, authenticated;

drop trigger if exists set_invite_role on public.child_guardian_invites;
create trigger set_invite_role
before insert or update on public.child_guardian_invites
for each row execute function public.set_invite_role();

-- Accepting makes the link while the invite is still pending. The app cannot
-- choose the role itself.
create or replace function public.set_link_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.role := 'guardian';
    if current_user not in ('authenticated', 'anon') then
        new.role := coalesce(
            (select invite.role from public.child_guardian_invites invite
              where invite.child_id = new.child_id
                and invite.invited_user_id = new.user_id
                and invite.status = 'pending'),
            'guardian');
    end if;
    return new;
end;
$$;
revoke all on function public.set_link_role() from public, anon, authenticated;

drop trigger if exists set_link_role on public.user_children;
create trigger set_link_role
before insert on public.user_children
for each row execute function public.set_link_role();

-- Until now anyone who knew a child's id could link themselves to it. A child
-- could have left and come back as a guardian that way.
drop policy if exists "Only guardians link people" on public.user_children;
create policy "Only guardians link people"
on public.user_children as restrictive for insert
to authenticated
with check (
    case when public.is_child_guardian(child_id)
         then not public.am_kid_of(child_id)
         else user_id = auth.uid() and exists (
             select 1 from public.children child
              where child.id = user_children.child_id and child.created_by = auth.uid()
         )
    end
);

-- They can leave, but not remove anybody else.
drop policy if exists "Children remove nobody" on public.user_children;
create policy "Children remove nobody"
on public.user_children as restrictive for delete
to authenticated
using (user_id = auth.uid() or not public.am_kid_of(child_id));

drop policy if exists "Children see only their own invites" on public.child_guardian_invites;
create policy "Children see only their own invites"
on public.child_guardian_invites as restrictive for select
to authenticated
using (invited_user_id = auth.uid() or not public.am_kid_of(child_id));

-- ---------------------------------------------------------------------------
-- The child, custody and contacts: only guardians change them
-- ---------------------------------------------------------------------------

drop policy if exists "Children do not change a child" on public.children;
create policy "Children do not change a child"
on public.children as restrictive for update
to authenticated
using (not public.am_kid_of(id));

drop policy if exists "Children do not delete a child" on public.children;
create policy "Children do not delete a child"
on public.children as restrictive for delete
to authenticated
using (not public.am_kid_of(id));

do $$
declare
    tbl text;
    act text;
begin
    foreach tbl in array array['custody_schedules', 'custody_overrides', 'custody_override_requests',
                               'custody_schedule_change_requests', 'contacts', 'recurring_expenses'] loop
        foreach act in array array['insert', 'update', 'delete'] loop
            execute format('drop policy if exists %I on public.%I', 'Children do not ' || act, tbl);
            execute format('create policy %I on public.%I as restrictive for %s to authenticated %s (not public.am_kid_of(child_id))',
                           'Children do not ' || act, tbl, act,
                           case act when 'insert' then 'with check' else 'using' end);
        end loop;
    end loop;

    -- What the guardians ask each other.
    foreach tbl in array array['custody_override_requests', 'custody_schedule_change_requests'] loop
        execute format('drop policy if exists "Children do not see requests" on public.%I', tbl);
        execute format('create policy "Children do not see requests" on public.%I as restrictive
                        for select to authenticated using (not public.am_kid_of(child_id))', tbl);
    end loop;
end;
$$;

-- These functions run past the policies.
create or replace function public.stop_child_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if public.am_kid_of(old.child_id) then
        raise exception 'Only a guardian can answer this' using errcode = '42501';
    end if;
    return new;
end;
$$;
revoke all on function public.stop_child_approval() from public, anon, authenticated;

drop trigger if exists stop_child_approval on public.custody_schedule_change_requests;
create trigger stop_child_approval
before update of status on public.custody_schedule_change_requests
for each row execute function public.stop_child_approval();

create or replace function public.delete_child(child_uuid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if not public.is_child_guardian(child_uuid) or public.am_kid_of(child_uuid) then
    raise exception 'Not allowed to delete this child';
  end if;

  delete from public.calendar_events where child_id = child_uuid;
  delete from public.custody_schedules where child_id = child_uuid;
  delete from public.expenses where child_id = child_uuid;
  delete from public.recurring_activities where child_id = child_uuid;
  delete from public.user_children where child_id = child_uuid;
  delete from public.children where id = child_uuid;
end;
$$;
revoke all on function public.delete_child(uuid) from public, anon;
grant execute on function public.delete_child(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Activities: a child suggests
-- ---------------------------------------------------------------------------

do $$
declare
    tbl text;
    act text;
begin
    foreach tbl in array array['calendar_events', 'recurring_activities'] loop
        foreach act in array array['update', 'delete'] loop
            execute format('drop policy if exists %I on public.%I', 'Children ' || act || ' only own suggestions', tbl);
            execute format('create policy %I on public.%I as restrictive for %s to authenticated
                            using (child_id is null or not public.am_kid_of(child_id)
                                   or (user_id = auth.uid() and approval_status <> ''approved''))',
                           'Children ' || act || ' only own suggestions', tbl, act);
        end loop;
    end loop;
end;
$$;

-- Imported events are not asked about, so a child cannot import for a child.
drop policy if exists "Children do not import" on public.calendar_events;
create policy "Children do not import"
on public.calendar_events as restrictive for insert
to authenticated
with check (child_id is null or event_type is distinct from 'imported' or not public.am_kid_of(child_id));

do $$
declare
    act text;
begin
    foreach act in array array['insert', 'update', 'delete'] loop
        execute format('drop policy if exists %I on public.recurring_activity_exceptions', 'Children do not ' || act);
        execute format('create policy %I on public.recurring_activity_exceptions as restrictive for %s to authenticated %s (
                            not exists (select 1 from public.recurring_activities activity
                                         where activity.id = activity_id and public.am_kid_of(activity.child_id)))',
                       'Children do not ' || act, act,
                       case act when 'insert' then 'with check' else 'using' end);
    end loop;
end;
$$;

-- As in activity_decisions.sql, but children do not approve, and what they add
-- always waits for a guardian.
create or replace function public.activity_needs_approval(p_child_id uuid, p_author uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_kid_of(p_child_id, p_author) or exists (
    select 1 from public.user_children uc
    left join public.notification_preferences np on np.user_id = uc.user_id
    where uc.child_id = p_child_id and uc.user_id <> p_author
      and coalesce(np.activities_require_approval, true)
      and uc.role = 'guardian'
  );
$$;
revoke all on function public.activity_needs_approval(uuid, uuid) from public, anon, authenticated;

-- As in change_settings.sql, but only guardians approve.
create or replace function public.needs_approval(p_child uuid, p_author uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1 from public.user_children uc
         where uc.child_id = p_child
           and uc.user_id is distinct from p_author
           and uc.role = 'guardian'
           and public.wants_to_approve(uc.user_id, p_kind)
    );
$$;
revoke all on function public.needs_approval(uuid, uuid, text) from public, anon, authenticated;

-- As in change_settings.sql, but a child gets no pushes about what guardians
-- decide. To-dos, payments and messages still give one.
create or replace function public.push_muted(p_user uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select not coalesce(np.push_enabled, true)
           or (p_kind <> 'todo' and coalesce((select bool_and(link.role = 'child')
                                                from public.user_children link
                                               where link.user_id = p_user), false))
           or (p_kind = any (coalesce(np.muted, '{}')) and not public.wants_to_approve(p_user, p_kind))
      from (select 1) one
      left join public.notification_preferences np on np.user_id = p_user;
$$;
revoke all on function public.push_muted(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- To-dos
-- ---------------------------------------------------------------------------

drop policy if exists "Children delete only their own todos" on public.todos;
create policy "Children delete only their own todos"
on public.todos as restrictive for delete
to authenticated
using (child_id is null or created_by = auth.uid() or not public.am_kid_of(child_id));

-- They can start and finish what others have added, but not change what it says.
create or replace function public.keep_todo_for_child()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if old.child_id is not null
       and old.created_by is distinct from auth.uid()
       and public.am_kid_of(old.child_id) then
        new.title := old.title;
        new.notes := old.notes;
        new.start_date := old.start_date;
        new.due_date := old.due_date;
    end if;
    return new;
end;
$$;
revoke all on function public.keep_todo_for_child() from public, anon, authenticated;

drop trigger if exists keep_todo_for_child on public.todos;
create trigger keep_todo_for_child
before update on public.todos
for each row execute function public.keep_todo_for_child();

-- ---------------------------------------------------------------------------
-- Money: only what they are a part of
-- ---------------------------------------------------------------------------

drop policy if exists "Children see expenses they share" on public.expenses;
create policy "Children see expenses they share"
on public.expenses as restrictive for select
to authenticated
using (
    not public.am_kid_of(child_id)
    or payer_user_id = auth.uid()
    or coalesce(auth.uid() = any (shared_with), false)
    or coalesce(share_weights ? auth.uid()::text, false)
);

do $$
declare
    act text;
begin
    foreach act in array array['insert', 'update', 'delete'] loop
        execute format('drop policy if exists %I on public.expenses', 'Children ' || act || ' only what they paid');
        execute format('create policy %I on public.expenses as restrictive for %s to authenticated %s
                            (not public.am_kid_of(child_id) or payer_user_id = auth.uid())',
                       'Children ' || act || ' only what they paid', act,
                       case act when 'insert' then 'with check' else 'using' end);
    end loop;
end;
$$;

drop policy if exists "Children see recurring expenses they share" on public.recurring_expenses;
create policy "Children see recurring expenses they share"
on public.recurring_expenses as restrictive for select
to authenticated
using (
    not public.am_kid_of(child_id)
    or payer_user_id = auth.uid()
    or coalesce(auth.uid() = any (shared_with), false)
    or coalesce(share_weights ? auth.uid()::text, false)
);

drop policy if exists "Children see their own payments" on public.expense_settlements;
create policy "Children see their own payments"
on public.expense_settlements as restrictive for select
to authenticated
using (
    auth.uid() in (from_user_id, to_user_id)
    or (child_id is not null and not public.am_kid_of(child_id))
    or exists (select 1 from unnest(child_ids) several(id)
                where public.is_child_guardian(several.id) and not public.am_kid_of(several.id))
);

-- The first folder is the child's id. A child sees the receipts of the expenses
-- above, and can only add receipts of their own.
drop policy if exists "Children see receipts they share" on storage.objects;
create policy "Children see receipts they share"
on storage.objects as restrictive for select
to authenticated
using (
    bucket_id <> 'receipts'
    or not exists (select 1 from public.user_children link
                    where link.child_id::text = (storage.foldername(name))[1]
                      and link.user_id = auth.uid() and public.am_kid_of(link.child_id))
    or exists (select 1 from public.expenses expense where expense.receipt_url = objects.name)
);

do $$
declare
    act text;
begin
    foreach act in array array['update', 'delete'] loop
        execute format('drop policy if exists %I on storage.objects', 'Children do not ' || act || ' receipts');
        execute format('create policy %I on storage.objects as restrictive for %s to authenticated using (
                            bucket_id <> ''receipts''
                            or not exists (select 1 from public.user_children link
                                            where link.child_id::text = (storage.foldername(name))[1]
                                              and link.user_id = auth.uid() and public.am_kid_of(link.child_id)))',
                       'Children do not ' || act || ' receipts', act);
    end loop;
end;
$$;

drop policy if exists "Children do not see changed expenses" on public.change_log;
create policy "Children do not see changed expenses"
on public.change_log as restrictive for select
to authenticated
using (kind <> 'expense' or not public.am_kid_of(child_id));

commit;

notify pgrst, 'reload schema';
