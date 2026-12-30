-- A child has two guardians at most.
--
-- One purchase of Pro covers everyone who shares a child with the payer, so
-- without a limit it could be passed on to any number of people. Children with an
-- account of their own are not counted, and a parent who has children with
-- different people shares each child with its own other parent.
--
-- * The third one cannot be linked, invited or given a code.
-- * When a child gets its second guardian, the other invites and codes for it stop
--   working. A code for several children goes on for the others.
-- * When a guardian leaves, there is room for somebody else.
-- * Children that have more than two today keep them.
--
-- The app reads the error 'child_full'. The same limit is in lib/guardianLimit.ts.
--
-- After child_accounts.sql and invite_codes.sql. Idempotent.

begin;

create or replace function public.child_is_full(p_child uuid)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
    select count(distinct link.user_id) >= 2
      from public.user_children link
     where link.child_id = p_child and link.role = 'guardian';
$$;
revoke all on function public.child_is_full(uuid) from public, anon, authenticated;

create or replace function public.close_full_child(p_child uuid, p_except uuid)
returns void
language sql
security definer
set search_path = ''
as $$
    update public.child_guardian_invites
       set status = 'revoked', responded_at = now()
     where child_id = p_child and status = 'pending' and role = 'guardian'
       and invited_user_id is distinct from p_except;
    update public.invite_codes
       set revoked_at = case when cardinality(child_ids) = 1 then now() end,
           child_ids = case when cardinality(child_ids) = 1 then child_ids
                            else array_remove(child_ids, p_child) end
     where p_child = any (child_ids) and role = 'guardian'
       and used_at is null and revoked_at is null;
$$;
revoke all on function public.close_full_child(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Linking
-- ---------------------------------------------------------------------------

create or replace function public.two_guardians()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role <> 'guardian' then
        return new;
    end if;
    -- Two who accept at the same moment are taken one at a time.
    perform pg_advisory_xact_lock(hashtextextended('two_guardians' || new.child_id::text, 0));
    if public.child_is_full(new.child_id) then
        raise exception 'child_full' using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.two_guardians() from public, anon, authenticated;

-- Triggers run by name: this one after set_link_role, which decides the role.
drop trigger if exists two_guardians on public.user_children;
create trigger two_guardians
before insert on public.user_children
for each row execute function public.two_guardians();

create or replace function public.two_guardians_reached()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role = 'guardian' and public.child_is_full(new.child_id) then
        perform public.close_full_child(new.child_id, new.user_id);
    end if;
    return null;
end;
$$;
revoke all on function public.two_guardians_reached() from public, anon, authenticated;

drop trigger if exists two_guardians_reached on public.user_children;
create trigger two_guardians_reached
after insert on public.user_children
for each row execute function public.two_guardians_reached();

-- ---------------------------------------------------------------------------
-- Inviting
-- ---------------------------------------------------------------------------

create or replace function public.two_guardians_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.status = 'pending' and new.role = 'guardian' and public.child_is_full(new.child_id) then
        raise exception 'child_full' using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.two_guardians_invite() from public, anon, authenticated;

-- After set_invite_role, by name.
drop trigger if exists two_guardians_invite on public.child_guardian_invites;
create trigger two_guardians_invite
before insert or update on public.child_guardian_invites
for each row execute function public.two_guardians_invite();

create or replace function public.two_guardians_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role = 'guardian'
       and exists (select 1 from unnest(new.child_ids) child(id) where public.child_is_full(child.id)) then
        raise exception 'child_full' using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.two_guardians_code() from public, anon, authenticated;

drop trigger if exists two_guardians_code on public.invite_codes;
create trigger two_guardians_code
before insert on public.invite_codes
for each row execute function public.two_guardians_code();

-- ---------------------------------------------------------------------------
-- Why it does not work any more
-- ---------------------------------------------------------------------------

-- For whoever has got a code or an invite that was stopped: whether that is
-- because the child has its two parents. Says nothing about which child.
create or replace function public.is_invite_full(p_code text default null, p_invite uuid default null)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
    with asked as (
        select code.child_ids
          from public.invite_codes code
         where code.code = regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g') and code.role = 'guardian'
        union all
        select array[invite.child_id]
          from public.child_guardian_invites invite
         where invite.id = p_invite and invite.invited_user_id = auth.uid()
           and invite.role = 'guardian' and invite.status in ('pending', 'revoked')
    )
    select exists (
        select 1 from asked
         where not exists (
             select 1 from unnest(asked.child_ids) child(id)
              where not public.child_is_full(child.id)
                 or exists (select 1 from public.user_children link
                             where link.child_id = child.id and link.user_id = auth.uid())));
$$;
revoke all on function public.is_invite_full(text, uuid) from public, anon;
grant execute on function public.is_invite_full(text, uuid) to authenticated;

-- What was out already for children that are full.
do $$
declare
    child uuid;
begin
    for child in select id from public.children where public.child_is_full(id) loop
        perform public.close_full_child(child, null);
    end loop;
end;
$$;

commit;

notify pgrst, 'reload schema';
