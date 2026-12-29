-- One parent uses the custody schedule and the other one has chosen not to.
--
-- How the children live is said for each account, so two parents can answer it
-- differently. The app then asks whoever does not see the schedule whether they
-- want to. A no is saved on their own link to the child, so that the other parent
-- can see it instead of waiting for an answer to their schedule.
--
-- Until this is run the app asks as well, but the other parent is not told.
-- After base_schema.sql and child_accounts.sql. Idempotent.

begin;

alter table public.user_children
    add column if not exists without_schedule boolean not null default false;

-- Links have no update policy, so this is the only way, and only for your own.
create or replace function public.set_without_schedule(p_children uuid[], p_without boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if auth.uid() is null then
        raise exception 'Not authenticated';
    end if;
    update public.user_children
       set without_schedule = coalesce(p_without, false)
     where user_id = auth.uid()
       and child_id = any (p_children)
       and role = 'guardian';
end;
$$;
revoke all on function public.set_without_schedule(uuid[], boolean) from public, anon;
grant execute on function public.set_without_schedule(uuid[], boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
