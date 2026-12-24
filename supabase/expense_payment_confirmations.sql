-- Nobody can mark their own debt as paid.
--
-- * A payment counts when whoever was to get the money says it has arrived.
--   They get one push and answer with one tap (`answer_payment()`).
-- * An expense is ticked off, changed or deleted by whoever paid for it. When
--   the payer is not in the app: by whoever added it.
-- * The others are told when an expense gets a new amount or is ticked off.
--
-- Ticks made before this file say nothing about who made them. They are kept,
-- but the app shows them as unpaid until the payer ticks them again.
--
-- After expenses_extras.sql, expenses_payer_user_id.sql, children_currency.sql
-- and push_language.sql. Run it again after re-running expenses_extras.sql.
-- Idempotent.

begin;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------

alter table public.expense_settlements
    add column if not exists status text,
    add column if not exists answered_at timestamptz;

-- Earlier payments: only those recorded by whoever got the money are certain.
update public.expense_settlements
   set status = case when created_by = to_user_id then 'confirmed' else 'pending' end
 where status is null;

alter table public.expense_settlements alter column status set default 'pending';
alter table public.expense_settlements alter column status set not null;
alter table public.expense_settlements drop constraint if exists expense_settlements_status_check;
alter table public.expense_settlements
    add constraint expense_settlements_status_check
    check (status in ('pending', 'confirmed', 'declined'));

-- Whatever the app sends, only the receiver's own word confirms a payment.
create or replace function public.set_payment_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user in ('authenticated', 'anon') then
        if new.to_user_id = auth.uid() then
            new.status := 'confirmed';
            new.answered_at := now();
        else
            new.status := 'pending';
            new.answered_at := null;
        end if;
    end if;
    return new;
end;
$$;

drop trigger if exists set_payment_status on public.expense_settlements;
create trigger set_payment_status
before insert on public.expense_settlements
for each row execute function public.set_payment_status();

revoke update on public.expense_settlements from authenticated;

-- A confirmed payment can only be taken back by the one who paid: the receiver
-- could otherwise ask for the same money twice.
drop policy if exists "Creators delete settlements" on public.expense_settlements;
create policy "Creators delete settlements"
on public.expense_settlements for delete
to authenticated
using (
    case when status = 'confirmed' then from_user_id else created_by end = auth.uid()
);

create or replace function public.answer_payment(p_id uuid, p_received boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.expense_settlements payment
       set status = case when p_received then 'confirmed' else 'declined' end,
           answered_at = now()
     where payment.id = p_id
       and payment.to_user_id = auth.uid()
       and payment.status = 'pending'
       and exists (
           select 1 from public.user_children link
            where link.child_id = payment.child_id
              and link.user_id = auth.uid()
       );
    return case when found then 'answered' else 'not_found' end;
end;
$$;

revoke all on function public.answer_payment(uuid, boolean) from public, anon;
grant execute on function public.answer_payment(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------

alter table public.expenses add column if not exists paid_confirmed_by uuid;

-- Runs as the person using the app, so deleting a child or an account, which
-- the database does itself, is never stopped here.
create or replace function public.guard_expense()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    in_charge uuid;
begin
    if current_user not in ('authenticated', 'anon') then
        if tg_op = 'DELETE' then return old; end if;
        if tg_op = 'INSERT' and new.paid then
            new.paid_confirmed_by := new.payer_user_id;
        end if;
        return new;
    end if;

    if tg_op = 'INSERT' then
        new.paid := coalesce(new.paid, false) and coalesce(new.payer_user_id, new.user_id) = me;
        new.paid_confirmed_by := case when new.paid then me end;
        return new;
    end if;

    -- Whoever has left the family no longer decides.
    select link.user_id into in_charge
      from public.user_children link
     where link.child_id = old.child_id
       and link.user_id in (old.payer_user_id, old.user_id)
     order by (link.user_id = old.payer_user_id) desc nulls last
     limit 1;
    if in_charge is not null and in_charge is distinct from me then
        raise exception 'Only the one who paid can change this expense'
            using errcode = '42501';
    end if;

    if tg_op = 'DELETE' then return old; end if;

    new.user_id := old.user_id;
    if new.payer_user_id is distinct from old.payer_user_id then
        -- Someone else is owed the money now, and they have confirmed nothing.
        new.paid := coalesce(new.paid and new.payer_user_id = me, false);
    end if;
    new.paid_confirmed_by := case
        when not coalesce(new.paid, false) then null
        when not coalesce(old.paid, false) or new.paid_confirmed_by = me then me
        else old.paid_confirmed_by
    end;
    return new;
end;
$$;

drop trigger if exists guard_expense on public.expenses;
create trigger guard_expense
before insert or update or delete on public.expenses
for each row execute function public.guard_expense();

-- ---------------------------------------------------------------------------
-- Pushes
-- ---------------------------------------------------------------------------

create or replace function public.money_text(amount numeric, currency text)
returns text
language sql
immutable
set search_path = ''
as $$
    select regexp_replace(round(amount, 2)::text, '\.00$', '') || ' ' || coalesce(currency, 'SEK');
$$;

create or replace function public.notify_on_payment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipient uuid;
    other_name text;
    details text;
begin
    if tg_op = 'UPDATE' and new.status = old.status then
        return new;
    end if;

    -- The receiver is asked, the payer gets the answer.
    recipient := case when new.status = 'pending' then new.to_user_id else new.from_user_id end;
    if recipient = auth.uid()
       or exists (select 1 from public.notification_preferences np
                   where np.user_id = recipient and np.push_enabled = false) then
        return new;
    end if;

    select coalesce(nullif(trim(up.display_name), ''), nullif(trim(up.first_name), ''))
      into other_name
      from public.user_profiles up
     where up.user_id = case when new.status = 'pending' then new.from_user_id else new.to_user_id end;
    select concat_ws(' · ', other_name, public.money_text(new.amount, c.currency), trim(c.name))
      into details
      from public.children c
     where c.id = new.child_id;

    perform public.send_translated_push(
        array[recipient],
        case new.status when 'pending' then 'Have you received the money?'
                        when 'confirmed' then 'Payment confirmed'
                        else 'The money has not arrived' end,
        details,
        case new.status when 'pending' then 'Har du fått pengarna?'
                        when 'confirmed' then 'Betalningen är bekräftad'
                        else 'Pengarna har inte kommit fram' end,
        details,
        -- Opens the notifications page, also in older app versions.
        jsonb_build_object('target', 'child')
    );
    return new;
end;
$$;

drop trigger if exists notify_on_payment on public.expense_settlements;
create trigger notify_on_payment
after insert or update of status on public.expense_settlements
for each row execute function public.notify_on_payment();

create or replace function public.notify_on_expense_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child public.children%rowtype;
    details text;
    ticked boolean := new.paid_confirmed_by is not null and old.paid_confirmed_by is null;
    unticked boolean := new.paid_confirmed_by is null and old.paid_confirmed_by is not null;
begin
    if auth.uid() is null
       or not (ticked or unticked or new.amount is distinct from old.amount) then
        return new;
    end if;

    select array_agg(link.user_id)
      into recipients
      from public.user_children link
      left join public.notification_preferences np on np.user_id = link.user_id
     where link.child_id = new.child_id
       and link.user_id <> auth.uid()
       and coalesce(np.push_enabled, true);

    select * into child from public.children where id = new.child_id;
    details := concat_ws(' · ', trim(child.name), new.description,
        case when new.amount is distinct from old.amount
             then public.money_text(old.amount, child.currency) || ' → ' else '' end
        || public.money_text(new.amount, child.currency));

    perform public.send_translated_push(
        recipients,
        case when ticked then 'Expense paid' when unticked then 'Expense no longer paid'
             else 'Expense changed' end,
        details,
        case when ticked then 'Kostnaden är betald' when unticked then 'Kostnaden är inte längre betald'
             else 'Kostnaden är ändrad' end,
        details,
        jsonb_build_object('target', 'expenses', 'childId', new.child_id)
    );
    return new;
end;
$$;

drop trigger if exists notify_on_expense_change on public.expenses;
create trigger notify_on_expense_change
after update on public.expenses
for each row execute function public.notify_on_expense_change();

commit;

notify pgrst, 'reload schema';
