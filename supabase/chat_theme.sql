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
    add column if not exists theme text,
    add column if not exists avatar_path text;

alter table public.conversations
    drop constraint if exists conversations_theme_format;

alter table public.conversations
    add constraint conversations_theme_format
    check (theme is null or theme ~ '^[a-z0-9_-]{1,32}$');

alter table public.conversations
    drop constraint if exists conversations_avatar_path_format;

-- Reuse private chat storage and its conversation membership policies.
alter table public.conversations
    add constraint conversations_avatar_path_format
    check (
        avatar_path is null or (
            split_part(avatar_path, '/', 1) = id::text
            and split_part(avatar_path, '/', 2) ~ '^avatar-[a-zA-Z0-9._-]+$'
            and array_length(string_to_array(avatar_path, '/'), 1) = 2
        )
    );

notify pgrst, 'reload schema';
