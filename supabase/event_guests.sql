-- Guests to something in the calendar, such as a birthday party, who answer on a
-- web page without having DoPlan (docs/guest-page.html).
--
-- * `invite_guests()` makes one link for an event. It can be closed again.
-- * Whoever has the link sees what the event is called, when and where it is, and
--   their own answer. Never the notes, other guests or anything else. There is no
--   way to list links, and a link cannot be guessed.
-- * `answer_guest_invite()` saves who comes. Allergies are optional and about
--   somebody's health: they are only for those who arrange it, are never in a
--   notice, go away when somebody cannot come, and everything is deleted 30 days
--   after the event.
-- * The guardians of the child, or whoever the event belongs to, read the answers.
--   Not the child's own account.
--
-- PUBLISH docs/guest-page.html BEFORE RUNNING THIS: the app shows the button as
-- soon as this has been run, and the link leads to that page.
--
-- Run after base_schema.sql, activity_approvals.sql, push_language.sql and
-- child_accounts.sql. Needs pg_cron, as custody_request_reminders.sql does. Idempotent.

begin;

create extension if not exists pg_cron;

create table if not exists public.event_invites (
    id uuid primary key default gen_random_uuid(),
    event_id uuid not null unique references public.calendar_events(id) on delete cascade,
    created_by uuid references auth.users(id) on delete set null,
    token text not null unique,
    -- The page shows the time where the event is, and not where the guest is.
    timezone text not null,
    answer_by date,
    closed_at timestamptz,
    created_at timestamptz not null default now()
);

create table if not exists public.event_answers (
    id uuid primary key default gen_random_uuid(),
    invite_id uuid not null references public.event_invites(id) on delete cascade,
    -- Made by the guest's own browser, so that only they can change the answer.
    secret text not null,
    coming boolean not null,
    -- [{"name": "Oliver", "allergy": "nuts"}]: brothers and sisters in one answer.
    guests jsonb not null,
    -- How many times it has been changed, as that sends notices.
    changes integer not null default 0,
    created_at timestamptz not null default now(),
    unique (invite_id, secret)
);

alter table public.event_invites enable row level security;
alter table public.event_answers enable row level security;

revoke all on public.event_invites from anon, authenticated;
revoke all on public.event_answers from anon, authenticated;
grant select, update (answer_by, closed_at) on public.event_invites to authenticated;
grant select (id, invite_id, coming, guests, created_at), delete on public.event_answers to authenticated;

-- Whoever arranges it: the guardians of the child, or the one it belongs to.
create or replace function public.can_invite_to_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1 from public.calendar_events e
         where e.id = p_event
           and case when e.child_id is null then e.user_id = auth.uid()
                    else public.is_child_guardian(e.child_id) and not public.am_kid_of(e.child_id) end
    );
$$;
revoke all on function public.can_invite_to_event(uuid) from public, anon;
grant execute on function public.can_invite_to_event(uuid) to authenticated;

drop policy if exists "Hosts read their invites" on public.event_invites;
create policy "Hosts read their invites"
on public.event_invites for select to authenticated
using (public.can_invite_to_event(event_id));

drop policy if exists "Hosts change their invites" on public.event_invites;
create policy "Hosts change their invites"
on public.event_invites for update to authenticated
using (public.can_invite_to_event(event_id))
with check (public.can_invite_to_event(event_id));

-- The invites somebody cannot read are not found here either.
drop policy if exists "Hosts read the answers" on public.event_answers;
create policy "Hosts read the answers"
on public.event_answers for select to authenticated
using (exists (select 1 from public.event_invites i where i.id = invite_id));

drop policy if exists "Hosts remove answers" on public.event_answers;
create policy "Hosts remove answers"
on public.event_answers for delete to authenticated
using (exists (select 1 from public.event_invites i where i.id = invite_id));

-- The link of an event, made the first time and opened again if it was closed.
create or replace function public.invite_guests(p_event uuid, p_timezone text, p_answer_by date default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    zone text := 'Europe/Stockholm';
    link text;
begin
    if auth.uid() is null or not public.can_invite_to_event(p_event) then
        raise exception 'not your event to invite to' using errcode = '42501';
    end if;
    if exists (select 1 from pg_timezone_names z where z.name = p_timezone) then
        zone := p_timezone;
    end if;
    insert into public.event_invites as saved (event_id, created_by, token, timezone, answer_by)
    values (
        p_event, auth.uid(),
        left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 24),
        zone, p_answer_by
    )
    on conflict (event_id) do update set closed_at = null
    returning saved.token into link;
    return link;
end;
$$;
revoke all on function public.invite_guests(uuid, text, date) from public, anon;
grant execute on function public.invite_guests(uuid, text, date) to authenticated;

-- What the page shows. Null when there is no such link.
create or replace function public.get_guest_invite(p_token text, p_secret text default null)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select case
        when i.closed_at is not null then jsonb_build_object('state', 'closed')
        else jsonb_build_object(
            'state', case
                when starts_with(coalesce(e.event_type, ''), 'cancelled_')
                     or e.approval_status = 'declined' then 'cancelled'
                when e.end_time < now() then 'past'
                else 'open' end,
            'title', e.activity_name,
            'start', e.start_time,
            'end', e.end_time,
            'location', e.location,
            'timezone', i.timezone,
            'answerBy', i.answer_by,
            'answer', (select jsonb_build_object('coming', a.coming, 'guests', a.guests)
                         from public.event_answers a
                        where a.invite_id = i.id and a.secret = p_secret)
        ) end
      from public.event_invites i
      join public.calendar_events e on e.id = i.event_id
     where i.token = p_token;
$$;
revoke all on function public.get_guest_invite(text, text) from public;
grant execute on function public.get_guest_invite(text, text) to anon, authenticated;

create or replace function public.answer_guest_invite(
    p_token text,
    p_secret text,
    p_coming boolean,
    p_guests jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    invite public.event_invites;
    event public.calendar_events;
    before public.event_answers;
    clean jsonb;
    names text;
begin
    -- One at a time for a link, so that the limit below holds.
    select * into invite from public.event_invites i where i.token = p_token for update;
    select * into event from public.calendar_events e where e.id = invite.event_id;
    if event.id is null or public.get_guest_invite(p_token) ->> 'state' <> 'open' then
        raise exception 'not open for answers' using errcode = 'P0001';
    end if;
    if p_coming is null or p_secret is null or length(p_secret) not between 16 and 64
       or jsonb_typeof(p_guests) is distinct from 'array' then
        raise exception 'not an answer' using errcode = '22023';
    end if;

    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'name', guest.name,
               'allergy', case when p_coming then guest.allergy end)) order by guest.place),
           string_agg(guest.name, ', ' order by guest.place)
      into clean, names
      from (select left(trim(regexp_replace(value ->> 'name', '\s+', ' ', 'g')), 40) as name,
                   nullif(left(trim(regexp_replace(value ->> 'allergy', '\s+', ' ', 'g')), 120), '') as allergy,
                   ordinality as place
              from jsonb_array_elements(p_guests) with ordinality
             limit 10) as guest
     where guest.name <> '';
    if clean is null then
        raise exception 'nobody to answer for' using errcode = '22023';
    end if;

    select * into before from public.event_answers a
     where a.invite_id = invite.id and a.secret = p_secret;
    if before.id is null then
        if (select count(*) from public.event_answers a where a.invite_id = invite.id) >= 200 then
            raise exception 'too many answers' using errcode = 'P0001';
        end if;
        insert into public.event_answers (invite_id, secret, coming, guests)
        values (invite.id, p_secret, p_coming, clean);
    elsif before.changes >= 30 then
        raise exception 'changed too many times' using errcode = 'P0001';
    else
        update public.event_answers a
           set coming = p_coming, guests = clean, changes = a.changes + 1
         where a.id = before.id;
    end if;

    -- A corrected name or allergy is not news. The notice never says anything
    -- about allergies.
    if before.id is null or before.coming <> p_coming then
        perform public.send_translated_push(
            case when event.child_id is null then array[event.user_id]
                 else (select array_agg(distinct uc.user_id) from public.user_children uc
                        where uc.child_id = event.child_id and uc.role is distinct from 'child') end,
            names || case when p_coming then ': coming' else ': can''t come' end,
            coalesce(event.activity_name, ''),
            names || case when p_coming then ': kommer' else ': kan inte' end,
            coalesce(event.activity_name, ''),
            jsonb_build_object('target', 'guests', 'eventId', event.id, 'start', event.start_time)
        );
    end if;
    return public.get_guest_invite(p_token, p_secret);
end;
$$;
revoke all on function public.answer_guest_invite(text, text, boolean, jsonb) from public;
grant execute on function public.answer_guest_invite(text, text, boolean, jsonb) to anon, authenticated;

-- Names and allergies of other people's children are not kept longer than needed.
create or replace function public.forget_guests()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
    delete from public.event_invites i
     using public.calendar_events e
     where e.id = i.event_id and e.end_time < now() - interval '30 days';
$$;
revoke all on function public.forget_guests() from public, anon, authenticated;

select cron.schedule('forget-guests', '20 3 * * *', $$select public.forget_guests()$$);

commit;

notify pgrst, 'reload schema';
