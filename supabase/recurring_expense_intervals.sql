-- Recurring expenses at any interval: every week, every other week, every third
-- month, once a year and so on. Until now they were always once a month.
--
-- * `start_date` is the first time it is due, and the rest are counted from it:
--   every `interval_count` `interval_unit`.
-- * add_due_recurring_expenses() adds what has become due since last time, also
--   when nobody has opened the app for a while. An expense somebody removed
--   does not come back.
-- * They are split like any other expense (`shared_with`, `share_weights`).
-- * Older app versions only know "once a month", and still handle those.
--
-- Run after expenses_extras.sql and expense_payments.sql. Idempotent.

begin;

alter table public.recurring_expenses
    add column if not exists interval_unit text not null default 'month',
    add column if not exists interval_count integer not null default 1,
    -- Everything due up to and including this day has been added.
    add column if not exists added_until date,
    -- As in public.expenses.
    add column if not exists shared_with uuid[],
    add column if not exists share_weights jsonb;

alter table public.recurring_expenses drop constraint if exists recurring_expenses_interval_check;
alter table public.recurring_expenses add constraint recurring_expenses_interval_check
    check (interval_unit in ('day', 'week', 'month', 'year') and interval_count between 1 and 99);

alter table public.recurring_expenses drop constraint if exists recurring_expenses_shares_check;
alter table public.recurring_expenses add constraint recurring_expenses_shares_check
    check ((shared_with is null or cardinality(shared_with) > 0)
           and (share_weights is null or jsonb_typeof(share_weights) = 'object'));

-- Older app versions send the day of the month and today's date. For the other
-- intervals the day of the month means nothing; see skip_unknown_interval().
create or replace function public.set_recurring_expense_start()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if new.interval_unit <> 'month' or new.interval_count <> 1 then
        new.day_of_month := 28;
    elsif new.day_of_month <> least(extract(day from new.start_date)::integer, 28) then
        new.start_date := date_trunc('month', new.start_date)::date + new.day_of_month - 1;
    end if;
    return new;
end;
$$;

drop trigger if exists set_recurring_expense_start on public.recurring_expenses;
create trigger set_recurring_expense_start
before insert or update on public.recurring_expenses
for each row execute function public.set_recurring_expense_start();

-- The ones that exist: this also gives them their right start (see above). What
-- was added before this month is left as it is.
update public.recurring_expenses template
   set added_until = date_trunc('month', current_date)::date - 1
 where template.added_until is null
   and exists (select 1 from public.expenses e where e.recurring_expense_id = template.id);
update public.recurring_expenses set start_date = start_date where added_until is null;

-- An older app version would add every template once a month, whatever its
-- interval. It says the first of the month and dates it the 28th.
create or replace function public.skip_unknown_interval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.recurring_period is distinct from new.date
       and exists (select 1 from public.recurring_expenses template
                    where template.id = new.recurring_expense_id
                      and (template.interval_unit <> 'month' or template.interval_count <> 1)) then
        return null;
    end if;
    return new;
end;
$$;

drop trigger if exists skip_unknown_interval on public.expenses;
create trigger skip_unknown_interval
before insert on public.expenses
for each row when (new.recurring_expense_id is not null)
execute function public.skip_unknown_interval();

-- `p_today` is the day where the caller is.
create or replace function public.add_due_recurring_expenses(p_child uuid, p_today date)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    template public.recurring_expenses%rowtype;
    today date := least(p_today, current_date + 1);
    due date;
    step integer;
    added integer := 0;
begin
    if today is null or not exists (select 1 from public.user_children link
                    where link.child_id = p_child and link.user_id = auth.uid()) then
        return 0;
    end if;

    for template in
        select * from public.recurring_expenses
         where child_id = p_child and is_active and start_date <= today
           and coalesce(added_until < today, true)
         for update
    loop
        step := 0;
        loop
            -- From the first day every time: the 31st stays the 31st after February.
            due := (template.start_date
                    + step * template.interval_count * ('1 ' || template.interval_unit)::interval)::date;
            exit when due > today;
            step := step + 1;
            continue when due <= template.added_until or due < today - 366;

            insert into public.expenses
                (child_id, user_id, description, amount, category, date, payer, payer_user_id,
                 recurring_expense_id, recurring_period, paid, shared_with, share_weights)
            values
                (template.child_id, template.user_id, template.description, template.amount,
                 template.category, due, template.payer, template.payer_user_id, template.id,
                 -- The first of the month is what older versions look for.
                 case when template.interval_unit = 'month' and template.interval_count = 1
                      then date_trunc('month', due)::date else due end,
                 false, template.shared_with, template.share_weights)
            on conflict do nothing;
            if found then added := added + 1; end if;
        end loop;
        update public.recurring_expenses set added_until = today where id = template.id;
    end loop;
    return added;
end;
$$;

revoke all on function public.set_recurring_expense_start() from public, anon, authenticated;
revoke all on function public.skip_unknown_interval() from public, anon, authenticated;
revoke all on function public.add_due_recurring_expenses(uuid, date) from public, anon;
grant execute on function public.add_due_recurring_expenses(uuid, date) to authenticated;

commit;

notify pgrst, 'reload schema';
