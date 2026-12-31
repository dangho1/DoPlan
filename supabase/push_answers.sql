-- Answer a request about a day straight from the notice.
--
-- Whoever is asked to approve a change of responsibility sees in the notice who
-- the child will be with, which days, the times and any note, and gets the
-- buttons Approve and Decline when it is held down. A request that a line cannot
-- describe (different days or people, or a change taken away) looks as before and
-- has no buttons: it is answered in the app.
--
-- The buttons need a version of the app that knows them. An older one shows the
-- same notice without them.
--
-- Replaces send_translated_push() and notify_on_custody_override_request().
-- Run after push_language.sql, custody_request_groups.sql, change_settings.sql
-- and child_accounts.sql, and again after re-running one of the first two.
-- Idempotent. No new tables, so there is nothing to protect with RLS: both
-- functions are only called by the database itself.

begin;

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
    payload jsonb;
begin
    if target_user_ids is null or array_length(target_user_ids, 1) is null then
        return;
    end if;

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
exception
    when others then
        -- Never roll back the message/expense/invite because a push failed.
        raise warning 'DOP-92: push notification failed: %', sqlerrm;
end;
$$;

-- Only the database's own triggers and jobs send pushes; the app never does.
revoke all on function public.send_translated_push(uuid[], text, text, text, text, jsonb)
    from public, anon, authenticated;

create or replace function public.notify_on_custody_override_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    person record;
    reviewer text;
    asker text;
    who_en text;
    who_sv text;
    times_text text;
begin
    if tg_op = 'UPDATE' then
        if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
            return new;
        end if;
        -- It applied at once, and notify_on_custody_change tells the others. Only
        -- a removal is not a row there.
        if new.requested_by = new.reviewed_by and not new.is_removal then
            return new;
        end if;
    elsif not exists (select 1 from public.custody_override_requests r
                       where r.id = new.id and r.status = 'pending') then
        return new;
    end if;

    -- After-row triggers run when the whole statement is done, so every row of
    -- the request is there. Only the first one sends.
    if exists (
        select 1 from public.custody_override_requests r
         where r.requested_by is not distinct from new.requested_by
           and r.created_at = new.created_at
           and r.status = new.status
           and r.reviewed_at is not distinct from new.reviewed_at
           and (r.date, r.child_id) < (new.date, new.child_id)
    ) then
        return new;
    end if;

    if tg_op = 'INSERT' then
        select nullif(trim(display_name), '') into asker
          from public.user_profiles where user_id = new.requested_by;

        -- Everyone is told about the children they share.
        for person in
            select uc.user_id,
                   string_agg(distinct trim(c.name), ', ') as names,
                   min(r.date) as first_day,
                   max(r.date) as last_day,
                   -- The same for every child and day, or it cannot be said in a line.
                   count(distinct concat_ws('|', r.is_removal, coalesce(r.assigned_user_id::text, ''),
                                            coalesce(trim(r.assigned_label), ''), coalesce(r.start_time, ''),
                                            coalesce(r.end_time, ''), coalesce(trim(r.note), ''))) = 1
                       -- Nor can days that are not in a row.
                       and count(distinct r.date) = max(r.date) - min(r.date) + 1
                       -- Nor when the children do not all change on the same days.
                       and count(*) = count(distinct r.date) * count(distinct r.child_id) as is_simple,
                   -- By name the children could be the same.
                   count(distinct r.child_id) = count(distinct trim(c.name)) as names_differ
              from public.custody_override_requests r
              join public.children c on c.id = r.child_id
              join public.user_children uc on uc.child_id = r.child_id
             where r.requested_by is not distinct from new.requested_by
               and r.created_at = new.created_at
               and r.status = 'pending'
               and uc.user_id is distinct from new.requested_by
               and not public.push_muted(uc.user_id, 'custody_day')
             group by uc.user_id
        loop
            who_en := null;
            who_sv := null;
            if new.assigned_user_id = person.user_id then
                who_en := 'you';
                who_sv := 'dig';
            elsif new.assigned_user_id is not null then
                select nullif(trim(display_name), '') into who_en
                  from public.user_profiles where user_id = new.assigned_user_id;
                who_sv := who_en;
            else
                who_en := nullif(trim(new.assigned_label), '');
                who_sv := who_en;
            end if;

            -- With buttons only when the notice says all there is to say yes to.
            if person.is_simple and person.names_differ and not new.is_removal
               and who_en is not null and asker is not null then
                times_text := case
                    when new.start_time is not null and new.end_time is not null
                        then ' ' || left(new.start_time, 5) || '–' || left(new.end_time, 5)
                    when new.start_time is not null then ' ' || left(new.start_time, 5) || '–'
                    when new.end_time is not null then ' –' || left(new.end_time, 5)
                    else '' end
                    || case when nullif(trim(new.note), '') is null then ''
                            else E'\n“' || trim(new.note) || '”' end;
                perform public.send_translated_push(
                    array[person.user_id],
                    format('%s asks for your approval', asker),
                    format('%s with %s, %s%s', person.names, who_en,
                           public.push_days(person.first_day, person.last_day, false), times_text),
                    format('%s vill ha ditt godkännande', asker),
                    format('%s hos %s, %s%s', person.names, who_sv,
                           public.push_days(person.first_day, person.last_day, true), times_text),
                    jsonb_build_object('target', 'child', 'childId', new.child_id,
                                       'requestId', new.id, 'category', 'request')
                );
                continue;
            end if;

            perform public.send_translated_push(
                array[person.user_id],
                'Day change request',
                format('A change for %s on %s needs your approval', person.names,
                       public.push_days(person.first_day, person.last_day, false)),
                'Förfrågan om ändrad dag',
                format('En ändring för %s den %s behöver ditt godkännande', person.names,
                       public.push_days(person.first_day, person.last_day, true)),
                jsonb_build_object('target', 'child', 'childId', new.child_id)
            );
        end loop;
        return new;
    end if;

    if new.requested_by is null then
        return new;
    end if;

    if new.requested_by = new.reviewed_by then
        for person in
            select uc.user_id,
                   string_agg(distinct trim(c.name), ', ') as names,
                   min(r.date) as first_day,
                   max(r.date) as last_day
              from public.custody_override_requests r
              join public.children c on c.id = r.child_id
              join public.user_children uc on uc.child_id = r.child_id
             where r.requested_by = new.requested_by
               and r.created_at = new.created_at
               and r.status = 'approved'
               and r.is_removal
               and uc.user_id <> new.requested_by
               and not public.push_muted(uc.user_id, 'custody_day')
             group by uc.user_id
        loop
            perform public.send_translated_push(
                array[person.user_id],
                'Custody change',
                format('Custody for %s changed on %s', person.names,
                       public.push_days(person.first_day, person.last_day, false)),
                'Ändrad vårdnad',
                format('Vårdnaden för %s har ändrats den %s', person.names,
                       public.push_days(person.first_day, person.last_day, true)),
                jsonb_build_object('target', 'child', 'childId', new.child_id)
            );
        end loop;
        return new;
    end if;

    select nullif(trim(display_name), '') into reviewer
      from public.user_profiles where user_id = new.reviewed_by;

    select string_agg(distinct trim(c.name), ', ') as names,
           min(r.date) as first_day,
           max(r.date) as last_day
      into person
      from public.custody_override_requests r
      join public.children c on c.id = r.child_id
     where r.requested_by = new.requested_by
       and r.created_at = new.created_at
       and r.status = new.status
       and r.reviewed_at = new.reviewed_at;

    perform public.send_translated_push(
        array[new.requested_by],
        format(case when new.status = 'approved' then '%s approved your request'
                    else '%s declined your request' end,
               coalesce(reviewer, 'Your co-parent')),
        format('%s · %s', person.names,
               public.push_days(person.first_day, person.last_day, false)),
        format(case when new.status = 'approved' then '%s godkände din förfrågan'
                    else '%s avslog din förfrågan' end,
               coalesce(reviewer, 'Din medförälder')),
        format('%s · %s', person.names,
               public.push_days(person.first_day, person.last_day, true)),
        jsonb_build_object('target', 'child', 'childId', new.child_id)
    );
    return new;
exception when others then
    -- A failed push must never stop the request or the answer.
    return new;
end;
$$;

commit;

notify pgrst, 'reload schema';
