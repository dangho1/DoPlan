-- Deleted messages leave a trace, and messages can be pinned.
-- Run after chat_attachments.sql, chat_reactions_replies.sql and
-- expense_payments.sql, and run it again after re-running chat_attachments.sql
-- (it puts back a rule that a deleted message would break). Idempotent.
--
-- * Deleting your own message empties it and sets `deleted_at` instead of
--   removing the row, so everyone in the chat sees that something was removed.
--   It is done in the database and also covers older versions of the app.
--   Deleting a chat or an account still removes its messages.
-- * Anyone in a chat can pin a message, or unpin it: `set_message_pinned()`.
-- * What somebody wrote can no longer be changed by the others in the chat.
--   They could, through the API, as the rule that lets them mark a message as
--   read covered every column.

begin;

-- No file here turned it on for this table, which is older than they are.
alter table public.messages enable row level security;

alter table public.messages
  add column if not exists deleted_at timestamptz,
  add column if not exists pinned_at timestamptz,
  add column if not exists pinned_by uuid references auth.users(id) on delete set null;

create index if not exists messages_pinned_idx
  on public.messages (conversation_id, pinned_at)
  where pinned_at is not null;

alter table public.messages drop constraint if exists non_empty_message;
alter table public.messages
  add constraint non_empty_message
  check (
    length(trim(both from content)) > 0
    or attachment_url is not null
    or deleted_at is not null
  );

create or replace function public.keep_deleted_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.messages
     set content = '',
         attachment_url = null,
         attachment_type = null,
         attachment_name = null,
         payment_id = null,
         reply_to_id = null,
         reactions = '{}'::jsonb,
         pinned_at = null,
         pinned_by = null,
         deleted_at = now()
   where id = old.id
     and sender_id = auth.uid()
     and deleted_at is null;
  return null;
end;
$$;

revoke all on function public.keep_deleted_message() from public, anon, authenticated;

-- Only when a person deletes a message, not when a chat or an account goes.
drop trigger if exists keep_deleted_message on public.messages;
create trigger keep_deleted_message
before delete on public.messages
for each row
when (current_user in ('authenticated', 'anon'))
execute function public.keep_deleted_message();

create or replace function public.guard_message_changes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.deleted_at := null;
    new.pinned_at := null;
    new.pinned_by := null;
  elsif (to_jsonb(new) - 'read' - 'updated_at')
        is distinct from (to_jsonb(old) - 'read' - 'updated_at') then
    raise exception 'A message can only be marked as read';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_message_changes on public.messages;
create trigger guard_message_changes
before insert or update on public.messages
for each row execute function public.guard_message_changes();

create or replace function public.set_message_pinned(p_message_id uuid, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.messages m
     set pinned_at = case when p_pinned then now() end,
         pinned_by = case when p_pinned then auth.uid() end
   where m.id = p_message_id
     and m.deleted_at is null
     and exists (
       select 1
         from public.conversations c
        where c.id = m.conversation_id
          and auth.uid() = any (c.participant_ids)
     );
  if not found then
    raise exception 'Message not found or access denied';
  end if;
end;
$$;

revoke all on function public.set_message_pinned(uuid, boolean) from public, anon;
grant execute on function public.set_message_pinned(uuid, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
