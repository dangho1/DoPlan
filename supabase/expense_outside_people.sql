-- A cost for a child counts for the child, also when someone who is asked to
-- pay a part of it in a chat does not share the child.
--
-- * The whole cost is added to the child. What those who do not share the
--   child stand for is kept in `outside_amount`: nobody else owes it.
-- * They are asked for their part as before, without being let in on the
--   child's costs. The request points at the cost (`expense_ids`), so that the
--   same money is not counted twice.
--
-- After expense_payments.sql and child_accounts.sql. Run it again after re-running
-- expense_payments.sql. Idempotent.

begin;

alter table public.expenses
    add column if not exists outside_amount numeric not null default 0;

alter table public.expenses drop constraint if exists expenses_outside_amount_check;
alter table public.expenses add constraint expenses_outside_amount_check
    check (outside_amount >= 0);

-- As in expense_payments.sql, but those who do not share the children are asked
-- for their part on its own.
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
    asked_ids uuid[] := case when p_people is null then array[p_from]
                             else array(select key::uuid from jsonb_object_keys(p_people) key) end;
    -- Whoever asks, and those they ask who share all of the children.
    inside uuid[];
    -- Cents that the others stand for.
    outside integer := 0;
    weights jsonb := p_share_weights;
    child_names text;
begin
    inside := array(
        select person.id from unnest(asked_ids || me) person(id)
         where not exists (
            select 1 from unnest(children) child(id)
             where not exists (select 1 from public.user_children link
                                where link.child_id = child.id and link.user_id = person.id)));
    if p_expense_amount is not null and cardinality(children) > 0 then
        select coalesce(sum(round(person.value::numeric * 100)), 0) into outside
          from jsonb_each_text(coalesce(p_people, jsonb_build_object(p_from, p_amount))) person
         where person.key::uuid <> all(inside);
    end if;
    if outside > 0 then
        select jsonb_object_agg(share.key, share.value) into weights
          from jsonb_each(p_share_weights) share where share.key::uuid = any(inside);
        select string_agg(trim(child.name), ', ' order by child.name) into child_names
          from public.children child where child.id = any(children);
    end if;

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
                 share_weights, outside_amount)
            values
                (new_expense, children[place], me, p_note,
                 -- Cents that cannot be split go to the first ones.
                 (total / cardinality(children)
                  + case when place <= total % cardinality(children) then 1 else 0 end) / 100.0,
                 p_date, p_payer_name, me,
                 case when outside = 0 then p_shared_with
                      else coalesce(nullif(array(select id from unnest(p_shared_with) id where id = any(inside)),
                                           '{}'), array[me]) end,
                 weights,
                 (outside / cardinality(children)
                  + case when place <= outside % cardinality(children) then 1 else 0 end) / 100.0);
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
             case when cardinality(children) = 1 and (outside = 0 or asked.id = any(inside)) then children[1] end,
             case when cardinality(children) > 1 and (outside = 0 or asked.id = any(inside)) then children end,
             me, asked.id, me, asked.amount, p_date,
             -- They cannot look the child up.
             case when outside = 0 or asked.id = any(inside) then p_note
                  else concat_ws(' · ', nullif(trim(p_note), ''), child_names) end,
             'requested',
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

commit;

notify pgrst, 'reload schema';
