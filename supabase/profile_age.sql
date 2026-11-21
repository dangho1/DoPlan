-- DOP-107: derive `user_profiles.age` from `birth_date`.
--
-- The column was written once at signup, so it went stale and could disagree
-- with the birthday shown next to it. A trigger now recomputes it whenever the
-- birthday changes (and on insert), and a backfill fixes existing rows. The
-- app also derives the label at render time; the column stays for sorting and
-- legacy queries.
--
-- Run after supabase/base_schema.sql. Idempotent.

alter table public.user_profiles
    drop constraint if exists user_profiles_age_check;

alter table public.user_profiles
    add constraint user_profiles_age_check
    check (age >= 0 and age <= 120);

create or replace function public.sync_profile_age()
returns trigger
language plpgsql
as $$
begin
    if new.birth_date is not null then
        new.age := greatest(
            0,
            date_part('year', age(current_date, new.birth_date))
        )::integer;
    end if;

    return new;
end;
$$;

drop trigger if exists sync_profile_age on public.user_profiles;
create trigger sync_profile_age
before insert or update of birth_date on public.user_profiles
for each row execute function public.sync_profile_age();

-- Backfill rows whose stored age no longer matches the birthday.
update public.user_profiles
   set age = greatest(0, date_part('year', age(current_date, birth_date)))::integer
 where birth_date is not null
   and age is distinct from greatest(
       0,
       date_part('year', age(current_date, birth_date))
   )::integer;

notify pgrst, 'reload schema';
