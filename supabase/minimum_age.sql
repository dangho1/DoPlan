-- The youngest that may have an account of their own.
--
-- 13 years, and more in countries where the law asks for a parent's consent up
-- to a higher age. The app asks for the birthday and the country and says so
-- itself. This stops an account that is made, or a birthday that is changed,
-- without going through the app. The same list is in lib/minimumAge.ts.
--
-- `account_onboarding` says who has answered both. Only the database writes it:
-- what is saved with the account itself can be changed by whoever owns it. An
-- account that signs up with both gets its row at once. Those made with Apple or
-- Google, or without one of the two, get it from complete_onboarding(), which
-- looks at the country and the birthday together. The app lets nobody in
-- without it.
--
-- Accounts from before this file are let through (`exempt`), and are only
-- affected if their birthday is changed. That happens once, when the table is
-- made, so running the file again exempts nobody new.
--
-- After base_schema.sql. Idempotent.

begin;

create or replace function public.minimum_age(p_country text)
returns integer
language sql
immutable
set search_path = ''
as $$
    select case
        when p_country in ('AT', 'BG', 'CA', 'CN', 'CY', 'ES', 'IT', 'KR', 'LT') then 14
        when p_country in ('CZ', 'DK', 'FR', 'GF', 'GP', 'GR', 'MQ', 'NO', 'RE', 'SI', 'YT') then 15
        when p_country in ('DE', 'HR', 'HU', 'IE', 'LI', 'LU', 'NL', 'PL', 'RO', 'SK') then 16
        when p_country in ('IN') then 18
        else 13
    end;
$$;
revoke all on function public.minimum_age(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Who has answered
-- ---------------------------------------------------------------------------

do $$
begin
    if to_regclass('public.account_onboarding') is null then
        create table public.account_onboarding (
            user_id uuid primary key references auth.users(id) on delete cascade,
            country text,
            exempt boolean not null default false,
            completed_at timestamptz not null default now(),
            check (exempt or country is not null)
        );
        insert into public.account_onboarding (user_id, country, exempt)
        select account.id, nullif(account.raw_user_meta_data ->> 'country', ''), true
          from auth.users account;
    end if;
end;
$$;

alter table public.account_onboarding enable row level security;
revoke all on public.account_onboarding from public, anon, authenticated;
grant select on public.account_onboarding to authenticated;

drop policy if exists "People see their own onboarding" on public.account_onboarding;
create policy "People see their own onboarding"
on public.account_onboarding for select
to authenticated
using (user_id = auth.uid());

create or replace function public.is_country_code(p_country text)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select coalesce(p_country ~ '^[A-Z]{2}$', false);
$$;
revoke all on function public.is_country_code(text) from public, anon, authenticated;

-- A birthday somebody can have, or null.
create or replace function public.read_birth_date(p_value text)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
    born date;
begin
    if p_value is null or p_value !~ '^\d{4}-\d{2}-\d{2}$' then
        return null;
    end if;
    born := p_value::date;
    -- A day of grace, as it may already be tomorrow where they are.
    if born > current_date + 1 or born < current_date - interval '121 years' then
        return null;
    end if;
    return born;
exception when others then
    return null;
end;
$$;
revoke all on function public.read_birth_date(text) from public, anon, authenticated;

create or replace function public.is_too_young(p_born date, p_country text)
returns boolean
language sql
stable
set search_path = ''
as $$
    select p_born > current_date + 1 - make_interval(years => public.minimum_age(p_country));
$$;
revoke all on function public.is_too_young(date, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- New accounts
-- ---------------------------------------------------------------------------

-- One without a birthday is let in here, as Apple and Google do not tell it, but
-- has not answered until complete_onboarding() says so.
create or replace function public.check_new_account_age()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    given text := nullif(new.raw_user_meta_data ->> 'birth_date', '');
    born date := public.read_birth_date(given);
begin
    if given is not null and born is null then
        raise exception 'invalid_birth_date' using errcode = 'P0001';
    end if;
    if public.is_too_young(born, new.raw_user_meta_data ->> 'country') then
        raise exception 'too_young' using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.check_new_account_age() from public, anon, authenticated;

drop trigger if exists check_new_account_age on auth.users;
create trigger check_new_account_age
before insert on auth.users
for each row execute function public.check_new_account_age();

create or replace function public.note_onboarding()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if public.read_birth_date(new.raw_user_meta_data ->> 'birth_date') is not null
       and public.is_country_code(new.raw_user_meta_data ->> 'country') then
        insert into public.account_onboarding (user_id, country)
        values (new.id, new.raw_user_meta_data ->> 'country')
        on conflict (user_id) do nothing;
    end if;
    return null;
end;
$$;
revoke all on function public.note_onboarding() from public, anon, authenticated;

drop trigger if exists note_onboarding on auth.users;
create trigger note_onboarding
after insert on auth.users
for each row execute function public.note_onboarding();

-- The country and the birthday at once, for an account that came without them.
create or replace function public.complete_onboarding(p_country text, p_birth_date text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    born date := public.read_birth_date(p_birth_date);
begin
    if me is null then
        return jsonb_build_object('status', 'not_authenticated');
    end if;
    -- Answered on another phone. It is only asked once.
    if exists (select 1 from public.account_onboarding done where done.user_id = me) then
        return jsonb_build_object('status', 'completed');
    end if;
    if not public.is_country_code(p_country) then
        return jsonb_build_object('status', 'invalid_country');
    end if;
    if born is null then
        return jsonb_build_object('status', 'invalid_birth_date');
    end if;
    if public.is_too_young(born, p_country) then
        return jsonb_build_object('status', 'too_young', 'age', public.minimum_age(p_country));
    end if;

    -- First, so that the check of the birthday below knows the country.
    insert into public.account_onboarding (user_id, country) values (me, p_country)
    on conflict (user_id) do nothing;
    update public.user_profiles set birth_date = born where user_id = me;
    if not found then
        raise exception 'no_profile' using errcode = 'P0001';
    end if;
    return jsonb_build_object('status', 'completed');
end;
$$;
revoke all on function public.complete_onboarding(text, text) from public, anon;
grant execute on function public.complete_onboarding(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A birthday that is given later, or changed
-- ---------------------------------------------------------------------------

create or replace function public.check_profile_age()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    country text;
    has_birthday boolean;
begin
    if new.birth_date is null
       or (tg_op = 'UPDATE' and new.birth_date is not distinct from old.birth_date) then
        return new;
    end if;
    select coalesce((select done.country from public.account_onboarding done
                      where done.user_id = new.user_id),
                    account.raw_user_meta_data ->> 'country'),
           nullif(account.raw_user_meta_data ->> 'birth_date', '') is not null
      into country, has_birthday
      from auth.users account where account.id = new.user_id;
    -- A new account whose birthday is not known gets a made-up one to begin with.
    if tg_op = 'INSERT' and not coalesce(has_birthday, false) then
        return new;
    end if;
    if public.is_too_young(new.birth_date, country) then
        raise exception 'too_young' using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function public.check_profile_age() from public, anon, authenticated;

drop trigger if exists check_profile_age on public.user_profiles;
create trigger check_profile_age
before insert or update of birth_date on public.user_profiles
for each row execute function public.check_profile_age();

commit;

notify pgrst, 'reload schema';
