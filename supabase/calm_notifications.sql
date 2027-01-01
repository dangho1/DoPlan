-- Calm notices: what others do arrives once a day
-- ===============================================
-- Whoever gets too many notices can choose a time of day
-- (`notification_preferences.calm_at`). What others add, change and ask then
-- waits, and arrives as one neutral notice that says how much there is, and not
-- from whom or what. For everybody, however they live and with or without
-- children.
--
-- Not kept waiting:
--   * messages in the chat, where something can be urgent
--   * invitations to share a child, which the other one often waits for
--   * what is about today, and about tomorrow when the notice of today has gone
--     already, as the next one would be too late: a day, an activity, a to-do or
--     a shared list. A new schedule too, as it applies from now on
--
-- Only when each notice arrives changes. In the app everything shows at once.
--
-- Replaces send_translated_push(). Run after push_language.sql, push_answers.sql,
-- and again after re-running either of them. Idempotent. Needs pg_cron, as
-- custody_request_reminders.sql does.

begin;

create extension if not exists pg_cron;

alter table public.notification_preferences
    -- On the clock of whoever chose it. Null: each notice at once.
    add column if not exists calm_at time,
    add column if not exists calm_timezone text;

-- What waits. Not what it said: it is only counted.
create table if not exists public.calm_pushes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    created_at timestamptz not null default now()
);
create index if not exists calm_pushes_user_idx on public.calm_pushes (user_id, created_at);

alter table public.calm_pushes enable row level security;
revoke all on public.calm_pushes from anon, authenticated;
-- The app takes away what has been read there.
grant select, delete on public.calm_pushes to authenticated;
grant all on public.calm_pushes to service_role;

drop policy if exists "People see what waits for them" on public.calm_pushes;
create policy "People see what waits for them"
on public.calm_pushes for select
to authenticated
using (user_id = auth.uid());

drop policy if exists "People take away what they have read" on public.calm_pushes;
create policy "People take away what they have read"
on public.calm_pushes for delete
to authenticated
using (user_id = auth.uid());

-- The time on their clock. A name the database does not know is no reason to
-- lose a notice.
create or replace function public.calm_clock(p_zone text)
returns timestamp
language plpgsql
stable
set search_path = ''
as $$
begin
    return now() at time zone coalesce(p_zone, 'Europe/Stockholm');
exception when others then
    return now() at time zone 'Europe/Stockholm';
end;
$$;
revoke all on function public.calm_clock(text) from public, anon, authenticated;

-- Sends at once.
create or replace function public.push_now(
    target_user_ids uuid[],
    title_en text,
    body_en text,
    title_sv text,
    body_sv text,
    push_data jsonb
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    payload jsonb;
begin
    select jsonb_agg(
               jsonb_build_object(
                   'to', t.token,
                   'title', case when t.language = 'sv' then title_sv else title_en end,
                   'body', case when t.language = 'sv' then body_sv else body_en end,
                   'data', push_data,
                   'sound', 'default',
                   'channelId', 'default'
               )
               -- Which buttons it has when it is held down.
               || case when push_data ? 'category'
                       then jsonb_build_object('categoryId', push_data ->> 'category')
                       else '{}'::jsonb end
           )
      into payload
      from public.push_tokens t
     where t.user_id = any (target_user_ids)
       -- Switched off in the app, also if another phone still has its token.
       and not exists (select 1 from public.notification_preferences np
                        where np.user_id = t.user_id and np.push_enabled = false);

    if payload is null then
        return;
    end if;

    perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := payload,
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Accept', 'application/json'
        )
    );
end;
$$;
revoke all on function public.push_now(uuid[], text, text, text, text, jsonb)
    from public, anon, authenticated;

-- Whether a notice is about something before the next calm one: until the day
-- p_until, on the clock p_clock. Most of them do not say which day they are about, so what was just saved is looked up: rows this very
-- transaction wrote have its number in xmin.
drop function if exists public.push_is_soon(uuid, uuid, jsonb, date);
create or replace function public.push_is_soon(
    p_sender uuid,
    p_user uuid,
    p_data jsonb,
    p_clock timestamp,
    p_until date
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
    p_today date := p_clock::date;
    this_one xid := pg_current_xact_id()::xid;
    is_soon boolean;
begin
    if p_data ->> 'date' ~ '^\d{4}-\d\d-\d\d'
       and left(p_data ->> 'date', 10)::date between p_today and p_until then
        return true;
    end if;
    -- A time with a zone, moved to the clock of whoever gets the notice.
    if p_data ->> 'start' ~ '^\d{4}-\d\d-\d\d[T ]\d\d:'
       and p_clock + ((p_data ->> 'start')::timestamptz - now()) >= p_clock - interval '3 hours'
       and (p_clock + ((p_data ->> 'start')::timestamptz - now()))::date <= p_until then
        return true;
    end if;
    if p_sender is null then
        return false;
    end if;

    -- Shared lists came with chat_polls_lists.sql, which may not have been run.
    if p_data ->> 'target' = 'todos' and to_regclass('public.shared_list_members') is not null then
        execute 'select exists (
            select 1 from public.shared_list_members m
              join public.shared_lists l on l.id = m.list_id
             where m.xmin = $1 and m.user_id = $2 and l.due_date between $3 and $4)'
           into is_soon using this_one, p_user, p_today, p_until;
        if is_soon then
            return true;
        end if;
    end if;

    return exists (
        select 1 from public.custody_override_requests r
          join public.user_children uc on uc.child_id = r.child_id and uc.user_id = p_user
         where r.xmin = this_one
           and p_sender in (r.requested_by, r.reviewed_by)
           and r.date between p_today and p_until
    ) or exists (
        select 1 from public.custody_overrides o
          join public.user_children uc on uc.child_id = o.child_id and uc.user_id = p_user
         where o.xmin = this_one and o.date between p_today and p_until
    ) or exists (
        -- Said yes to, or nobody had to: it applies from now on.
        select 1 from public.custody_schedule_change_requests s
          join public.user_children uc on uc.child_id = s.child_id and uc.user_id = p_user
         where s.xmin = this_one and s.status = 'approved'
    ) or exists (
        select 1 from public.todos t
         where t.xmin = this_one and t.created_by = p_sender
           and p_data ->> 'target' = 'todos'
           and t.due_date between p_today and p_until
    );
end;
$$;
revoke all on function public.push_is_soon(uuid, uuid, jsonb, timestamp, date) from public, anon, authenticated;

create or replace function public.send_translated_push(
    target_user_ids uuid[],
    title_en text,
    body_en text,
    title_sv text,
    body_sv text,
    push_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    -- Nobody when it is a job that reminds about what is still unanswered.
    sender uuid := auth.uid();
    at_once uuid[];
    person record;
    waits boolean;
    clock timestamp;
begin
    if target_user_ids is null or array_length(target_user_ids, 1) is null then
        return;
    end if;

    at_once := target_user_ids;
    for person in
        select np.user_id, np.calm_at, np.calm_timezone
          from public.notification_preferences np
         where np.user_id = any (target_user_ids)
           and np.calm_at is not null
           and coalesce(push_data ->> 'target', '') not in ('chat', 'home')
    loop
        -- If it cannot be told, or not be kept, it arrives at once.
        begin
            clock := public.calm_clock(person.calm_timezone);
            -- What is about tomorrow can wait for the notice of today, if it has
            -- not gone yet.
            waits := not public.push_is_soon(sender, person.user_id, push_data, clock,
                clock::date + case when clock::time < person.calm_at then 0 else 1 end);
            if waits then
                insert into public.calm_pushes (user_id) values (person.user_id);
                at_once := array_remove(at_once, person.user_id);
            end if;
        exception when others then
            raise warning 'calm notices: %', sqlerrm;
        end;
    end loop;

    perform public.push_now(at_once, title_en, body_en, title_sv, body_sv, push_data);
exception
    when others then
        -- Never roll back the message/expense/invite because a push failed.
        raise warning 'DOP-92: push notification failed: %', sqlerrm;
end;
$$;

-- Only the database's own triggers and jobs send pushes; the app never does.
revoke all on function public.send_translated_push(uuid[], text, text, text, text, jsonb)
    from public, anon, authenticated;

-- What has waited until the time of day somebody chose, as one notice. All of it
-- when they do not want it to wait any more.
create or replace function public.send_calm_pushes()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    person record;
    news integer;
begin
    for person in
        select waiting.user_id, np.calm_at, coalesce(np.push_enabled, true) as wants,
               public.calm_clock(np.calm_timezone) as clock
          from (select distinct user_id from public.calm_pushes) waiting
          left join public.notification_preferences np on np.user_id = waiting.user_id
    loop
        with taken as (
            delete from public.calm_pushes p
             where p.user_id = person.user_id
               and (person.calm_at is null
                    -- Older than the last time the clock showed the chosen time.
                    or now() - p.created_at >= person.clock - (
                        person.clock::date + person.calm_at
                        - case when person.clock::time < person.calm_at then interval '1 day' else interval '0' end
                    ))
            returning p.id
        )
        select count(*) into news from taken;
        if news = 0 or not person.wants then
            continue;
        end if;

        begin
            perform public.push_now(
                array[person.user_id],
                'Today''s notices',
                case when news = 1 then '1 update' else news || ' updates' end || '. Look when it suits you.',
                'Dagens notiser',
                case when news = 1 then '1 nyhet' else news || ' nyheter' end || '. Titta när det passar dig.',
                jsonb_build_object('target', 'home')
            );
        exception when others then
            raise warning 'calm notices: %', sqlerrm;
        end;
    end loop;
end;
$$;
revoke all on function public.send_calm_pushes() from public, anon, authenticated;

-- The same name replaces the job rather than adding another.
select cron.schedule('send-calm-pushes', '*/5 * * * *', $$select public.send_calm_pushes()$$);

commit;

notify pgrst, 'reload schema';
