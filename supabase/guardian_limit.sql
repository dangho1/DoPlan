-- A child has two guardians at most, and four when one of them has Pro.
--
-- One purchase of Pro covers everyone who shares a child with the payer, so
-- without a limit it could be passed on to any number of people. Children with an
-- account of their own are not counted, and a parent who has children with
-- different people shares each child with its own other parent.
--
-- * Pro counts when a guardian of the child has it, bought or shared with them, as
--   in family_pro_status().
-- * Nobody can be linked, invited or given a code beyond that.
-- * When the last place is taken, the other invites and codes for the child stop
--   working. A code for several children goes on for the others.
-- * When a guardian leaves, there is room for somebody else.
-- * Nobody is removed when Pro ends, nor from children that have more today.
--
-- The app reads the errors 'child_needs_pro' and 'child_full'. The same limits are
-- in lib/guardianLimit.ts.
--
-- Run it once Pro can be bought in the app. Until then the app treats everyone as
-- having Pro, but this file does not, so there would be a limit and no way past it.
--
-- After family_subscriptions.sql, child_accounts.sql and invite_codes.sql.
-- Idempotent.

begin;

-- How many guardians a child can have.
create or replace function public.child_places(p_child uuid)
returns integer
language sql
volatile
security definer
set search_path = ''
as $$
    select case when exists (
        select 1
          from public.user_children guardian
          -- Themselves, and everyone they share any child with.
          join public.user_children theirs on theirs.user_id = guardian.user_id
          join public.user_children peer on peer.child_id = theirs.child_id
          join public.family_subscriptions paid on paid.user_id = peer.user_id
         where guardian.child_id = p_child and guardian.role = 'guardian'
           and public.subscription_is_live(paid.status, paid.expires_at)
    ) then 4 else 2 end;
$$;
revoke all on function public.child_places(uuid) from public, anon, authenticated;

create or replace function public.full_reason(p_child uuid)
returns text
language sql
volatile
security definer
set search_path = ''
as $$
    select case when public.child_places(p_child) < 4 then 'child_needs_pro' else 'child_full' end;
$$;
revoke all on function public.full_reason(uuid) from public, anon, authenticated;

-- For the app, about children the caller shares.
create or replace function public.guardian_places(p_children uuid[])
returns table (child_id uuid, places integer)
language sql
volatile
security definer
set search_path = ''
as $$
    select link.child_id, public.child_places(link.child_id)
      from public.user_children link
     where link.user_id = auth.uid() and link.child_id = any (p_children);
$$;
revoke all on function public.guardian_places(uuid[]) from public, anon;
grant execute on function public.guardian_places(uuid[]) to authenticated;

create or replace function public.child_is_full(p_child uuid)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
    select count(distinct link.user_id) >= public.child_places(p_child)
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

create or replace function public.guardian_limit()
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
    perform pg_advisory_xact_lock(hashtextextended('guardian_limit' || new.child_id::text, 0));
    if public.child_is_full(new.child_id) then
        raise exception '%', public.full_reason(new.child_id) using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.guardian_limit() from public, anon, authenticated;

-- Triggers run by name: this one after set_link_role, which decides the role.
drop trigger if exists the_guardian_limit on public.user_children;
create trigger the_guardian_limit
before insert on public.user_children
for each row execute function public.guardian_limit();

create or replace function public.guardian_limit_reached()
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
revoke all on function public.guardian_limit_reached() from public, anon, authenticated;

drop trigger if exists the_guardian_limit_reached on public.user_children;
create trigger the_guardian_limit_reached
after insert on public.user_children
for each row execute function public.guardian_limit_reached();

-- ---------------------------------------------------------------------------
-- Inviting
-- ---------------------------------------------------------------------------

create or replace function public.guardian_limit_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.status = 'pending' and new.role = 'guardian' and public.child_is_full(new.child_id) then
        raise exception '%', public.full_reason(new.child_id) using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.guardian_limit_invite() from public, anon, authenticated;

-- After set_invite_role, by name, like the one above.
drop trigger if exists the_guardian_limit_invite on public.child_guardian_invites;
create trigger the_guardian_limit_invite
before insert or update on public.child_guardian_invites
for each row execute function public.guardian_limit_invite();

create or replace function public.guardian_limit_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    full_child uuid;
begin
    if new.role <> 'guardian' then
        return new;
    end if;
    select child.id into full_child
      from unnest(new.child_ids) child(id) where public.child_is_full(child.id) limit 1;
    if full_child is not null then
        raise exception '%', public.full_reason(full_child) using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.guardian_limit_code() from public, anon, authenticated;

drop trigger if exists the_guardian_limit_code on public.invite_codes;
create trigger the_guardian_limit_code
before insert on public.invite_codes
for each row execute function public.guardian_limit_code();

-- ---------------------------------------------------------------------------
-- Why it does not work any more
-- ---------------------------------------------------------------------------

-- For whoever has got a code or an invite that was stopped: 'child_needs_pro' or
-- 'child_full', or nothing when it is for another reason. Does not say which child.
create or replace function public.invite_stopped_by(p_code text default null, p_invite uuid default null)
returns text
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
    select public.full_reason(asked.child_ids[1]) from asked
     where not exists (
         select 1 from unnest(asked.child_ids) child(id)
          where not public.child_is_full(child.id)
             or exists (select 1 from public.user_children link
                         where link.child_id = child.id and link.user_id = auth.uid()))
     limit 1;
$$;
revoke all on function public.invite_stopped_by(text, uuid) from public, anon;
grant execute on function public.invite_stopped_by(text, uuid) to authenticated;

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
