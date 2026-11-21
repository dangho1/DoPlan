-- DOP-91: stop profile and e-mail enumeration.
--
-- Before this file:
--   * user_profiles was readable for every row with `is_searchable = true`,
--     including email, phone number and birth date, by any signed-in user.
--   * the app searched e-mails with `ILIKE '%query%'`, so typing single letters
--     listed the whole directory.
--   * `search_users_by_email`, `get_user_friends` and `email_exists_for_reset`
--     were SECURITY DEFINER functions executable by `anon`; the first two also
--     reference columns that no longer exist and only exist as an enumeration
--     surface.
--
-- After this file:
--   * user_profiles is readable only for yourself and people you are genuinely
--     connected to: a shared child, a friendship (any status) or a shared
--     conversation.
--   * public.profile_directory exposes names and avatars for search, never
--     contact details.
--   * public.find_profile_for_invite(email) resolves an *exact* address so an
--     invite flow can work; it never accepts partial matches.
--
-- Run after supabase/base_schema.sql. Idempotent.

-- ---------------------------------------------------------------------------
-- Who may read a full profile?
-- ---------------------------------------------------------------------------

create or replace function public.can_view_profile(target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select target_user = auth.uid()
        or exists (
            select 1
              from public.user_children mine
              join public.user_children theirs
                on theirs.child_id = mine.child_id
             where mine.user_id = auth.uid()
               and theirs.user_id = target_user
        )
        or exists (
            select 1
              from public.friendships f
             where (f.user_id = auth.uid() and f.friend_id = target_user)
                or (f.friend_id = auth.uid() and f.user_id = target_user)
        )
        or exists (
            select 1
              from public.conversation_participants mine
              join public.conversation_participants theirs
                on theirs.conversation_id = mine.conversation_id
             where mine.user_id = auth.uid()
               and theirs.user_id = target_user
        );
$$;

revoke all on function public.can_view_profile(uuid) from public;
grant execute on function public.can_view_profile(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------

alter table public.user_profiles enable row level security;

drop policy if exists "Users can view all searchable profiles" on public.user_profiles;
drop policy if exists "Searchable profiles are viewable by authenticated users" on public.user_profiles;
drop policy if exists "Users can view their own profile" on public.user_profiles;
drop policy if exists "Users can view connected profiles" on public.user_profiles;

create policy "Users can view their own profile"
on public.user_profiles for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can view connected profiles"
on public.user_profiles for select
to authenticated
using (public.can_view_profile(user_id));

-- ---------------------------------------------------------------------------
-- Safe directory for name search
--
-- A view owned by postgres bypasses RLS, which is intended: it is the one place
-- where a signed-in user may discover people by name. It deliberately contains
-- no e-mail, phone number, birth date or age.
-- ---------------------------------------------------------------------------

create or replace view public.profile_directory
with (security_invoker = false)
as
select
    p.user_id,
    p.display_name,
    p.first_name,
    p.last_name,
    p.username,
    p.avatar_url,
    p.color
from public.user_profiles p
where p.is_searchable = true;

revoke all on public.profile_directory from anon;
revoke all on public.profile_directory from public;
grant select on public.profile_directory to authenticated;

-- ---------------------------------------------------------------------------
-- Exact-address lookup for invites
-- ---------------------------------------------------------------------------

create or replace function public.find_profile_for_invite(candidate_email text)
returns table (user_id uuid, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select p.user_id, p.display_name, p.avatar_url
      from public.user_profiles p
     where lower(p.email) = lower(trim(candidate_email))
       and p.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
     limit 1;
$$;

revoke all on function public.find_profile_for_invite(text) from public;
revoke all on function public.find_profile_for_invite(text) from anon;
grant execute on function public.find_profile_for_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Remove legacy enumeration surface
-- ---------------------------------------------------------------------------

-- Never called by the app; confirms whether an address has an account.
drop function if exists public.email_exists_for_reset(text);

-- Both reference the old friendships(user1_id, user2_id) / channels schema and
-- cannot run; they existed only as e-mail lookups.
drop function if exists public.search_users_by_email(text, uuid);
drop function if exists public.get_user_friends(uuid);

-- Still a legitimate invite path, but it must not be callable before sign-in.
revoke all on function public.send_friend_request(text) from public;
revoke all on function public.send_friend_request(text) from anon;
grant execute on function public.send_friend_request(text) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- 1. The directory must not contain e-mail addresses:
--
--    select * from public.profile_directory limit 5;
--
-- 2. Direct reads only return connected profiles:
--
--    begin;
--    set local role authenticated;
--    set local request.jwt.claims = '{"sub":"<stranger-user-id>"}';
--    select user_id, email from public.user_profiles;  -- own + connected only
--    rollback;
--
-- 3. Anonymous callers cannot execute the legacy functions:
--
--    begin;
--    set local role anon;
--    select public.email_exists_for_reset('someone@example.com'); -- does not exist
--    rollback;
