-- DOP-96: co-parent access becomes an invite the other person accepts.
--
-- Before: typing a guardian's e-mail in child settings inserted a user_children
-- row immediately and silently. Nobody was asked, and the other person could
-- not see or undo it.
--
-- After: a guardian sends an invite; the invitee sees it on Home and accepts or
-- declines. Only accepting creates the user_children link. Writes go through
-- SECURITY DEFINER functions because the inviter and the invitee must be able
-- to act without either of them holding direct INSERT rights on the table.
--
-- Run after supabase/base_schema.sql. Idempotent.

create table if not exists public.child_guardian_invites (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete cascade,
    invited_by uuid not null references auth.users(id) on delete cascade,
    invited_user_id uuid not null references auth.users(id) on delete cascade,
    email text not null,
    status text not null default 'pending'
        check (status in ('pending', 'accepted', 'declined', 'revoked')),
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    constraint child_guardian_invites_unique_invitee unique (child_id, invited_user_id)
);

create index if not exists child_guardian_invites_invitee_idx
    on public.child_guardian_invites (invited_user_id, status);

alter table public.child_guardian_invites enable row level security;

revoke all on public.child_guardian_invites from anon;
grant select on public.child_guardian_invites to authenticated;

-- Visible to the two sides that need it: the invitee, and current guardians of
-- the child (who see "pending" next to the form so they don't re-invite).
drop policy if exists "Invitees and guardians can view guardian invites"
    on public.child_guardian_invites;
create policy "Invitees and guardians can view guardian invites"
on public.child_guardian_invites for select
to authenticated
using (
    invited_user_id = auth.uid()
    or public.is_child_guardian(child_id)
);

-- No INSERT/UPDATE/DELETE policies on purpose: all writes go through the
-- functions below, which enforce consent and roles.

-- ---------------------------------------------------------------------------
-- Invite
-- ---------------------------------------------------------------------------

create or replace function public.invite_child_guardian(p_child uuid, p_email text)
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

    if coalesce(trim(p_email), '') = '' then
        return jsonb_build_object('status', 'invalid_email');
    end if;

    select user_id, display_name
      into invitee
      from public.user_profiles
     where lower(email) = lower(trim(p_email))
     limit 1;

    if invitee.user_id is null then
        return jsonb_build_object('status', 'not_found');
    end if;

    if invitee.user_id = caller or exists (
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
        (p_child, caller, invitee.user_id, lower(trim(p_email)))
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

revoke all on function public.invite_child_guardian(uuid, text) from public;
revoke all on function public.invite_child_guardian(uuid, text) from anon;
grant execute on function public.invite_child_guardian(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Accept / decline
-- ---------------------------------------------------------------------------

create or replace function public.respond_child_guardian_invite(
    p_invite uuid,
    p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    invite record;
begin
    if auth.uid() is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;

    select *
      into invite
      from public.child_guardian_invites
     where id = p_invite
       for update;

    if invite.id is null
       or invite.invited_user_id <> auth.uid()
       or invite.status <> 'pending' then
        return jsonb_build_object('status', 'not_found');
    end if;

    if p_accept then
        insert into public.user_children (user_id, child_id)
        select auth.uid(), invite.child_id
         where not exists (
             select 1
               from public.user_children
              where user_id = auth.uid()
                and child_id = invite.child_id
         );

        update public.child_guardian_invites
           set status = 'accepted',
               responded_at = now()
         where id = p_invite;

        return jsonb_build_object('status', 'accepted', 'child_id', invite.child_id);
    end if;

    update public.child_guardian_invites
       set status = 'declined',
           responded_at = now()
     where id = p_invite;

    return jsonb_build_object('status', 'declined');
end;
$$;

revoke all on function public.respond_child_guardian_invite(uuid, boolean) from public;
revoke all on function public.respond_child_guardian_invite(uuid, boolean) from anon;
grant execute on function public.respond_child_guardian_invite(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Revoke (the inviter changes their mind)
-- ---------------------------------------------------------------------------

create or replace function public.revoke_child_guardian_invite(p_invite uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    invite record;
begin
    if auth.uid() is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;

    select child_id, status
      into invite
      from public.child_guardian_invites
     where id = p_invite;

    if invite.child_id is null then
        return jsonb_build_object('status', 'not_found');
    end if;

    if not public.is_child_guardian(invite.child_id) then
        return jsonb_build_object('status', 'not_allowed');
    end if;

    update public.child_guardian_invites
       set status = 'revoked',
           responded_at = now()
     where id = p_invite
       and status = 'pending';

    return jsonb_build_object('status', 'revoked');
end;
$$;

revoke all on function public.revoke_child_guardian_invite(uuid) from public;
revoke all on function public.revoke_child_guardian_invite(uuid) from anon;
grant execute on function public.revoke_child_guardian_invite(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- What the invitee sees on Home
-- ---------------------------------------------------------------------------

create or replace function public.list_my_child_invites()
returns table (
    invite_id uuid,
    child_id uuid,
    child_name text,
    inviter_name text,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select
        i.id as invite_id,
        i.child_id,
        c.name as child_name,
        coalesce(nullif(p.display_name, ''), 'A guardian') as inviter_name,
        i.created_at
      from public.child_guardian_invites i
      join public.children c on c.id = i.child_id
      left join public.user_profiles p on p.user_id = i.invited_by
     where i.invited_user_id = auth.uid()
       and i.status = 'pending'
     order by i.created_at desc;
$$;

revoke all on function public.list_my_child_invites() from public;
revoke all on function public.list_my_child_invites() from anon;
grant execute on function public.list_my_child_invites() to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Verification
-- ---------------------------------------------------------------------------
--
-- 1. As guardian A, invite B:
--    select public.invite_child_guardian('<child>', '<b-email>');
-- 2. B must not gain access until accepting:
--    select count(*) from public.user_children where child_id = '<child>';
-- 3. As B, list and accept:
--    select * from public.list_my_child_invites();
--    select public.respond_child_guardian_invite('<invite>', true);
-- 4. Now the link exists, and B can see the child.
