-- People are only found by their whole @username or e-mail address.
--
-- profile_directory listed the name, username and picture of everybody who had
-- not turned it off, to anybody signed in, and the app searched it while you
-- typed. So strangers turned up. Now:
--
-- * find_profile_by_username() answers for one whole username, and nothing else.
-- * profile_directory only holds people you already know, or have asked to be
--   friends with: otherwise nobody could see who their own request went to.
--
-- An app from before this file can still find new people by e-mail or invite
-- code, but no longer by username. After profile_privacy.sql,
-- username_uniqueness.sql and family_safety.sql; run it again after re-running
-- the first of them. Idempotent.

begin;

create or replace function public.find_profile_by_username(candidate_username text)
returns table (user_id uuid, display_name text, username text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
    select profile.user_id, profile.display_name, profile.username, profile.avatar_url
      from public.user_profiles profile
     where profile.username = lower(btrim(candidate_username))
       and profile.is_searchable
       and profile.user_id <> auth.uid()
     limit 1;
$$;
revoke all on function public.find_profile_by_username(text) from public, anon;
grant execute on function public.find_profile_by_username(text) to authenticated;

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
where p.is_searchable = true
  and (
    public.can_view_profile(p.user_id)
    or exists (
        select 1
          from public.friendships f
         where f.user_id = auth.uid() and f.friend_id = p.user_id and f.status = 'pending'
    )
  );

revoke all on public.profile_directory from public, anon;
grant select on public.profile_directory to authenticated;

commit;

notify pgrst, 'reload schema';
