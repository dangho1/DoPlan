-- DOP-92: push notifications for messages, invites, custody changes and
-- expenses.
--
-- Design: the app registers an Expo push token. Database triggers fan out to
-- the relevant people through `net.http_post` straight to Expo's push API, so
-- nothing has to be deployed or scheduled and there is no service key in the
-- database. Notifications are best-effort: a failed HTTP call never blocks the
-- write that caused it.
--
-- Setup: run this file in the Supabase SQL editor. `pg_net` is a Supabase
-- extension; no edge function or secret is required for basic Expo push.
--
-- Run after supabase/base_schema.sql and supabase/child_guardian_invites.sql.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- Device tokens
-- ---------------------------------------------------------------------------

create table if not exists public.push_tokens (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    token text not null,
    platform text not null check (platform in ('ios', 'android', 'web')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint push_tokens_user_token_unique unique (user_id, token)
);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

revoke all on public.push_tokens from anon;
grant select, insert, update, delete on public.push_tokens to authenticated;

drop policy if exists "Users manage their own push tokens" on public.push_tokens;
create policy "Users manage their own push tokens"
on public.push_tokens for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Delivery
-- ---------------------------------------------------------------------------

create or replace function public.send_push_to_users(
    target_user_ids uuid[],
    push_title text,
    push_body text,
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
                   'title', push_title,
                   'body', push_body,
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

revoke all on function public.send_push_to_users(uuid[], text, text, jsonb) from public;
revoke all on function public.send_push_to_users(uuid[], text, text, jsonb) from anon;
grant execute on function public.send_push_to_users(uuid[], text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

    select coalesce(nullif(display_name, ''), 'Someone')
      into sender_name
      from public.user_profiles
     where user_id = new.sender_id;

    perform public.send_push_to_users(
        recipients,
        coalesce(sender_name, 'New message'),
        left(coalesce(new.content, 'New message'), 140),
        jsonb_build_object(
            'target', 'chat',
            'conversationId', new.conversation_id
        )
    );

    return new;
end;
$$;

drop trigger if exists notify_on_message on public.messages;
create trigger notify_on_message
after insert on public.messages
for each row execute function public.notify_on_message();

-- ---------------------------------------------------------------------------
-- Co-parent invites
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_guardian_invite()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
    select coalesce(nullif(display_name, ''), 'A guardian')
      into inviter_name
      from public.user_profiles
     where user_id = new.invited_by;

    perform public.send_push_to_users(
        array[new.invited_user_id],
        'Co-parent invite',
        format('%s invited you to share %s', coalesce(inviter_name, 'A guardian'), coalesce(child_name, 'a child')),
        jsonb_build_object('target', 'home')
    );

    return new;
end;
$$;

drop trigger if exists notify_on_guardian_invite on public.child_guardian_invites;
create trigger notify_on_guardian_invite
after insert or update on public.child_guardian_invites
for each row execute function public.notify_on_guardian_invite();

-- ---------------------------------------------------------------------------
-- Custody changes
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_custody_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

    perform public.send_push_to_users(
        recipients,
        'Custody change',
        format('Custody for %s changed on %s', coalesce(child_name, 'your child'), to_char(new.date, 'DD Mon')),
        jsonb_build_object('target', 'child', 'childId', new.child_id)
    );

    return new;
end;
$$;

drop trigger if exists notify_on_custody_change on public.custody_overrides;
create trigger notify_on_custody_change
after insert or update on public.custody_overrides
for each row execute function public.notify_on_custody_change();

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------

create or replace function public.notify_on_expense()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

    perform public.send_push_to_users(
        recipients,
        'New expense',
        format('%s: %s (%s)', coalesce(child_name, 'Family'), new.description, new.payer),
        jsonb_build_object('target', 'expenses', 'childId', new.child_id)
    );

    return new;
end;
$$;

drop trigger if exists notify_on_expense on public.expenses;
create trigger notify_on_expense
after insert on public.expenses
for each row execute function public.notify_on_expense();

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- 1. Insert a message as user A into a conversation with B; B's device (if a
--    token is registered) receives a push.
-- 2. `select * from net._http_response order by created desc limit 5;` shows
--    Expo's response for debugging.
-- 3. Revoking the app's notification permission simply means no token is
--    registered; nothing else changes.
