-- DOP-139: changing who has the child on one day needs the other guardian's
-- approval.
--
-- Until now a guardian could write a one-off `custody_overrides` row directly
-- ("I have her on Thursday although it is Andy's day") and the other guardian
-- only got a push afterwards. Now a day change is a *request*:
--
--   1. The guardian inserts a row in `custody_override_requests` (pending).
--   2. The other guardian approves or rejects it from the calendar.
--   3. On approval a trigger applies it to `custody_overrides` (or deletes the
--      override when the request is a removal), so every reader of
--      `custody_overrides` (calendar, Today, push) keeps working unchanged.
--
-- A child with a single guardian has nobody to ask: that guardian may still
-- write `custody_overrides` directly. As soon as a second guardian is linked,
-- the direct write policies below close, so approval cannot be bypassed by
-- calling the API instead of using the app.
--
-- Run after supabase/custody_overrides_schema.sql and (for push)
-- supabase/push_notifications.sql. Idempotent.

-- ---------------------------------------------------------------------------
-- Helper: how many guardians does this child have? (caller must be one)
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER so the answer does not depend on which `user_children`
-- rows the caller's RLS lets them see; returns 0 for non-guardians.

create or replace function public.child_guardian_count(target_child uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select case
        when exists (
            select 1 from public.user_children
             where child_id = target_child
               and user_id = auth.uid()
        )
        then (
            select count(*)::integer from public.user_children
             where child_id = target_child
        )
        else 0
    end;
$$;

revoke all on function public.child_guardian_count(uuid) from public, anon;
grant execute on function public.child_guardian_count(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------------

create table if not exists public.custody_override_requests (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete cascade,
    date date not null,
    -- true: ask to remove the existing override for that date.
    is_removal boolean not null default false,
    -- Same shape as custody_overrides.
    assigned_user_id uuid references auth.users(id) on delete set null,
    assigned_label text,
    start_time text,
    end_time text,
    note text,
    requested_by uuid references auth.users(id) on delete set null,
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now(),
    reviewed_by uuid references auth.users(id) on delete set null,
    reviewed_at timestamptz
);

create index if not exists custody_override_requests_child_status_idx
    on public.custody_override_requests (child_id, status);

-- One open request per child and day, so two proposals can't contradict each
-- other. A requester replaces their own by cancelling it first.
create unique index if not exists custody_override_requests_pending_key
    on public.custody_override_requests (child_id, date)
    where status = 'pending';

alter table public.custody_override_requests enable row level security;

revoke all on public.custody_override_requests from anon;
grant select, insert, update, delete on public.custody_override_requests to authenticated;
grant all on public.custody_override_requests to service_role;

drop policy if exists "Guardians view custody override requests" on public.custody_override_requests;
drop policy if exists "Guardians create custody override requests" on public.custody_override_requests;
drop policy if exists "Other guardian reviews custody override requests" on public.custody_override_requests;
drop policy if exists "Requester cancels own pending custody override request" on public.custody_override_requests;

create policy "Guardians view custody override requests"
on public.custody_override_requests
for select
to authenticated
using (public.child_guardian_count(child_id) > 0);

create policy "Guardians create custody override requests"
on public.custody_override_requests
for insert
to authenticated
with check (
    requested_by = auth.uid()
    and status = 'pending'
    and public.child_guardian_count(child_id) > 0
);

-- Only a guardian other than the requester may decide, and only while pending.
create policy "Other guardian reviews custody override requests"
on public.custody_override_requests
for update
to authenticated
using (
    status = 'pending'
    and requested_by is distinct from auth.uid()
    and public.child_guardian_count(child_id) > 0
)
with check (
    status in ('approved', 'rejected')
    and public.child_guardian_count(child_id) > 0
);

create policy "Requester cancels own pending custody override request"
on public.custody_override_requests
for delete
to authenticated
using (
    status = 'pending'
    and requested_by = auth.uid()
);

-- A reviewer may only change the outcome: never the proposal they are judging.
create or replace function public.guard_custody_override_request_update()
returns trigger
language plpgsql
as $$
begin
    new.child_id := old.child_id;
    new.date := old.date;
    new.is_removal := old.is_removal;
    new.assigned_user_id := old.assigned_user_id;
    new.assigned_label := old.assigned_label;
    new.start_time := old.start_time;
    new.end_time := old.end_time;
    new.note := old.note;
    new.requested_by := old.requested_by;
    new.created_at := old.created_at;

    if new.status is distinct from old.status then
        new.reviewed_by := auth.uid();
        new.reviewed_at := now();
    else
        new.reviewed_by := old.reviewed_by;
        new.reviewed_at := old.reviewed_at;
    end if;

    return new;
end;
$$;

drop trigger if exists guard_custody_override_request_update on public.custody_override_requests;
create trigger guard_custody_override_request_update
before update on public.custody_override_requests
for each row execute function public.guard_custody_override_request_update();

-- Approval applies the proposal. SECURITY DEFINER because the direct write
-- policies on custody_overrides are closed once a second guardian exists.
create or replace function public.apply_custody_override_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if old.status = 'pending' and new.status = 'approved' then
        if new.is_removal then
            delete from public.custody_overrides
             where child_id = new.child_id
               and date = new.date;
        else
            insert into public.custody_overrides (
                child_id, date, assigned_user_id, assigned_label,
                start_time, end_time, note, created_by
            )
            values (
                new.child_id, new.date, new.assigned_user_id, new.assigned_label,
                new.start_time, new.end_time, new.note, new.requested_by
            )
            on conflict (child_id, date) do update
                set assigned_user_id = excluded.assigned_user_id,
                    assigned_label = excluded.assigned_label,
                    start_time = excluded.start_time,
                    end_time = excluded.end_time,
                    note = excluded.note,
                    created_by = excluded.created_by;
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists apply_custody_override_request on public.custody_override_requests;
create trigger apply_custody_override_request
after update on public.custody_override_requests
for each row execute function public.apply_custody_override_request();

-- ---------------------------------------------------------------------------
-- Close the direct-write path once a child has more than one guardian
-- ---------------------------------------------------------------------------

drop policy if exists "Guardians can create custody overrides" on public.custody_overrides;
drop policy if exists "Guardians can update custody overrides" on public.custody_overrides;
drop policy if exists "Guardians can delete custody overrides" on public.custody_overrides;

create policy "Guardians can create custody overrides"
on public.custody_overrides
for insert
with check (
    created_by = auth.uid()
    and public.child_guardian_count(child_id) = 1
);

create policy "Guardians can update custody overrides"
on public.custody_overrides
for update
using (public.child_guardian_count(child_id) = 1)
with check (public.child_guardian_count(child_id) = 1);

create policy "Guardians can delete custody overrides"
on public.custody_overrides
for delete
using (public.child_guardian_count(child_id) = 1);

-- ---------------------------------------------------------------------------
-- Push: ask the other guardian, tell the requester when it was declined.
-- Best-effort: a failed push must never block the request itself. Approval
-- already notifies the requester through notify_on_custody_change on
-- custody_overrides (supabase/push_notifications.sql).
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_custody_override_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
begin
    select name into child_name from public.children where id = new.child_id;

    if tg_op = 'INSERT' then
        select array_agg(user_id)
          into recipients
          from public.user_children
         where child_id = new.child_id
           and user_id <> coalesce(new.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

        perform public.send_push_to_users(
            recipients,
            'Day change request',
            format('A change for %s on %s needs your approval',
                   coalesce(child_name, 'your child'), to_char(new.date, 'DD Mon')),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    elsif old.status = 'pending'
          and (new.status = 'rejected' or (new.status = 'approved' and new.is_removal)) then
        perform public.send_push_to_users(
            array[new.requested_by],
            case when new.status = 'rejected' then 'Day change declined' else 'Day change approved' end,
            format('Your request for %s on %s was %s',
                   coalesce(child_name, 'your child'), to_char(new.date, 'DD Mon'), new.status),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    end if;

    return new;
exception when others then
    return new;
end;
$$;

drop trigger if exists notify_on_custody_override_request on public.custody_override_requests;
create trigger notify_on_custody_override_request
after insert or update on public.custody_override_requests
for each row execute function public.notify_on_custody_override_request();

-- ---------------------------------------------------------------------------
-- Realtime: a request appears on the other guardian's calendar immediately.
-- ---------------------------------------------------------------------------

do $$
begin
    if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'custody_override_requests'
    ) then
        alter publication supabase_realtime add table public.custody_override_requests;
    end if;
end;
$$;

notify pgrst, 'reload schema';
