-- DOP-95: versioned base schema + RLS policies.
--
-- `children`, `user_children`, `calendar_events` and `user_profiles` were
-- created in the Supabase dashboard and never committed, so nobody could
-- review them. Worse, the first three had **Row Level Security disabled** while
-- `anon` and `authenticated` held full table privileges — anyone holding the
-- anon key that ships inside the app could read and write every family's data.
--
-- This file is the authoritative definition of those four tables. It is
-- idempotent: safe to run on the existing project and safe on a fresh one.
-- Extracted from the live project on 2026-11-21.
--
-- Run it in the Supabase SQL editor (service role). Afterwards, refresh the
-- generated types with `npm run codegen`.
--
-- Manual follow-up: none beyond running the file and regenerating types.
-- Verify with the checks at the bottom.

create extension if not exists "uuid-ossp" with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.children (
    id uuid primary key default extensions.uuid_generate_v4(),
    name text not null,
    -- Stored as text for historical reasons; DOP-99 constrains it to ISO dates.
    date_of_birth text,
    created_at timestamptz default now(),
    avatar_url text,
    color text,
    currency text default 'SEK'::text,
    -- DOP-95: the guardian who created the row. Lets INSERT ... RETURNING work
    -- under RLS before the user_children link exists, and gives orphaned rows
    -- an owner to clean up.
    created_by uuid default auth.uid() references auth.users(id) on delete set null
);

create table if not exists public.user_children (
    id uuid primary key default extensions.uuid_generate_v4(),
    user_id uuid not null references auth.users(id) on delete cascade,
    child_id uuid not null references public.children(id) on delete cascade,
    created_at timestamptz default now()
);

create table if not exists public.calendar_events (
    id uuid primary key default gen_random_uuid(),
    child_id uuid references public.children(id),
    user_id uuid references auth.users(id),
    start_time timestamptz not null,
    end_time timestamptz not null,
    event_type text,
    location text,
    notes text,
    created_at timestamptz default now(),
    activity_name text
);

create table if not exists public.user_profiles (
    id uuid primary key default extensions.uuid_generate_v4(),
    user_id uuid not null unique references auth.users(id) on delete cascade,
    display_name text not null,
    first_name text not null,
    last_name text not null,
    email text not null,
    birth_date date not null,
    age integer not null,
    phone_number text,
    avatar_url text,
    is_online boolean default false,
    last_seen timestamptz,
    is_searchable boolean default true,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    username text not null,
    color text,
    constraint user_profiles_age_check check (age > 0 and age <= 120),
    constraint valid_email check (email ~ '^[^@]+@[^@]+\.[^@]+$'::text)
);

-- ---------------------------------------------------------------------------
-- Bring an existing project up to date
-- ---------------------------------------------------------------------------

alter table public.children
    add column if not exists created_by uuid
    references auth.users(id) on delete set null;

alter table public.children
    alter column created_by set default auth.uid();

-- Existing rows: attribute them to their earliest linked guardian.
update public.children c
   set created_by = link.user_id
  from (
        select distinct on (child_id) child_id, user_id
          from public.user_children
         order by child_id, created_at
       ) link
 where c.id = link.child_id
   and c.created_by is null;

-- Constraints and indexes that may not exist yet on older projects.
do $$
begin
    if not exists (
        select 1 from pg_constraint
         where conname = 'user_profiles_user_id_key'
           and conrelid = 'public.user_profiles'::regclass
    ) then
        alter table public.user_profiles
            add constraint user_profiles_user_id_key unique (user_id);
    end if;

    if not exists (
        select 1 from pg_constraint
         where conname = 'user_profiles_age_check'
           and conrelid = 'public.user_profiles'::regclass
    ) then
        alter table public.user_profiles
            add constraint user_profiles_age_check check (age > 0 and age <= 120);
    end if;

    if not exists (
        select 1 from pg_constraint
         where conname = 'valid_email'
           and conrelid = 'public.user_profiles'::regclass
    ) then
        alter table public.user_profiles
            add constraint valid_email check (email ~ '^[^@]+@[^@]+\.[^@]+$'::text);
    end if;
end;
$$;

create index if not exists idx_user_children_user_id on public.user_children (user_id);
create index if not exists idx_user_children_child_id on public.user_children (child_id);
create index if not exists idx_user_profiles_user_id on public.user_profiles (user_id);
create index if not exists idx_user_profiles_email on public.user_profiles (email);
create index if not exists idx_user_profiles_display_name on public.user_profiles (display_name);
create index if not exists idx_user_profiles_is_searchable on public.user_profiles (is_searchable);
create unique index if not exists user_profiles_username_unique_idx on public.user_profiles (username);

-- ---------------------------------------------------------------------------
-- Helper: is the caller a guardian of this child?
--
-- SECURITY DEFINER on purpose: a policy on user_children that queries
-- user_children would recurse. Running as the owner bypasses RLS, and the
-- function only ever answers a yes/no question about auth.uid().
-- ---------------------------------------------------------------------------

create or replace function public.is_child_guardian(target_child uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
          from public.user_children
         where child_id = target_child
           and user_id = auth.uid()
    );
$$;

revoke all on function public.is_child_guardian(uuid) from public;
grant execute on function public.is_child_guardian(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.children enable row level security;
alter table public.user_children enable row level security;
alter table public.calendar_events enable row level security;
alter table public.user_profiles enable row level security;

-- The app is signed-in only; the anon key must not reach family data.
revoke all on public.children from anon;
revoke all on public.user_children from anon;
revoke all on public.calendar_events from anon;
revoke all on public.user_profiles from anon;

grant select, insert, update, delete on public.children to authenticated;
grant select, insert, update, delete on public.user_children to authenticated;
grant select, insert, update, delete on public.calendar_events to authenticated;
grant select, insert, update, delete on public.user_profiles to authenticated;

-- children ------------------------------------------------------------------

drop policy if exists "Guardians can view their children" on public.children;
create policy "Guardians can view their children"
on public.children for select
to authenticated
using (created_by = auth.uid() or public.is_child_guardian(id));

drop policy if exists "Users can create children" on public.children;
create policy "Users can create children"
on public.children for insert
to authenticated
with check (created_by = auth.uid());

drop policy if exists "Guardians can update their children" on public.children;
create policy "Guardians can update their children"
on public.children for update
to authenticated
using (public.is_child_guardian(id))
with check (public.is_child_guardian(id));

drop policy if exists "Guardians can delete their children" on public.children;
create policy "Guardians can delete their children"
on public.children for delete
to authenticated
using (public.is_child_guardian(id));

-- user_children -------------------------------------------------------------

drop policy if exists "Guardians can view the guardian list" on public.user_children;
create policy "Guardians can view the guardian list"
on public.user_children for select
to authenticated
using (public.is_child_guardian(child_id));

drop policy if exists "Users can add guardians" on public.user_children;
create policy "Users can add guardians"
on public.user_children for insert
to authenticated
with check (
    user_id = auth.uid()
    -- DOP-96 replaces the silent grant with an invite/accept flow. Until then
    -- a guardian may still add a co-parent directly.
    or public.is_child_guardian(child_id)
);

drop policy if exists "Guardians can remove guardians" on public.user_children;
create policy "Guardians can remove guardians"
on public.user_children for delete
to authenticated
using (user_id = auth.uid() or public.is_child_guardian(child_id));

-- calendar_events -----------------------------------------------------------

drop policy if exists "Guardians can view events" on public.calendar_events;
create policy "Guardians can view events"
on public.calendar_events for select
to authenticated
using (
    (child_id is not null and public.is_child_guardian(child_id))
    or (child_id is null and user_id = auth.uid())
);

drop policy if exists "Guardians can create events" on public.calendar_events;
create policy "Guardians can create events"
on public.calendar_events for insert
to authenticated
with check (
    (child_id is not null and public.is_child_guardian(child_id))
    or (child_id is null and user_id = auth.uid())
);

drop policy if exists "Guardians can update events" on public.calendar_events;
create policy "Guardians can update events"
on public.calendar_events for update
to authenticated
using (
    (child_id is not null and public.is_child_guardian(child_id))
    or (child_id is null and user_id = auth.uid())
)
with check (
    (child_id is not null and public.is_child_guardian(child_id))
    or (child_id is null and user_id = auth.uid())
);

drop policy if exists "Guardians can delete events" on public.calendar_events;
create policy "Guardians can delete events"
on public.calendar_events for delete
to authenticated
using (
    (child_id is not null and public.is_child_guardian(child_id))
    or (child_id is null and user_id = auth.uid())
);

-- user_profiles -------------------------------------------------------------
-- Behaviour unchanged except that anonymous visitors can no longer read the
-- searchable profile directory (DOP-91 tightens this further).
--
-- NOTE: supabase/profile_privacy.sql replaces the two SELECT policies below
-- with a "connected profiles only" model and adds public.profile_directory.
-- Apply that file after this one; it is the current privacy model.

drop policy if exists "Users can view their own profile" on public.user_profiles;
create policy "Users can view their own profile"
on public.user_profiles for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can view all searchable profiles" on public.user_profiles;
create policy "Users can view all searchable profiles"
on public.user_profiles for select
to authenticated
using (is_searchable = true or auth.uid() = user_id);

drop policy if exists "Searchable profiles are viewable by authenticated users" on public.user_profiles;
drop policy if exists "Users can insert their own profile" on public.user_profiles;
create policy "Users can insert their own profile"
on public.user_profiles for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own profile" on public.user_profiles;
create policy "Users can update their own profile"
on public.user_profiles for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own profile" on public.user_profiles;
create policy "Users can delete their own profile"
on public.user_profiles for delete
to authenticated
using (auth.uid() = user_id);

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Verification (run manually after applying)
-- ---------------------------------------------------------------------------
--
-- 1. Every base table must report row level security = true:
--
--    select relname, relrowsecurity
--      from pg_class
--     where relnamespace = 'public'::regnamespace
--       and relname in ('children','user_children','calendar_events','user_profiles');
--
-- 2. As an authenticated user, you should see only your family:
--
--    begin;
--    set local role authenticated;
--    set local request.jwt.claims = '{"sub":"<your-user-id>"}';
--    select count(*) from public.children;          -- your children only
--    select count(*) from public.calendar_events;   -- your families' events
--    rollback;
--
-- 3. As anon, everything must fail:
--
--    begin;
--    set local role anon;
--    select count(*) from public.children;          -- permission denied
--    rollback;
