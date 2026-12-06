-- DOP-137: change a chat's look, like Messenger's "Theme".
--
-- One theme per conversation, shared by everyone in it (like the title). It is
-- a short preset key such as 'ocean'; the palette lives in the app
-- (constants/ChatThemes.ts) so a new preset needs no migration. NULL means the
-- default look. The format check keeps the column from holding arbitrary text.
--
-- Participants can already update their conversation (rename, DOP-145), so no
-- policy change is needed. Idempotent.

alter table public.conversations
    add column if not exists theme text;

alter table public.conversations
    drop constraint if exists conversations_theme_format;

alter table public.conversations
    add constraint conversations_theme_format
    check (theme is null or theme ~ '^[a-z0-9_-]{1,32}$');

notify pgrst, 'reload schema';
