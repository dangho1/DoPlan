-- The youngest that may have an account of their own.
--
-- 13 years, and more in countries where the law asks for a parent's consent up
-- to a higher age. The app asks for the birthday and the country and says so
-- itself. This stops an account that is made, or a birthday that is changed,
-- without going through the app. The same list is in lib/minimumAge.ts.
--
-- Nobody who already has an account is affected, unless their birthday is
-- changed. Accounts made with Apple or Google have no birthday to begin with:
-- the app asks for it before it lets them in.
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

-- A new account that says how old it is.
create or replace function public.check_new_account_age()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    born date;
begin
    begin
        born := nullif(new.raw_user_meta_data ->> 'birth_date', '')::date;
    exception when others then
        -- Not a date. That is not for this to stop.
        return new;
    end;
    -- A day of grace, as it may already be tomorrow where they are.
    if born > current_date + 1
              - make_interval(years => public.minimum_age(new.raw_user_meta_data ->> 'country')) then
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

-- A birthday that is given later, or changed.
create or replace function public.check_profile_age()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    country text;
begin
    if new.birth_date is null
       or (tg_op = 'UPDATE' and new.birth_date is not distinct from old.birth_date) then
        return new;
    end if;
    select account.raw_user_meta_data ->> 'country' into country
      from auth.users account where account.id = new.user_id;
    if new.birth_date > current_date + 1
                        - make_interval(years => public.minimum_age(country)) then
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
