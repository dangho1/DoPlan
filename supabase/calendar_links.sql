-- DoPlan in Google Calendar, Outlook and Apple's calendar: a private link for
-- each person, which those calendars read from now and then.
--
-- * Off until somebody turns it on (`set_calendar_link()`), and gone for good when
--   they turn it off or ask for a new one.
-- * The link shows what that person sees in DoPlan and nothing else. Whoever has
--   it can read the calendar without signing in, so it cannot be guessed.
-- * The Edge Function `calendar-feed` answers the link. Only it may call
--   `get_calendar_feed()`.
--
-- Run after base_schema.sql, custody_overrides_schema.sql, child_accounts.sql and
-- the files for repeating activities, and deploy supabase/functions/calendar-feed. Idempotent.

begin;

create table if not exists public.calendar_links (
    user_id uuid primary key references auth.users(id) on delete cascade,
    token text not null unique,
    -- Repeating activities are saved as times of day, without a time zone.
    timezone text not null,
    language text not null check (language in ('sv', 'en')),
    created_at timestamptz not null default now()
);

alter table public.calendar_links enable row level security;
revoke all on public.calendar_links from anon, authenticated;
grant select on public.calendar_links to authenticated;
grant all on public.calendar_links to service_role;

drop policy if exists "People see their own calendar link" on public.calendar_links;
create policy "People see their own calendar link"
on public.calendar_links for select
to authenticated
using (user_id = auth.uid());

-- `p_action` is on, new (the old link stops working) or off. Returns the secret
-- part of the link, or null when it is off.
create or replace function public.set_calendar_link(
    p_action text,
    p_timezone text default 'Europe/Stockholm',
    p_language text default 'sv'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    secret text;
begin
    if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
    if p_action not in ('on', 'new', 'off') then
        raise exception 'unknown action' using errcode = '22023';
    end if;
    if p_action in ('new', 'off') then
        delete from public.calendar_links link where link.user_id = me;
    end if;
    if p_action = 'off' then return null; end if;

    insert into public.calendar_links as link (user_id, token, timezone, language)
    values (
        me,
        replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        left(p_timezone, 64),
        case when p_language = 'sv' then 'sv' else 'en' end
    )
    on conflict (user_id) do update
        set timezone = excluded.timezone, language = excluded.language
    returning link.token into secret;
    return secret;
end;
$$;

revoke all on function public.set_calendar_link(text, text, text) from public, anon;
grant execute on function public.set_calendar_link(text, text, text) to authenticated;

-- Everything the calendar of one person is made of, from a month ago to a year
-- ahead. Null for a link that does not exist. The same rows as the app may read.
create or replace function public.get_calendar_feed(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    with me as (
        select link.user_id, link.timezone, link.language
          from public.calendar_links link where link.token = p_token
    ), mine as (
        select child.id, child.name
          from public.children child
         where child.id in (select uc.child_id from public.user_children uc
                              join me on me.user_id = uc.user_id)
    ), activities as (
        select a.* from public.recurring_activities a
         where (a.child_id in (select id from mine)
                or (a.child_id is null and a.user_id in (select user_id from me)))
           and a.is_active
           and a.approval_status <> 'declined'
    )
    select jsonb_build_object(
        'userId', me.user_id,
        'timezone', me.timezone,
        'language', me.language,
        'children', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from mine), '[]'),
        'events', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', e.id, 'child_id', e.child_id, 'activity_name', e.activity_name,
                'start_time', e.start_time, 'end_time', e.end_time, 'location', e.location,
                'event_type', e.event_type, 'approval_status', e.approval_status))
              from public.calendar_events e
             where (e.child_id in (select id from mine) or (e.child_id is null and e.user_id = me.user_id))
               and e.approval_status <> 'declined'
               and e.activity_name is not null
               and e.end_time > now() - interval '32 days'
               and e.start_time < now() + interval '367 days'), '[]'),
        'activities', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', a.id, 'child_id', a.child_id, 'activity_name', a.activity_name,
                'days_of_week', a.days_of_week, 'recurrence', a.recurrence,
                'recurrence_start', a.recurrence_start, 'start_time', a.start_time,
                'end_time', a.end_time, 'location', a.location, 'approval_status', a.approval_status))
              from activities a), '[]'),
        'exceptions', coalesce((
            select jsonb_agg(jsonb_build_object(
                'activity_id', x.activity_id, 'occurrence_date', x.occurrence_date,
                'is_cancelled', x.is_cancelled, 'activity_name', x.activity_name,
                'start_time', x.start_time, 'end_time', x.end_time))
              from public.recurring_activity_exceptions x
             where x.activity_id in (select id from activities)
               and x.occurrence_date > current_date - 33), '[]'),
        'schedules', coalesce((
            select jsonb_agg(jsonb_build_object(
                'child_id', s.child_id, 'user_id', s.user_id, 'days_of_week', s.days_of_week,
                'day_time_ranges', s.day_time_ranges, 'week_pattern', s.week_pattern))
              from public.custody_schedules s where s.child_id in (select id from mine)), '[]'),
        'overrides', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', o.id, 'child_id', o.child_id, 'date', o.date,
                'assigned_user_id', o.assigned_user_id, 'assigned_label', o.assigned_label,
                'start_time', o.start_time, 'end_time', o.end_time, 'note', null))
              from public.custody_overrides o
             where o.child_id in (select id from mine)
               and o.date > current_date - 34), '[]'),
        -- Who "the other parent" in a schedule is, once they have joined.
        'guardians', coalesce((
            select jsonb_agg(jsonb_build_object(
                'child_id', uc.child_id, 'user_id', uc.user_id,
                'role', to_jsonb(uc) ->> 'role'))
              from public.user_children uc
             where uc.child_id in (select id from mine)), '[]'),
        -- Names only: no addresses in a link that opens without signing in.
        'people', coalesce((
            select jsonb_agg(jsonb_build_object(
                'user_id', p.user_id, 'first_name', p.first_name,
                'last_name', p.last_name, 'display_name', p.display_name))
              from public.user_profiles p
             where p.user_id in (select uc.user_id from public.user_children uc
                                  where uc.child_id in (select id from mine))), '[]')
    )
    from me;
$$;

revoke all on function public.get_calendar_feed(text) from public, anon, authenticated;
grant execute on function public.get_calendar_feed(text) to service_role;

commit;

notify pgrst, 'reload schema';
