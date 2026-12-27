-- A code that lets the other parent in, also before they have an account.
--
-- Until now they had to sign up first and tell which e-mail they used, before
-- they could be invited. Now a guardian makes a code and sends it any way they
-- like. Whoever types it in gets an ordinary invite, which shows who it is from
-- and which children it is about, and nothing is shared until they accept it.
--
-- * A code is for one person, for thirty days, and can be taken back. The other
--   parent need not start at the same time.
-- * Guessing is stopped: ten wrong codes in an hour, and that account has to wait.
--
-- After child_guardian_invites.sql, username_uniqueness.sql and
-- child_accounts.sql. Idempotent.

begin;

create table if not exists public.invite_codes (
    code text primary key,
    created_by uuid not null references auth.users(id) on delete cascade,
    child_ids uuid[] not null check (cardinality(child_ids) > 0),
    role text not null default 'guardian' check (role in ('guardian', 'child')),
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default now() + interval '30 days',
    used_by uuid references auth.users(id) on delete set null,
    used_at timestamptz,
    revoked_at timestamptz
);
-- It was seven days at first.
alter table public.invite_codes alter column expires_at set default now() + interval '30 days';
create index if not exists invite_codes_creator_idx on public.invite_codes (created_by);

alter table public.invite_codes enable row level security;
revoke all on public.invite_codes from anon, authenticated;
grant select on public.invite_codes to authenticated;

-- Only whoever made it, and only for children they still share.
drop policy if exists "Creators see their invite codes" on public.invite_codes;
create policy "Creators see their invite codes"
on public.invite_codes for select
to authenticated
using (
    created_by = auth.uid()
    and exists (select 1 from public.user_children link
                 where link.child_id = any (child_ids) and link.user_id = auth.uid())
);

-- Wrong guesses. Nobody reads this but the function below.
create table if not exists public.invite_code_misses (
    user_id uuid not null references auth.users(id) on delete cascade,
    created_at timestamptz not null default now()
);
create index if not exists invite_code_misses_idx on public.invite_code_misses (user_id, created_at);
alter table public.invite_code_misses enable row level security;
revoke all on public.invite_code_misses from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Making one
-- ---------------------------------------------------------------------------

create or replace function public.create_invite_code(p_children uuid[], p_role text default 'guardian')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    children uuid[] := array(select distinct id from unnest(p_children) id where id is not null order by id);
    -- Without those that look alike: 0 and O, 1, I and L.
    letters constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    bytes bytea;
    made public.invite_codes%rowtype;
begin
    if me is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;
    if cardinality(children) = 0 or p_role is null or p_role not in ('guardian', 'child')
       or exists (select 1 from unnest(children) child(id)
                   where not public.is_child_guardian(child.id) or public.am_kid_of(child.id)) then
        return jsonb_build_object('status', 'not_allowed');
    end if;

    -- The same one again, as long as it is good for a while.
    select * into made from public.invite_codes open
     where open.created_by = me and open.child_ids = children and open.role = p_role
       and open.used_at is null and open.revoked_at is null
       and open.expires_at > now() + interval '1 day'
     order by open.expires_at desc limit 1;

    while made.code is null loop
        -- The first six bytes of a random uuid are all random.
        bytes := uuid_send(gen_random_uuid());
        insert into public.invite_codes (code, created_by, child_ids, role)
        values ((select string_agg(substr(letters, get_byte(bytes, place) % length(letters) + 1, 1), '')
                   from generate_series(0, 5) place),
                me, children, p_role)
        on conflict (code) do nothing
        returning * into made;
    end loop;

    return jsonb_build_object('status', 'created', 'code', made.code, 'expires_at', made.expires_at);
end;
$$;
revoke all on function public.create_invite_code(uuid[], text) from public, anon;
grant execute on function public.create_invite_code(uuid[], text) to authenticated;

create or replace function public.revoke_invite_code(p_code text)
returns void
language sql
security definer
set search_path = ''
as $$
    update public.invite_codes set revoked_at = now()
     where code = p_code and created_by = auth.uid() and used_at is null and revoked_at is null;
$$;
revoke all on function public.revoke_invite_code(text) from public, anon;
grant execute on function public.revoke_invite_code(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Typing it in
-- ---------------------------------------------------------------------------

-- Makes an ordinary invite for each child. It is answered like any other.
create or replace function public.use_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    found_code public.invite_codes%rowtype;
    wanted text := regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g');
    my_name text;
    open_children uuid[];
begin
    if me is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;
    -- One at a time for each account, so that the misses are counted right.
    perform pg_advisory_xact_lock(hashtextextended('use_invite_code' || me::text, 0));
    delete from public.invite_code_misses where user_id = me and created_at < now() - interval '1 hour';
    if (select count(*) from public.invite_code_misses where user_id = me) >= 10 then
        return jsonb_build_object('status', 'too_many');
    end if;

    select * into found_code from public.invite_codes where code = wanted for update;

    -- Typed in again, before it was answered.
    if found_code.used_by = me and exists (
        select 1 from public.child_guardian_invites invite
         where invite.invited_user_id = me and invite.status = 'pending'
           and invite.child_id = any (found_code.child_ids)
    ) then
        return jsonb_build_object('status', 'opened');
    end if;

    -- Whoever made it may have left a child since.
    select array_agg(child.id) into open_children
      from unnest(found_code.child_ids) child(id)
     where exists (select 1 from public.user_children link
                    where link.child_id = child.id and link.user_id = found_code.created_by)
       and not public.is_kid_of(child.id, found_code.created_by);

    if found_code.code is null or found_code.used_at is not null or found_code.revoked_at is not null
       or found_code.expires_at <= now() or open_children is null then
        insert into public.invite_code_misses (user_id) values (me);
        return jsonb_build_object('status', 'not_found');
    end if;

    if found_code.created_by = me then
        return jsonb_build_object('status', 'own');
    end if;

    select array_agg(child.id) into open_children
      from unnest(open_children) child(id)
     where not exists (select 1 from public.user_children link
                        where link.child_id = child.id and link.user_id = me);
    if open_children is null then
        return jsonb_build_object('status', 'already_guardian');
    end if;

    -- What the guardians see until it is answered: no e-mail that was never given.
    select coalesce('@' || nullif(profile.username, ''), profile.display_name) into my_name
      from public.user_profiles profile where profile.user_id = me;

    perform set_config('doplan.invite_role', found_code.role, true);
    insert into public.child_guardian_invites (child_id, invited_by, invited_user_id, email)
    select child.id, found_code.created_by, me, coalesce(my_name, '')
      from unnest(open_children) child(id)
    on conflict (child_id, invited_user_id) do update
        set status = 'pending', invited_by = excluded.invited_by, email = excluded.email,
            responded_at = null, created_at = now();
    perform set_config('doplan.invite_role', '', true);

    update public.invite_codes set used_by = me, used_at = now() where code = found_code.code;
    return jsonb_build_object('status', 'opened');
end;
$$;
revoke all on function public.use_invite_code(text) from public, anon;
grant execute on function public.use_invite_code(text) to authenticated;

commit;

notify pgrst, 'reload schema';
