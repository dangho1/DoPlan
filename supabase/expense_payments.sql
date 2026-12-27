-- Nobody can mark their own debt as paid.
--
-- * A payment counts when whoever was to get the money says it has arrived.
--   They get one push and answer with one tap (`answer_payment()`).
-- * An expense is ticked off, changed or deleted by whoever paid for it. When
--   the payer is not in the app: by whoever added it.
-- * An expense can be shared by some (`shared_with`), or be paid whole by one,
--   and they can pay different amounts (`share_weights`).
-- * Whoever is owed can ask for the money, in a chat or from Expenses
--   (`request_payment()`). Asking in a chat can add the expense at the same
--   time, and everything arrives as one push.
-- * The others are told when an expense gets a new amount or is ticked off.
--
-- Ticks made before this file say nothing about who made them. They are kept,
-- but the app shows them as unpaid until the payer ticks them again.
--
-- After expenses_extras.sql, expenses_payer_user_id.sql, children_currency.sql
-- chat_block_report.sql, push_language.sql and change_settings.sql. Run it again after re-running
-- expenses_extras.sql or push_language.sql.
-- Idempotent.

begin;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------

alter table public.expense_settlements
    add column if not exists status text,
    add column if not exists answered_at timestamptz,
    add column if not exists currency text,
    add column if not exists swish_number text,
    add column if not exists conversation_id uuid references public.conversations(id) on delete set null,
    -- Filled in instead of child_id when it is about several children, who share
    -- the amount equally unless child_parts says how much is for each of them:
    -- {"child id": amount}. Below zero when the debt for that child goes the
    -- other way and has been taken off.
    add column if not exists child_ids uuid[],
    add column if not exists child_parts jsonb,
    -- The expenses that were added to ask for the money.
    add column if not exists expense_ids uuid[],
    -- The same for everyone who was asked at once: the id of the first payment,
    -- which is the one the chat message points at.
    add column if not exists request_id uuid;

-- Friends without a child in common can ask each other too.
alter table public.expense_settlements alter column child_id drop not null;

alter table public.messages
    add column if not exists payment_id uuid references public.expense_settlements(id) on delete set null;
create index if not exists messages_payment_idx on public.messages (payment_id)
    where payment_id is not null;
create index if not exists expense_settlements_people_idx
    on public.expense_settlements (to_user_id, from_user_id);

-- Earlier payments: only those recorded by whoever got the money are certain.
update public.expense_settlements
   set status = case when created_by = to_user_id then 'confirmed' else 'pending' end
 where status is null;

alter table public.expense_settlements alter column status set default 'pending';
alter table public.expense_settlements alter column status set not null;
alter table public.expense_settlements drop constraint if exists expense_settlements_status_check;
alter table public.expense_settlements
    add constraint expense_settlements_status_check
    -- 'unconfirmed' is set by family_safety.sql, which is run after this file.
    check (status in ('requested', 'refused', 'cancelled', 'pending', 'confirmed', 'declined',
                      'unconfirmed'));

-- What the receiver confirms is the whole amount, so the parts must add up to it.
create or replace function public.payment_parts_fit(p_children uuid[], p_parts jsonb, p_amount numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
    select case when jsonb_typeof(p_parts) = 'object' then (
        select coalesce(bool_and(jsonb_typeof(part.value) = 'number'
                                 and part.key = any(p_children::text[])), false)
               and count(*) = cardinality(p_children)
               and sum(case when jsonb_typeof(part.value) = 'number'
                            then (part.value #>> '{}')::numeric end) = p_amount
          from jsonb_each(p_parts) part
    ) is true else false end;
$$;

alter table public.expense_settlements drop constraint if exists expense_settlements_child_parts_check;
alter table public.expense_settlements
    add constraint expense_settlements_child_parts_check
    check (child_parts is null or public.payment_parts_fit(child_ids, child_parts, amount));

-- Whatever the app sends, only the receiver's own word confirms a payment.
create or replace function public.set_payment_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if current_user in ('authenticated', 'anon') then
        if new.to_user_id = auth.uid() and new.status = 'requested' then
            new.answered_at := null;
        elsif new.to_user_id = auth.uid() then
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

drop policy if exists "Guardians view settlements" on public.expense_settlements;
create policy "Guardians view settlements"
on public.expense_settlements for select
to authenticated
using (
    auth.uid() in (from_user_id, to_user_id)
    or exists (
        select 1 from public.user_children link
         where (link.child_id = expense_settlements.child_id
                or link.child_id = any(expense_settlements.child_ids))
           and link.user_id = auth.uid()
    )
);

-- Between two who share the child, or who are in the same chat.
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
        and cardinality(child_ids) > 1
        and not exists (
            select 1 from unnest(child_ids) as several(id)
             where 2 is distinct from (
                select count(distinct link.user_id) from public.user_children link
                 where link.child_id = several.id
                   and link.user_id in (from_user_id, to_user_id)
             )
        )
    ))
    and (conversation_id is null or exists (
        select 1 from public.conversations chat
         where chat.id = conversation_id
           and chat.participant_ids @> array[from_user_id, to_user_id]
    ))
);

drop function if exists public.answer_payment(uuid, boolean);
create or replace function public.answer_payment(p_id uuid, p_answer text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    payment public.expense_settlements%rowtype;
    next_status text;
begin
    select * into payment from public.expense_settlements where id = p_id for update;
    next_status := case
        when payment.to_user_id = me then case
            when p_answer = 'received' and payment.status in ('requested', 'pending') then 'confirmed'
            when p_answer = 'not_received' and payment.status = 'pending' then 'declined'
            when p_answer = 'cancelled' and payment.status = 'requested' then 'cancelled'
        end
        when payment.from_user_id = me then case
            when p_answer = 'paid' and payment.status in ('requested', 'declined') then 'pending'
            when p_answer = 'refused' and payment.status = 'requested' then 'refused'
        end
    end;
    if next_status is null then
        return 'not_found';
    end if;

    update public.expense_settlements
       set status = next_status,
           answered_at = case when next_status = 'pending' then null else now() end
     where id = p_id;

    if next_status = 'cancelled' then
        -- Asked of several at once, taken back for all who have not answered.
        update public.expense_settlements
           set status = next_status, answered_at = now()
         where request_id = payment.request_id and to_user_id = me and status = 'requested';
        -- Expenses that were only added to ask for the money go with the
        -- question, unless someone has already paid their part.
        delete from public.expenses
         where id = any(payment.expense_ids) and payer_user_id = me and not coalesce(paid, false)
           and not exists (
               select 1 from public.expense_settlements other
                where other.request_id = payment.request_id
                  and other.status in ('pending', 'confirmed', 'declined')
           );
    end if;

    -- Open chats listen to their messages, and load the payment again.
    update public.messages set updated_at = now()
     where payment_id = coalesce(payment.request_id, p_id);
    return 'answered';
end;
$$;

revoke all on function public.answer_payment(uuid, text) from public, anon;
grant execute on function public.answer_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------

alter table public.expenses
    add column if not exists paid_confirmed_by uuid,
    -- Who splits it equally. Null is everyone who shares the child.
    add column if not exists shared_with uuid[],
    -- When they do not split it equally: {"user id": what they pay}. Kept as
    -- proportions, so it still adds up when the amount changes.
    add column if not exists share_weights jsonb;

alter table public.expenses drop constraint if exists expenses_shared_with_check;
alter table public.expenses add constraint expenses_shared_with_check
    check (shared_with is null or cardinality(shared_with) > 0);

alter table public.expenses drop constraint if exists expenses_share_weights_check;
alter table public.expenses add constraint expenses_share_weights_check
    check (share_weights is null or jsonb_typeof(share_weights) = 'object');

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
    from_payer boolean;
    other_name text;
    details text;
begin
    if new.status = 'cancelled'
       or (tg_op = 'UPDATE' and new.status = old.status)
       -- The chat message already tells about it.
       or (new.status = 'requested' and new.conversation_id is not null) then
        return new;
    end if;

    -- What the payer says goes to the receiver, and the other way around.
    from_payer := new.status in ('pending', 'refused');
    recipient := case when from_payer then new.to_user_id else new.from_user_id end;
    if recipient = auth.uid()
       or exists (select 1 from public.notification_preferences np
                   where np.user_id = recipient and np.push_enabled = false) then
        return new;
    end if;

    select coalesce(nullif(trim(up.display_name), ''), nullif(trim(up.first_name), ''))
      into other_name
      from public.user_profiles up
     where up.user_id = case when from_payer then new.from_user_id else new.to_user_id end;
    select concat_ws(' · ', other_name,
                     public.money_text(new.amount, coalesce(new.currency, c.currency)),
                     nullif(trim(new.note), ''),
                     (select string_agg(trim(child.name), ', ' order by child.name)
                        from public.children child
                       where child.id = new.child_id or child.id = any(new.child_ids)))
      into details
      from (select 1) one
      left join public.children c on c.id = new.child_id;

    perform public.send_translated_push(
        array[recipient],
        case new.status when 'pending' then 'Have you received the money?'
                        when 'requested' then 'Payment request'
                        when 'refused' then 'Payment request declined'
                        when 'confirmed' then 'Payment confirmed'
                        else 'The money has not arrived' end,
        details,
        case new.status when 'pending' then 'Har du fått pengarna?'
                        when 'requested' then 'Betalningsförfrågan'
                        when 'refused' then 'Betalningsförfrågan nekad'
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
       or not (ticked or unticked or new.amount is distinct from old.amount
               or new.shared_with is distinct from old.shared_with
               or new.share_weights is distinct from old.share_weights) then
        return new;
    end if;

    select array_agg(link.user_id)
      into recipients
      from public.user_children link
     where link.child_id = new.child_id
       and link.user_id <> auth.uid()
       and not public.push_muted(link.user_id, 'expense');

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

-- As in push_language.sql, but silent when a payment request already tells it.
create or replace function public.notify_on_expense()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
begin
    if current_setting('doplan.payment_request', true) = 'on' then
        return new;
    end if;

    select array_agg(user_id)
      into recipients
      from public.user_children
     where child_id = new.child_id
       and user_id <> new.user_id
       and not public.push_muted(user_id, 'expense');

    select name into child_name from public.children where id = new.child_id;

    perform public.send_translated_push(
        recipients,
        'New expense',
        format('%s: %s (%s)', coalesce(child_name, 'Family'), new.description, new.payer),
        'Ny kostnad',
        format('%s: %s (%s)', coalesce(child_name, 'Familjen'), new.description, new.payer),
        jsonb_build_object('target', 'expenses', 'childId', new.child_id)
    );

    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Asking for money
-- ---------------------------------------------------------------------------

-- Runs with the rights of whoever asks, so every rule above still applies. With
-- several children there is one expense for each, but one request to answer. The
-- expenses, the request and the chat message are saved together or not at all.
drop function if exists public.request_payment(
    uuid, numeric, text, text, text, uuid[], uuid, text, numeric, uuid[], text, date, jsonb);
drop function if exists public.request_payment(
    uuid, numeric, text, text, text, uuid[], uuid, text, numeric, uuid[], text, date, jsonb, jsonb);
create or replace function public.request_payment(
    p_from uuid,
    p_amount numeric,
    p_currency text,
    p_message text,
    p_note text default null,
    p_children uuid[] default null,
    p_conversation uuid default null,
    p_swish_number text default null,
    -- Only when the expense is new.
    p_expense_amount numeric default null,
    p_shared_with uuid[] default null,
    p_payer_name text default null,
    p_date date default current_date,
    p_share_weights jsonb default null,
    -- What is owed for each child, when they owe for several.
    p_child_parts jsonb default null,
    -- Several at once: {"user id": what they pay}. It is one message in the
    -- chat, and everyone answers for their own part.
    p_people jsonb default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    chat uuid := p_conversation;
    people uuid[];
    -- In the order given, each of them once.
    children uuid[] := array(select several.id from unnest(p_children) with ordinality as several(id, place)
                              group by several.id order by min(several.place));
    total integer := round(p_expense_amount * 100);
    new_expense uuid;
    new_expenses uuid[];
    new_payment uuid := gen_random_uuid();
    asked record;
begin
    -- From Expenses: the chat the two already have, if they have one.
    if chat is null and p_people is null and not public.has_block_with_any(array[p_from]) then
        select c.id into chat
          from public.conversations c
         where c.participant_ids @> array[me, p_from]
           and cardinality(c.participant_ids) = 2
         -- Their main chat: no name, and the oldest one.
         order by (nullif(trim(c.title), '') is null) desc, c.created_at, c.id
         limit 1;
    end if;

    if p_expense_amount is not null and cardinality(children) > 0 then
        perform set_config('doplan.payment_request', 'on', true);
        for place in 1 .. cardinality(children) loop
            new_expense := gen_random_uuid();
            new_expenses := new_expenses || new_expense;
            insert into public.expenses
                (id, child_id, user_id, description, amount, date, payer, payer_user_id, shared_with,
                 share_weights)
            values
                (new_expense, children[place], me, p_note,
                 -- Cents that cannot be split go to the first ones.
                 (total / cardinality(children)
                  + case when place <= total % cardinality(children) then 1 else 0 end) / 100.0,
                 p_date, p_payer_name, me, p_shared_with, p_share_weights);
        end loop;
        perform set_config('doplan.payment_request', 'off', true);
    end if;

    for asked in
        select person.key::uuid as id, person.value::numeric as amount,
               row_number() over (order by person.key) as place
          from jsonb_each_text(coalesce(p_people, jsonb_build_object(p_from, p_amount))) person
         order by place
    loop
        insert into public.expense_settlements
            (id, child_id, child_ids, created_by, from_user_id, to_user_id, amount, date, note, status,
             currency, swish_number, conversation_id, expense_ids, child_parts, request_id)
        values
            (case when asked.place = 1 then new_payment else gen_random_uuid() end,
             case when cardinality(children) = 1 then children[1] end,
             case when cardinality(children) > 1 then children end,
             me, asked.id, me, asked.amount, p_date, p_note, 'requested',
             p_currency, p_swish_number, chat, new_expenses,
             case when cardinality(children) > 1 and p_people is null then p_child_parts end,
             case when p_people is not null then new_payment end);
    end loop;

    if chat is not null then
        select c.participant_ids into people from public.conversations c where c.id = chat;
        insert into public.messages
            (sender_id, receiver_id, content, read, conversation_id, payment_id)
        values
            (me, case when cardinality(people) = 2 then p_from end, p_message, false, chat, new_payment);
    end if;
    return new_payment;
end;
$$;

revoke all on function public.request_payment(
    uuid, numeric, text, text, text, uuid[], uuid, text, numeric, uuid[], text, date, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.request_payment(
    uuid, numeric, text, text, text, uuid[], uuid, text, numeric, uuid[], text, date, jsonb, jsonb, jsonb) to authenticated;

commit;

notify pgrst, 'reload schema';
