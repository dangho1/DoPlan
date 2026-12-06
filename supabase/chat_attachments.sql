-- DOP-112: photo and file attachments in chat.
--
-- Files live in a private `chat-attachments` bucket under
-- `<conversation_id>/<timestamp>-<name>`. Only participants of that conversation
-- can read or write the folder, and the message row keeps the path plus a
-- display name so the chat can render a thumbnail or file row without listing
-- the bucket.
--
-- Run after supabase/chat_cleanup.sql. Idempotent.

alter table public.messages
    add column if not exists attachment_url text;
alter table public.messages
    add column if not exists attachment_type text;
alter table public.messages
    add column if not exists attachment_name text;

-- Content is still required by the column; attachments send an empty string.
alter table public.messages
    alter column content set default '';

insert into storage.buckets (id, name, public)
values ('chat-attachments', 'chat-attachments', false)
on conflict (id) do nothing;

drop policy if exists "Participants read chat attachments" on storage.objects;
create policy "Participants read chat attachments"
on storage.objects for select
to authenticated
using (
    bucket_id = 'chat-attachments'
    and exists (
        select 1 from public.conversations conversation
         where conversation.id::text = (storage.foldername(name))[1]
           and auth.uid() = any (conversation.participant_ids)
    )
);

drop policy if exists "Participants upload chat attachments" on storage.objects;
create policy "Participants upload chat attachments"
on storage.objects for insert
to authenticated
with check (
    bucket_id = 'chat-attachments'
    and exists (
        select 1 from public.conversations conversation
         where conversation.id::text = (storage.foldername(name))[1]
           and auth.uid() = any (conversation.participant_ids)
    )
);

drop policy if exists "Participants delete chat attachments" on storage.objects;
create policy "Participants delete chat attachments"
on storage.objects for delete
to authenticated
using (
    bucket_id = 'chat-attachments'
    and exists (
        select 1 from public.conversations conversation
         where conversation.id::text = (storage.foldername(name))[1]
           and auth.uid() = any (conversation.participant_ids)
    )
);

-- A message must say something or carry an attachment. The original
-- `non_empty_message` check (content only) rejected photo, file and voice
-- messages, whose text is empty. (DOP-112, DOP-150)
alter table public.messages drop constraint if exists non_empty_message;
alter table public.messages
    add constraint non_empty_message
    check (length(trim(both from content)) > 0 or attachment_url is not null);

notify pgrst, 'reload schema';
