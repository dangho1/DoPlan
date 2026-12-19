-- Push notifications in the language of the phone that receives them.
--
-- The app saves its language next to the device's push token, and each push is
-- sent with the matching text. Tokens saved before this file count as English
-- until the app is opened again.
--
-- Replaces `send_push_to_users()` and the notification functions from
-- push_notifications.sql, activity_approvals.sql, custody_override_requests.sql,
-- custody_request_reminders.sql, custody_schedule_change_requests.sql and
-- chat_block_report.sql. Re-run this file after re-running any of those.

begin;

alter table public.push_tokens
    add column if not exists language text not null default 'en';

alter table public.push_tokens drop constraint if exists push_tokens_language_check;
alter table public.push_tokens
    add constraint push_tokens_language_check check (language in ('en', 'sv'));

-- "3 maj". to_char() only knows the server's own month names, which are English.
create or replace function public.swedish_day(day date)
returns text
language sql
immutable
set search_path = ''
as $$
    select extract(day from day)::int || ' ' ||
           (array['jan.', 'feb.', 'mars', 'apr.', 'maj', 'juni', 'juli',
                  'aug.', 'sep.', 'okt.', 'nov.', 'dec.'])[extract(month from day)::int];
$$;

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

CREATE OR REPLACE FUNCTION public.notify_on_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    recipients uuid[];
    sender_name text;
begin
    if new.conversation_id is not null then
        select array_agg(cp.user_id)
          into recipients
          from public.conversation_participants cp
         where cp.conversation_id = new.conversation_id
           and cp.user_id <> new.sender_id;
    end if;

    if recipients is null and new.receiver_id <> new.sender_id then
        recipients := array[new.receiver_id];
    end if;

    select array_agg(r)
      into recipients
      from unnest(recipients) as r
     where not exists (
         select 1
           from public.user_blocks b
          where b.blocker_id = r
            and b.blocked_id = new.sender_id
     );

    if recipients is null then
        return new;
    end if;

    select nullif(display_name, '')
      into sender_name
      from public.user_profiles
     where user_id = new.sender_id;

    perform public.send_translated_push(
        recipients,
        coalesce(sender_name, 'New message'),
        left(coalesce(nullif(new.content, ''), 'New message'), 140),
        coalesce(sender_name, 'Nytt meddelande'),
        left(coalesce(nullif(new.content, ''), 'Nytt meddelande'), 140),
        jsonb_build_object(
            'target', 'chat',
            'conversationId', new.conversation_id
        )
    );

    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_guardian_invite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    child_name text;
    inviter_name text;
begin
    if new.status <> 'pending' then
        return new;
    end if;

    if tg_op = 'UPDATE'
       and old.status = 'pending'
       and old.invited_user_id = new.invited_user_id then
        return new;  -- re-sent to the same person; already notified
    end if;

    select name into child_name from public.children where id = new.child_id;
    select nullif(display_name, '')
      into inviter_name
      from public.user_profiles
     where user_id = new.invited_by;

    perform public.send_translated_push(
        array[new.invited_user_id],
        'Co-parent invite',
        format('%s invited you to share %s', coalesce(inviter_name, 'A guardian'), coalesce(child_name, 'a child')),
        'Inbjudan från medförälder',
        format('%s har bjudit in dig att dela %s', coalesce(inviter_name, 'En vårdnadshavare'), coalesce(child_name, 'ett barn')),
        jsonb_build_object('target', 'home')
    );

    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_custody_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    recipients uuid[];
    child_name text;
    actor uuid := coalesce(auth.uid(), new.created_by);
begin
    select array_agg(user_id)
      into recipients
      from public.user_children
     where child_id = new.child_id
       and user_id <> coalesce(actor, '00000000-0000-0000-0000-000000000000'::uuid);

    select name into child_name from public.children where id = new.child_id;

    perform public.send_translated_push(
        recipients,
        'Custody change',
        format('Custody for %s changed on %s', coalesce(child_name, 'your child'), to_char(new.date, 'DD Mon')),
        'Ändrad vårdnad',
        format('Vårdnaden för %s har ändrats den %s', coalesce(child_name, 'ditt barn'), public.swedish_day(new.date)),
        jsonb_build_object('target', 'child', 'childId', new.child_id)
    );

    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_expense()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    recipients uuid[];
    child_name text;
begin
    select array_agg(user_id)
      into recipients
      from public.user_children
     where child_id = new.child_id
       and user_id <> new.user_id;

    select name into child_name from public.children where id = new.child_id;

    perform public.send_translated_push(
        recipients,
        'New expense',
        format('%s: %s (%s)', coalesce(child_name, 'Family'), new.description, new.payer),
        'Ny kostnad',
        format('%s: %s (%s)', coalesce(child_name, 'Familjen'), new.description, new.payer),
        jsonb_build_object('target', 'expenses', 'childId', new.child_id)
    );

    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_activity_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  recipients uuid[];
  child_name text;
begin
  if tg_table_name = 'calendar_events' then
    if new.event_type = 'imported' then return new; end if;
  end if;
  select array_agg(uc.user_id) into recipients
    from public.user_children uc
    left join public.notification_preferences np on np.user_id = uc.user_id
   where uc.child_id = new.child_id and uc.user_id <> new.user_id
     and coalesce(np.push_enabled, true);
  if recipients is null then return new; end if;
  select name into child_name from public.children where id = new.child_id;
  perform public.send_translated_push(
    recipients,
    case when new.approval_status = 'pending' then 'Activity to approve' else 'New activity' end,
    format('%s · %s', child_name, new.activity_name),
    case when new.approval_status = 'pending' then 'Aktivitet att godkänna' else 'Ny aktivitet' end,
    format('%s · %s', child_name, new.activity_name),
    jsonb_build_object('target', 'calendar', 'childId', new.child_id,
                       'start', new.start_time)
  );
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_custody_override_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

        perform public.send_translated_push(
            recipients,
            'Day change request',
            format('A change for %s on %s needs your approval',
                   coalesce(child_name, 'your child'), to_char(new.date, 'DD Mon')),
            'Förfrågan om ändrad dag',
            format('En ändring för %s den %s behöver ditt godkännande',
                   coalesce(child_name, 'ditt barn'), public.swedish_day(new.date)),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    elsif old.status = 'pending'
          and (new.status = 'rejected' or (new.status = 'approved' and new.is_removal)) then
        perform public.send_translated_push(
            array[new.requested_by],
            case when new.status = 'rejected' then 'Day change declined' else 'Day change approved' end,
            format('Your request for %s on %s was %s',
                   coalesce(child_name, 'your child'), to_char(new.date, 'DD Mon'), new.status),
            case when new.status = 'rejected' then 'Ändringen avslogs' else 'Ändringen godkändes' end,
            format('Din förfrågan för %s den %s har %s',
                   coalesce(child_name, 'ditt barn'), public.swedish_day(new.date),
                   case when new.status = 'rejected' then 'avslagits' else 'godkänts' end),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    end if;

    return new;
exception when others then
    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_on_custody_schedule_change_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    recipients uuid[];
    child_name text;
    requester_name text;
begin
    select name into child_name from public.children where id = new.child_id;

    if tg_op = 'INSERT' then
        select nullif(display_name, '')
          into requester_name
          from public.user_profiles
         where user_id = new.requested_by;

        select array_agg(user_id)
          into recipients
          from public.user_children
         where child_id = new.child_id
           and user_id <> coalesce(new.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

        perform public.send_translated_push(
            recipients,
            'Custody schedule proposal',
            format('%s proposed a new custody schedule for %s. Open the calendar to review.',
                   coalesce(requester_name, 'A guardian'), coalesce(child_name, 'your child')),
            'Förslag på vårdnadsschema',
            format('%s har föreslagit ett nytt vårdnadsschema för %s. Öppna kalendern för att granska det.',
                   coalesce(requester_name, 'En vårdnadshavare'), coalesce(child_name, 'ditt barn')),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    elsif old.status = 'pending' and new.status in ('approved', 'rejected') then
        perform public.send_translated_push(
            array[new.requested_by],
            case when new.status = 'approved' then 'Custody schedule approved' else 'Custody schedule declined' end,
            format('Your custody proposal for %s was %s',
                   coalesce(child_name, 'your child'), new.status),
            case when new.status = 'approved' then 'Vårdnadsschemat godkändes' else 'Vårdnadsschemat avslogs' end,
            format('Ditt förslag på vårdnadsschema för %s har %s',
                   coalesce(child_name, 'ditt barn'),
                   case when new.status = 'approved' then 'godkänts' else 'avslagits' end),
            jsonb_build_object('target', 'child', 'childId', new.child_id)
        );
    end if;

    return new;
exception when others then
    return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.remind_pending_custody_requests()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  req record;
  recipients uuid[];
begin
  for req in
    select r.id, r.child_id, r.date, r.requested_by, c.name as child_name
      from public.custody_override_requests r
      join public.children c on c.id = r.child_id
     where r.status = 'pending'
       and coalesce(r.last_reminded_at, r.created_at) <= now() - interval '24 hours'
     for update of r skip locked
  loop
    select array_agg(uc.user_id)
      into recipients
      from public.user_children uc
      left join public.notification_preferences np on np.user_id = uc.user_id
     where uc.child_id = req.child_id
       and coalesce(np.push_enabled, true)
       and uc.user_id <> coalesce(req.requested_by, '00000000-0000-0000-0000-000000000000'::uuid);

    perform public.send_translated_push(
      recipients,
      'Still waiting on approval',
      format('A day-change request for %s on %s is still waiting for your approval',
             coalesce(req.child_name, 'your child'), to_char(req.date, 'DD Mon')),
      'Väntar fortfarande på godkännande',
      format('En förfrågan om ändrad dag för %s den %s väntar fortfarande på ditt godkännande',
             coalesce(req.child_name, 'ditt barn'), public.swedish_day(req.date)),
      jsonb_build_object('target', 'calendar', 'childId', req.child_id, 'date', req.date)
    );
    update public.custody_override_requests set last_reminded_at = now() where id = req.id;
  end loop;
end;
$function$;

-- Nothing uses the English-only sender any more. It could also be called by any
-- signed-in account, to push any text to anyone.
drop function if exists public.send_push_to_users(uuid[], text, text, jsonb);

commit;
