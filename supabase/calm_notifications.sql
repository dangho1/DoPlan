-- Calm notices: what the other parent does arrives once a day
-- ===========================================================
-- Whoever finds each notice from the other parent hard to get can choose a time
-- of day (`notification_preferences.calm_at`). What comes from somebody who
-- shares a child with them then waits, and arrives as one neutral notice that
-- says how much there is, and not from whom or what.
--
-- Not kept waiting:
--   * what is about today or tomorrow: a day, an activity, a to-do, a new
--     schedule, or a message with a word such as "sick", "today" or "hospital"
--   * what comes from anybody else, a child with an account of its own included
--
-- Only when each notice arrives changes. In the app everything shows at once.
--
-- Replaces send_translated_push(). Run after push_language.sql, push_answers.sql,
-- care_requests.sql, change_settings.sql and child_accounts.sql, and again after
-- re-running either of the first two. Idempotent. Needs pg_cron, as
-- custody_request_reminders.sql does.

begin;

create extension if not exists pg_cron;

alter table public.notification_preferences
    -- On the clock of whoever chose it. Null: each notice at once.
    add column if not exists calm_at time,
    add column if not exists calm_timezone text;

-- What waits. Not what it said: only what is needed to count it.
create table if not exists public.calm_pushes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    is_message boolean not null,
    conversation_id uuid references public.conversations(id) on delete cascade,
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
     where t.user_id = any (target_user_ids);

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

-- Whether a notice is about today or tomorrow. Most of them do not say which day
-- they are about, so what was just saved is looked up: rows this very
-- transaction wrote have its number in xmin.
create or replace function public.push_is_soon(
    p_sender uuid,
    p_user uuid,
    p_data jsonb,
    p_text text,
    p_today date
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
    tomorrow date := p_today + 1;
    this_one xid := pg_current_xact_id()::xid;
begin
    if p_data ->> 'date' ~ '^\d{4}-\d\d-\d\d'
       and left(p_data ->> 'date', 10)::date between p_today and tomorrow then
        return true;
    end if;
    -- A time with a zone. Within a day of it, whatever the zone.
    if p_data ->> 'start' ~ '^\d{4}-\d\d-\d\d[T ]\d\d:'
       and (p_data ->> 'start')::timestamptz between now() - interval '3 hours' and now() + interval '36 hours' then
        return true;
    end if;
    -- Better one notice too many than a sick child that nobody hears of.
    if p_data ->> 'target' = 'chat' and p_text ~* ('\m(akut\w*|brådskande|bråttom|olyck\w*|sjukhus\w*|ambulans\w*'
        || '|112|sjuk|sjuka|kräk\w*|spy\w*|feber|skadad|skadat|idag|i dag|ikväll|i kväll|inatt|i natt|imorgon|i morgon|imorn|ring mig'
        || '|urgent\w*|emergency|accident|hospital\w*|ambulance|911|sick|ill|vomit\w*|fever|injured'
        || '|today|tonight|tomorrow|call me)\M') then
        return true;
    end if;
    if p_sender is null then
        return false;
    end if;

    return exists (
        select 1 from public.custody_override_requests r
          join public.user_children uc on uc.child_id = r.child_id and uc.user_id = p_user
         where r.xmin = this_one
           and p_sender in (r.requested_by, r.reviewed_by)
           and r.date between p_today and tomorrow
    ) or exists (
        select 1 from public.custody_overrides o
          join public.user_children uc on uc.child_id = o.child_id and uc.user_id = p_user
         where o.xmin = this_one and o.date between p_today and tomorrow
    ) or exists (
        -- Said yes to, or nobody had to: it applies from now on.
        select 1 from public.custody_schedule_change_requests s
          join public.user_children uc on uc.child_id = s.child_id and uc.user_id = p_user
         where s.xmin = this_one and s.status = 'approved'
    ) or exists (
        select 1 from public.todos t
         where t.xmin = this_one and t.created_by = p_sender
           and p_data ->> 'target' = 'todos'
           and t.due_date between p_today and tomorrow
    ) or exists (
        select 1 from public.care_requests c, jsonb_array_elements(c.days) day
         where c.xmin = this_one
           and c.conversation_id::text = p_data ->> 'conversationId'
           and (day ->> 'date')::date between p_today and tomorrow
    );
end;
$$;
revoke all on function public.push_is_soon(uuid, uuid, jsonb, text, date) from public, anon, authenticated;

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
begin
    if target_user_ids is null or array_length(target_user_ids, 1) is null then
        return;
    end if;

    at_once := target_user_ids;
    for person in
        select np.user_id, np.calm_timezone
          from public.notification_preferences np
         where np.user_id = any (target_user_ids)
           and np.calm_at is not null
           and (sender is null or exists (
               select 1
                 from public.user_children mine
                 join public.user_children theirs on theirs.child_id = mine.child_id
                where mine.user_id = np.user_id and mine.role = 'guardian'
                  and theirs.user_id = sender and theirs.role = 'guardian'
           ))
    loop
        -- If it cannot be told, or not be kept, it arrives at once.
        begin
            waits := not public.push_is_soon(sender, person.user_id, push_data, body_en,
                                             public.calm_clock(person.calm_timezone)::date);
            if waits then
                insert into public.calm_pushes (user_id, is_message, conversation_id)
                values (person.user_id, coalesce(push_data ->> 'target' = 'chat', false),
                        (push_data ->> 'conversationId')::uuid);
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
    messages integer;
    others integer;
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
            returning p.is_message
        )
        select count(*) filter (where is_message), count(*) filter (where not is_message)
          into messages, others from taken;
        if messages + others = 0 or not person.wants then
            continue;
        end if;

        begin
            perform public.push_now(
                array[person.user_id],
                'Today''s notices',
                concat_ws(' · ',
                    case when messages = 1 then '1 message' when messages > 1 then messages || ' messages' end,
                    case when others = 1 then '1 update' when others > 1 then others || ' updates' end)
                    || '. Look when it suits you.',
                'Dagens notiser',
                concat_ws(' · ',
                    case when messages = 1 then '1 meddelande' when messages > 1 then messages || ' meddelanden' end,
                    case when others = 1 then '1 nyhet' when others > 1 then others || ' nyheter' end)
                    || '. Titta när det passar dig.',
                jsonb_build_object('target', case when others = 0 then 'chat' else 'home' end)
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
