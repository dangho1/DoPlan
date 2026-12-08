-- DOP-166: usernames are a durable identity, not a free-form alias.
--
-- Problems this fixes:
-- 1. The old trigger re-derived the username on EVERY update of first/last/
--    display name or e-mail, silently appending numeric suffixes. Editing
--    your profile changed your handle ("det är väldigt enkelt att byta").
-- 2. There was no way to add someone by their @username, and the app never
--    checked that a wanted username was free.
--
-- After this migration:
-- * The auto-generation trigger runs on INSERT only — your handle is minted
--   once and then stays put.
-- * The unique index from user_profiles_usernames.sql keeps names exclusive.
-- * change_username() is the only way to move a handle: it validates the
--   format, enforces uniqueness with a clear answer instead of a silent
--   suffix, and allows one change per 180 days.
-- * invite_child_guardian_by_user() lets the co-parent invite accept a
--   resolved user (from suggestions or an @username search) without ever
--   exposing anyone's e-mail.
--
-- Run after supabase/user_profiles_usernames.sql and
-- supabase/child_guardian_invites.sql. Idempotent.

alter table public.user_profiles
    add column if not exists username_updated_at timestamptz;

-- The handle is minted at creation and then only moved via change_username().
drop trigger if exists trg_set_user_profile_username on public.user_profiles;

create trigger trg_set_user_profile_username
before insert
on public.user_profiles
for each row
execute function public.set_user_profile_username();

-- ---------------------------------------------------------------------------
-- Change your own username, deliberately and rarely.
-- ---------------------------------------------------------------------------

create or replace function public.change_username(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    caller uuid := auth.uid();
    wanted text;
    taken_by uuid;
    last_changed timestamptz;
    wait_days integer;
begin
    if caller is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;

    wanted := public.normalize_username(p_username);

    if char_length(wanted) < 3 or char_length(wanted) > 20 then
        return jsonb_build_object('status', 'invalid');
    end if;

    if wanted ~ '^[0-9]+$' then
        -- All-digit handles look like spam and collide with suffixes.
        return jsonb_build_object('status', 'invalid');
    end if;

    select username_updated_at
      into last_changed
      from public.user_profiles
     where user_id = caller;

    if last_changed is not null then
        wait_days := 180 - floor(extract(epoch from (now() - last_changed)) / 86400)::int;
        if wait_days > 0 then
            return jsonb_build_object('status', 'too_soon', 'wait_days', wait_days);
        end if;
    end if;

    select user_id
      into taken_by
      from public.user_profiles
     where username = wanted
     limit 1;

    if taken_by is not null then
        return jsonb_build_object('status', 'taken');
    end if;

    update public.user_profiles
       set username = wanted,
           username_updated_at = now()
     where user_id = caller;

    return jsonb_build_object('status', 'ok', 'username', wanted);
exception when unique_violation then
    return jsonb_build_object('status', 'taken');
end;
$$;

revoke all on function public.change_username(text) from public;
revoke all on function public.change_username(text) from anon;
grant execute on function public.change_username(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Invite a co-parent by resolved user id (suggestions / @username search).
-- Mirrors invite_child_guardian but never needs the e-mail on the client.
-- ---------------------------------------------------------------------------

create or replace function public.invite_child_guardian_by_user(p_child uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    caller uuid := auth.uid();
    invitee record;
begin
    if caller is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;

    if not public.is_child_guardian(p_child) then
        return jsonb_build_object('status', 'not_allowed');
    end if;

    if p_user is null or p_user = caller then
        return jsonb_build_object('status', 'invalid_user');
    end if;

    select user_id, display_name, email
      into invitee
      from public.user_profiles
     where user_id = p_user
     limit 1;

    if invitee.user_id is null then
        return jsonb_build_object('status', 'not_found');
    end if;

    if exists (
        select 1
          from public.user_children
         where child_id = p_child
           and user_id = invitee.user_id
    ) then
        return jsonb_build_object('status', 'already_guardian');
    end if;

    insert into public.child_guardian_invites
        (child_id, invited_by, invited_user_id, email)
    values
        (p_child, caller, invitee.user_id, lower(invitee.email))
    on conflict (child_id, invited_user_id) do update
        set status = 'pending',
            invited_by = excluded.invited_by,
            email = excluded.email,
            responded_at = null,
            created_at = now();

    return jsonb_build_object(
        'status', 'invited',
        'display_name', invitee.display_name
    );
end;
$$;

revoke all on function public.invite_child_guardian_by_user(uuid, uuid) from public;
revoke all on function public.invite_child_guardian_by_user(uuid, uuid) from anon;
grant execute on function public.invite_child_guardian_by_user(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- 1. Editing a display name must NOT change the username:
--    update public.user_profiles set display_name = 'New Name' where user_id = '<me>';
--    select username from public.user_profiles where user_id = '<me>';
-- 2. change_username('taken-name') -> {"status": "taken"}; a free name ->
--    {"status": "ok", ...}; the same call minutes later ->
--    {"status": "too_soon", "wait_days": n}.
-- 3. invite_child_guardian_by_user('<child>', '<friend>') creates a pending
--    invite the invitee sees on Home.
