-- Costs that are not about a child: rent, food, or something of your own.
--
-- * A row in `expenses` or `recurring_expenses` without a child is seen only by
--   those it is about: who paid, who shares it (`shared_with`, always filled in)
--   and who added it. It has its currency on the row, as there is no child to
--   take it from.
-- * It can be shared with those who share a child with you and with friends who
--   have said yes. Only whoever paid can change or remove it, as for a child.
-- * The app calls all of them in one currency by one id (`shared_cost_id()`),
--   and sends that where it would send a child's. It is translated here, so that
--   the rest works as for a child, and one payment can cover both kinds.
-- * What is only your own goes with your account. What is shared stays until
--   nobody it is about is left.
--
-- Run after expenses_extras.sql, expense_payments.sql, change_settings.sql,
-- recurring_expense_intervals.sql, child_accounts.sql and family_safety.sql. Run
-- it again after re-running expense_payments.sql. Idempotent.

begin;

-- ---------------------------------------------------------------------------
-- The id that stands in for a child
-- ---------------------------------------------------------------------------

-- 'SEK' is 00000000-0000-4000-8000-53454b000000. lib/sharedCosts.ts has the same.
create or replace function public.shared_cost_id(p_currency text)
returns uuid
language sql
immutable
set search_path = ''
as $$
    select ('00000000-0000-4000-8000-' || encode(convert_to(p_currency, 'UTF8'), 'hex') || '000000')::uuid;
$$;

-- The currency, or null when it is a child.
create or replace function public.shared_cost_currency(p_id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
    select case when p_id::text ~ '^00000000-0000-4000-8000-(4[1-9a-f]|5[0-9a])(4[1-9a-f]|5[0-9a])(4[1-9a-f]|5[0-9a])000000$'
                then convert_from(decode(substr(p_id::text, 25, 6), 'hex'), 'UTF8') end;
$$;

grant execute on function public.shared_cost_id(text) to authenticated;
grant execute on function public.shared_cost_currency(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Costs without a child
-- ---------------------------------------------------------------------------

alter table public.expenses alter column child_id drop not null;
alter table public.recurring_expenses alter column child_id drop not null;

alter table public.expenses
    add column if not exists currency text,
    -- Filled in only for what is nobody else's.
    add column if not exists own_user_id uuid
        generated always as (
            case when child_id is null and shared_with <@ array[user_id]
                      and coalesce(payer_user_id, user_id) = user_id then user_id end) stored
        references auth.users(id) on delete cascade;
alter table public.recurring_expenses
    add column if not exists currency text,
    -- Nobody is left to say that it should go on.
    add column if not exists own_user_id uuid
        generated always as (case when child_id is null then user_id end) stored
        references auth.users(id) on delete cascade;

alter table public.expenses drop constraint if exists expenses_without_child_check;
alter table public.expenses add constraint expenses_without_child_check
    check (child_id is not null
           or (shared_with is not null and currency is not null and currency ~ '^[A-Z]{3}$'));
alter table public.recurring_expenses drop constraint if exists recurring_expenses_without_child_check;
alter table public.recurring_expenses add constraint recurring_expenses_without_child_check
    check (child_id is not null
           or (shared_with is not null and currency is not null and currency ~ '^[A-Z]{3}$'));

create index if not exists expenses_shared_with_idx
    on public.expenses using gin (shared_with) where child_id is null;
create index if not exists expenses_own_idx
    on public.expenses (own_user_id) where own_user_id is not null;
create index if not exists recurring_expenses_own_idx
    on public.recurring_expenses (own_user_id) where own_user_id is not null;

-- Those who share a child with you, and friends who have said yes.
create or replace function public.can_share_cost_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select p_user = auth.uid() or (
        not public.has_block_with_any(array[p_user])
        and (
            exists (
                select 1 from public.user_children mine
                  join public.user_children theirs on theirs.child_id = mine.child_id
                 where mine.user_id = auth.uid() and theirs.user_id = p_user)
            or exists (
                select 1 from public.friendships friend
                 where friend.status = 'accepted'
                   and ((friend.user_id = auth.uid() and friend.friend_id = p_user)
                        or (friend.friend_id = auth.uid() and friend.user_id = p_user)))
        )
    );
$$;
revoke all on function public.can_share_cost_with(uuid) from public, anon;
grant execute on function public.can_share_cost_with(uuid) to authenticated;

-- Whoever decides: the payer, or who added it when the payer is gone.
create or replace function public.shared_cost_owner(p_payer uuid, p_author uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select account.id from auth.users account
     where account.id in (p_payer, p_author)
     order by (account.id = p_payer) desc nulls last
     limit 1;
$$;
revoke all on function public.shared_cost_owner(uuid, uuid) from public, anon;
grant execute on function public.shared_cost_owner(uuid, uuid) to authenticated;

-- Runs as the person using the app, as guard_expense() does.
create or replace function public.guard_shared_cost()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    known uuid[] := '{}';
    in_charge uuid;
begin
    if tg_op <> 'DELETE' and public.shared_cost_currency(new.child_id) is not null then
        new.currency := public.shared_cost_currency(new.child_id);
        new.child_id := null;
    end if;
    if current_user not in ('authenticated', 'anon') then
        return case when tg_op = 'DELETE' then old else new end;
    end if;

    if tg_op <> 'INSERT' then
        if tg_op = 'UPDATE' and (old.child_id is null) <> (new.child_id is null) then
            raise exception 'A cost cannot be moved to or from a child' using errcode = '42501';
        end if;
        if old.child_id is not null then
            return case when tg_op = 'DELETE' then old else new end;
        end if;
        in_charge := case when tg_table_name = 'recurring_expenses' then old.user_id
                          else public.shared_cost_owner(old.payer_user_id, old.user_id) end;
        if in_charge is not null and in_charge is distinct from auth.uid() then
            raise exception 'Only the one who paid can change this expense' using errcode = '42501';
        end if;
        if tg_op = 'DELETE' then return old; end if;
        new.user_id := old.user_id;
        -- Somebody who is in it already can stay, also when they are no longer a friend.
        known := old.shared_with || old.payer_user_id || old.user_id;
    end if;

    if new.child_id is null then
        if exists (select 1 from unnest(new.shared_with || new.payer_user_id) person(id)
                    where person.id is not null and person.id <> all (array_remove(known, null))
                      and not public.can_share_cost_with(person.id)) then
            raise exception 'A cost can only be shared with family and friends' using errcode = '42501';
        end if;
        if new.share_weights is not null
           and exists (select 1 from jsonb_object_keys(new.share_weights) key
                        where key <> all (new.shared_with::text[])) then
            raise exception 'Everybody who pays a part has to share the cost' using errcode = '42501';
        end if;
    end if;
    return new;
end;
$$;

-- Triggers go by name: this one comes before guard_expense.
drop trigger if exists a_guard_shared_cost on public.expenses;
create trigger a_guard_shared_cost
before insert or update or delete on public.expenses
for each row execute function public.guard_shared_cost();
drop trigger if exists a_guard_shared_cost on public.recurring_expenses;
create trigger a_guard_shared_cost
before insert or update or delete on public.recurring_expenses
for each row execute function public.guard_shared_cost();

do $$
declare
    tbl text;
begin
    foreach tbl in array array['expenses', 'recurring_expenses'] loop
        execute format('drop policy if exists "People see costs they are a part of" on public.%I', tbl);
        execute format('create policy "People see costs they are a part of" on public.%I
                        for select to authenticated
                        using (child_id is null
                               and (auth.uid() = any (shared_with) or auth.uid() in (payer_user_id, user_id)))', tbl);
        execute format('drop policy if exists "People add costs without a child" on public.%I', tbl);
        execute format('create policy "People add costs without a child" on public.%I
                        for insert to authenticated
                        with check (child_id is null and user_id = auth.uid())', tbl);
        -- Who may change and remove is up to guard_shared_cost().
        execute format('drop policy if exists "People change costs without a child" on public.%I', tbl);
        execute format('create policy "People change costs without a child" on public.%I
                        for update to authenticated
                        using (child_id is null
                               and (auth.uid() = any (shared_with) or auth.uid() in (payer_user_id, user_id)))
                        with check (child_id is null)', tbl);
        execute format('drop policy if exists "People remove costs without a child" on public.%I', tbl);
        execute format('create policy "People remove costs without a child" on public.%I
                        for delete to authenticated
                        using (child_id is null
                               and (auth.uid() = any (shared_with) or auth.uid() in (payer_user_id, user_id)))', tbl);
    end loop;
end;
$$;

-- What to call those you share, or have shared, costs with, also when they are
-- no longer a friend. Nothing but the name. None when the account is deleted.
create or replace function public.shared_cost_people()
returns table (user_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
    select account.id,
           coalesce(nullif(btrim(profile.first_name), ''), nullif(btrim(profile.display_name), ''))
      from (select distinct person.id
              from public.expenses cost,
                   unnest(cost.shared_with || cost.payer_user_id || cost.user_id) person(id)
             where cost.child_id is null
               and (auth.uid() = any (cost.shared_with) or auth.uid() in (cost.payer_user_id, cost.user_id))) people
      join auth.users account on account.id = people.id
      left join public.user_profiles profile on profile.user_id = account.id
     where account.id <> auth.uid();
$$;
revoke all on function public.shared_cost_people() from public, anon;
grant execute on function public.shared_cost_people() to authenticated;

-- ---------------------------------------------------------------------------
-- Those that come again
-- ---------------------------------------------------------------------------

-- As add_due_recurring_expenses(), for everything the caller is a part of.
create or replace function public.add_due_shared_costs(p_today date)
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
    if today is null or auth.uid() is null then
        return 0;
    end if;

    for template in
        select * from public.recurring_expenses
         where child_id is null and is_active and start_date <= today
           and (auth.uid() = any (shared_with) or auth.uid() in (payer_user_id, user_id))
           and coalesce(added_until < today, true)
         for update
    loop
        step := 0;
        loop
            due := (template.start_date
                    + step * template.interval_count * ('1 ' || template.interval_unit)::interval)::date;
            exit when due > today;
            step := step + 1;
            continue when due <= template.added_until or due < today - 366;

            insert into public.expenses
                (child_id, currency, user_id, description, amount, category, date, payer, payer_user_id,
                 recurring_expense_id, recurring_period, paid, shared_with, share_weights)
            values
                (null, template.currency, template.user_id, template.description, template.amount,
                 template.category, due, template.payer, template.payer_user_id, template.id,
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
revoke all on function public.add_due_shared_costs(date) from public, anon;
grant execute on function public.add_due_shared_costs(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------

-- `child_id` points at a child, so the id goes in the list of what it is about.
create or replace function public.pay_shared_cost()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if public.shared_cost_currency(new.child_id) is not null then
        new.child_ids := array[new.child_id];
        new.child_id := null;
    end if;
    new.currency := coalesce(new.currency,
        (select max(public.shared_cost_currency(several.id)) from unnest(new.child_ids) several(id)));
    return new;
end;
$$;

drop trigger if exists a_pay_shared_cost on public.expense_settlements;
create trigger a_pay_shared_cost
before insert on public.expense_settlements
for each row execute function public.pay_shared_cost();

-- Whether the caller and somebody else are in the same cost.
create or replace function public.have_shared_cost(p_from uuid, p_to uuid, p_currency text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select auth.uid() in (p_from, p_to) and exists (
        select 1 from public.expenses cost
         where cost.child_id is null and cost.currency = p_currency
           and (p_from = any (cost.shared_with) or p_from = cost.payer_user_id)
           and (p_to = any (cost.shared_with) or p_to = cost.payer_user_id));
$$;
revoke all on function public.have_shared_cost(uuid, uuid, text) from public, anon;
grant execute on function public.have_shared_cost(uuid, uuid, text) to authenticated;

-- As in expense_payments.sql, and also for what is not about a child.
drop policy if exists "Guardians record settlements" on public.expense_settlements;
create policy "Guardians record settlements"
on public.expense_settlements for insert
to authenticated
with check (
    created_by = auth.uid()
    and auth.uid() in (from_user_id, to_user_id)
    and from_user_id <> to_user_id
    and (child_id is not null or child_ids is not null or conversation_id is not null)
    and (child_id is null or 2 = (
        select count(distinct link.user_id) from public.user_children link
         where link.child_id = expense_settlements.child_id
           and link.user_id in (from_user_id, to_user_id)
    ))
    and (child_ids is null or (
        child_id is null
        and (cardinality(child_ids) > 1
             or (cardinality(child_ids) = 1 and public.shared_cost_currency(child_ids[1]) is not null))
        and not exists (
            select 1 from unnest(child_ids) as several(id)
             where case when public.shared_cost_currency(several.id) is not null
                        then currency is distinct from public.shared_cost_currency(several.id)
                             or not public.have_shared_cost(from_user_id, to_user_id,
                                                            public.shared_cost_currency(several.id))
                        else 2 is distinct from (
                            select count(distinct link.user_id) from public.user_children link
                             where link.child_id = several.id
                               and link.user_id in (from_user_id, to_user_id))
                   end
        )
    ))
    and (conversation_id is null or exists (
        select 1 from public.conversations chat
         where chat.id = conversation_id
           and chat.participant_ids @> array[from_user_id, to_user_id]
    ))
);

-- ---------------------------------------------------------------------------
-- Pushes
-- ---------------------------------------------------------------------------

-- notify_on_expense() and notify_on_expense_change() tell those who share the
-- child, and there is none here.
create or replace function public.notify_on_shared_cost()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    details text;
    ticked boolean := false;
    unticked boolean := false;
begin
    if tg_op = 'UPDATE' then
        ticked := new.paid_confirmed_by is not null and old.paid_confirmed_by is null;
        unticked := new.paid_confirmed_by is null and old.paid_confirmed_by is not null;
        if auth.uid() is null
           or not (ticked or unticked or new.amount is distinct from old.amount
                   or new.shared_with is distinct from old.shared_with
                   or new.share_weights is distinct from old.share_weights) then
            return new;
        end if;
    end if;

    select array_agg(distinct person.id)
      into recipients
      from unnest(new.shared_with || new.payer_user_id) person(id)
     where person.id is not null
       and person.id is distinct from coalesce(auth.uid(), new.user_id)
       and not public.push_muted(person.id, 'expense');
    if recipients is null then
        return new;
    end if;

    details := concat_ws(' · ', new.description,
        case when tg_op = 'UPDATE' and new.amount is distinct from old.amount
             then public.money_text(old.amount, new.currency) || ' → ' else '' end
        || public.money_text(new.amount, new.currency),
        case when tg_op = 'INSERT' then new.payer end);
    perform public.send_translated_push(
        recipients,
        case when ticked then 'Expense paid' when unticked then 'Expense no longer paid'
             when tg_op = 'INSERT' then 'New expense' else 'Expense changed' end,
        details,
        case when ticked then 'Kostnaden är betald' when unticked then 'Kostnaden är inte längre betald'
             when tg_op = 'INSERT' then 'Ny kostnad' else 'Kostnaden är ändrad' end,
        details,
        jsonb_build_object('target', 'expenses', 'childId', public.shared_cost_id(new.currency))
    );
    return new;
end;
$$;
revoke all on function public.notify_on_shared_cost() from public, anon, authenticated;

drop trigger if exists notify_on_shared_cost on public.expenses;
create trigger notify_on_shared_cost
after insert or update on public.expenses
for each row when (new.child_id is null)
execute function public.notify_on_shared_cost();

-- ---------------------------------------------------------------------------
-- Receipts
-- ---------------------------------------------------------------------------

-- 'shared/<who added it>/<file>'. The others see it by way of the cost.
drop policy if exists "People read receipts of costs they share" on storage.objects;
create policy "People read receipts of costs they share"
on storage.objects for select
to authenticated
using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = 'shared'
    and ((storage.foldername(name))[2] = auth.uid()::text
         or exists (select 1 from public.expenses cost
                     where cost.child_id is null and cost.receipt_url = objects.name))
);

drop policy if exists "People upload receipts of shared costs" on storage.objects;
create policy "People upload receipts of shared costs"
on storage.objects for insert
to authenticated
with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = 'shared'
    and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists "People delete their receipts of shared costs" on storage.objects;
create policy "People delete their receipts of shared costs"
on storage.objects for delete
to authenticated
using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = 'shared'
    and (storage.foldername(name))[2] = auth.uid()::text
);

-- ---------------------------------------------------------------------------
-- Deleting an account
-- ---------------------------------------------------------------------------

create or replace function public.clean_shared_costs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    delete from public.expenses cost
     where cost.child_id is null
       and (old.id = any (cost.shared_with) or old.id in (cost.payer_user_id, cost.user_id))
       and not exists (select 1 from auth.users account
                        where account.id = any (cost.shared_with || cost.payer_user_id || cost.user_id));
    -- The files are not a reason to keep the account.
    begin
        perform set_config('storage.allow_delete_query', 'true', true);
        delete from storage.objects file
         where file.bucket_id = 'receipts'
           and (storage.foldername(file.name))[1] = 'shared'
           and (storage.foldername(file.name))[2] = old.id::text
           and not exists (select 1 from public.expenses cost where cost.receipt_url = file.name);
    exception when others then
        raise warning 'receipts of %: %', old.id, sqlerrm;
    end;
    return null;
end;
$$;
revoke all on function public.clean_shared_costs() from public, anon, authenticated;

-- Triggers go by name: what is only their own is gone when this one runs.
drop trigger if exists z_clean_shared_costs on auth.users;
create trigger z_clean_shared_costs
after delete on auth.users
for each row execute function public.clean_shared_costs();

commit;

notify pgrst, 'reload schema';
