-- DOP-99: repair invalid child birth dates and stop new ones being written.
--
-- Earlier builds accepted a free-text birthday, so rows can contain values such
-- as '0000-00-00', '31/12/1999' or 'Invalid Date'. The app cannot parse those
-- and showed "Invalid Date / NaN years old" on the child screens. This script
-- normalises them to NULL and adds a constraint so the next bad value fails
-- loudly instead of silently corrupting the family data.
--
-- Apply from the Supabase SQL editor (or `psql`). Safe to run more than once.

create or replace function public.doplan_is_valid_birth_date(value text)
returns boolean
language plpgsql
immutable
strict
as $$
begin
  -- ISO shape first: anything else (including zero dates) is rejected without
  -- risking a cast error.
  if value !~ '^\d{4}-[0-1][0-9]-[0-3][0-9]$' then
    return false;
  end if;

  -- A real calendar date inside a plausible range for a child.
  return value::date between date '1900-01-01' and date '2100-01-01';
exception
  when others then
    return false;
end;
$$;

do $$
declare
  column_type text;
  cleaned integer;
begin
  select data_type
    into column_type
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'children'
     and column_name = 'date_of_birth';

  if column_type is null then
    raise exception 'public.children.date_of_birth does not exist';
  end if;

  -- Normalise anything the app cannot read. `::text` keeps this working whether
  -- the column is a date or a text column left over from the first schema.
  update public.children
     set date_of_birth = null
   where date_of_birth is not null
     and not public.doplan_is_valid_birth_date(date_of_birth::text);

  get diagnostics cleaned = row_count;
  raise notice 'DOP-99: cleared % invalid child birth date(s)', cleaned;

  alter table public.children
    drop constraint if exists children_date_of_birth_valid;

  if column_type in ('text', 'character varying') then
    alter table public.children
      add constraint children_date_of_birth_valid
      check (
        date_of_birth is null
        or public.doplan_is_valid_birth_date(date_of_birth)
      );
  else
    alter table public.children
      add constraint children_date_of_birth_valid
      check (
        date_of_birth is null
        or date_of_birth between date '1900-01-01' and date '2100-01-01'
      );
  end if;
end;
$$;
