-- Run this in Supabase SQL Editor.
-- Adds approval workflow for custody schedule changes between guardians.

create table if not exists public.custody_schedule_change_requests (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  requested_by uuid references auth.users(id) on delete set null,
  proposed_schedules jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists custody_schedule_change_requests_child_status_idx
  on public.custody_schedule_change_requests(child_id, status);

alter table public.custody_schedule_change_requests enable row level security;

drop policy if exists "Guardians can view custody schedule change requests" on public.custody_schedule_change_requests;
drop policy if exists "Guardians can create custody schedule change requests" on public.custody_schedule_change_requests;
drop policy if exists "Guardians can review custody schedule change requests" on public.custody_schedule_change_requests;

create policy "Guardians can view custody schedule change requests"
on public.custody_schedule_change_requests
for select
using (
  exists (
    select 1 from public.user_children
    where user_children.child_id = custody_schedule_change_requests.child_id
      and user_children.user_id = auth.uid()
  )
);

create policy "Guardians can create custody schedule change requests"
on public.custody_schedule_change_requests
for insert
with check (
  requested_by = auth.uid()
  and exists (
    select 1 from public.user_children
    where user_children.child_id = custody_schedule_change_requests.child_id
      and user_children.user_id = auth.uid()
  )
);

create policy "Guardians can review custody schedule change requests"
on public.custody_schedule_change_requests
for update
using (
  status = 'pending'
  and requested_by is distinct from auth.uid()
  and exists (
    select 1 from public.user_children
    where user_children.child_id = custody_schedule_change_requests.child_id
      and user_children.user_id = auth.uid()
  )
)
with check (
  status in ('approved', 'rejected')
  and exists (
    select 1 from public.user_children
    where user_children.child_id = custody_schedule_change_requests.child_id
      and user_children.user_id = auth.uid()
  )
);

-- A proposer can cancel their own pending proposal (the app replaces an
-- older proposal when a new one is sent, DOP-164).
drop policy if exists "Guardians can cancel their own pending proposals" on public.custody_schedule_change_requests;
create policy "Guardians can cancel their own pending proposals"
on public.custody_schedule_change_requests
for delete
using (
  status = 'pending'
  and requested_by = auth.uid()
);

-- ---------------------------------------------------------------------------
-- Approve atomically (DOP-164).
--
-- The app used to apply the proposed schedules with a loop of client-side
-- writes and only then mark the request approved. A failure halfway through
-- left the proposal pending with a half-applied schedule — users saw "the
-- calendar didn't update, I have to approve again". This function claims the
-- request and rewrites custody_schedules in one transaction: either the
-- whole new schedule lands and the proposal is consumed, or nothing changes.
-- ---------------------------------------------------------------------------

create or replace function public.approve_custody_schedule_change_request(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    caller uuid := auth.uid();
    req record;
    entry record;
    parent_color text;
    normalized_days int[];
    pattern text;
    ranges jsonb;
begin
    if caller is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;

    select *
      into req
      from public.custody_schedule_change_requests
     where id = p_request
     for update;

    if req.id is null or req.status <> 'pending' then
        return jsonb_build_object('status', 'not_found');
    end if;

    if req.requested_by = caller then
        return jsonb_build_object('status', 'not_allowed');
    end if;

    if not exists (
        select 1
          from public.user_children
         where child_id = req.child_id
           and user_id = caller
    ) then
        return jsonb_build_object('status', 'not_allowed');
    end if;

    update public.custody_schedule_change_requests
       set status = 'approved',
           reviewed_at = now()
     where id = p_request;

    for entry in
        select (kv).key::uuid as user_id, (kv).value as draft
          from jsonb_each(req.proposed_schedules) as kv
    loop
        normalized_days := coalesce(
            (
              select array_agg(distinct d::int order by d::int)
                from jsonb_array_elements_text(
                    case
                      when jsonb_typeof(entry.draft -> 'days') = 'array'
                      then entry.draft -> 'days'
                      else '[]'::jsonb
                    end
                ) as d
            ),
            '{}'::int[]
        );

        if normalized_days = '{}'::int[] then
            delete from public.custody_schedules
             where child_id = req.child_id
               and user_id = entry.user_id;
            continue;
        end if;

        pattern := case
            when entry.draft ->> 'weekPattern' in ('odd', 'even')
            then entry.draft ->> 'weekPattern'
            else 'all'
        end;

        ranges := coalesce(
            case
              when jsonb_typeof(entry.draft -> 'dayTimeRanges') = 'object'
              then entry.draft -> 'dayTimeRanges'
              else NULL
            end,
            '{}'::jsonb
        );

        select coalesce(nullif(p.color, ''), '#2E6B55')
          into parent_color
          from public.user_profiles p
         where p.user_id = entry.user_id;

        update public.custody_schedules
           set days_of_week = normalized_days,
               day_time_ranges = ranges,
               week_pattern = pattern,
               color = parent_color,
               updated_at = now()
         where child_id = req.child_id
           and user_id = entry.user_id;

        if not found then
            insert into public.custody_schedules
                (child_id, user_id, color, days_of_week, day_time_ranges, week_pattern)
            values
                (req.child_id, entry.user_id, parent_color, normalized_days, ranges, pattern);
        end if;
    end loop;

    return jsonb_build_object('status', 'approved');
end;
$$;

revoke all on function public.approve_custody_schedule_change_request(uuid) from public;
revoke all on function public.approve_custody_schedule_change_request(uuid) from anon;
grant execute on function public.approve_custody_schedule_change_request(uuid) to authenticated;

grant all on public.custody_schedule_change_requests to authenticated;
grant all on public.custody_schedule_change_requests to service_role;

-- ---------------------------------------------------------------------------
-- Push: ask the other guardians when a proposal arrives, and tell the
-- proposer when it was approved or declined (DOP-159). Best-effort: a
-- failed push must never block the proposal itself.
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_custody_schedule_change_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
    requester_name text;
begin
    select name into child_name from public.children where id = new.child_id;

    if tg_op = 'INSERT' then
        select coalesce(nullif(display_name, ''), 'A guardian')
          into requester_name
          from public.user_profiles
         where user_id = new.requested_by;

        select array_agg(user_id)
          into recipients
          from public.user_children
         where child_id = new.child_id
           and user_id <> coalesce(new.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

        perform public.send_push_to_users(
            recipients,
            'Custody schedule proposal',
            format('%s proposed a new custody schedule for %s. Open the calendar to review.',
                   requester_name, coalesce(child_name, 'your child')),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
        perform public.send_push_to_users(
            array[new.requested_by],
            case when new.status = 'approved' then 'Custody schedule approved' else 'Custody schedule declined' end,
            format('Your custody proposal for %s was %s',
                   coalesce(child_name, 'your child'), new.status),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    end if;

    return new;
exception when others then
    return new;
end;
$$;

drop trigger if exists notify_on_custody_schedule_change_request on public.custody_schedule_change_requests;
create trigger notify_on_custody_schedule_change_request
after insert or update on public.custody_schedule_change_requests
for each row execute function public.notify_on_custody_schedule_change_request();

-- ---------------------------------------------------------------------------
-- Realtime: proposals land on the other guardian's screen immediately
-- instead of only on the next mount (DOP-159).
-- ---------------------------------------------------------------------------

do $$
begin
    if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'custody_schedule_change_requests'
    ) then
        alter publication supabase_realtime add table public.custody_schedule_change_requests;
    end if;
end;
$$;

notify pgrst, 'reload schema';
