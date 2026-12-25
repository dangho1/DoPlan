-- "Can you have DoDo Friday to Sunday?", asked in a chat of two or more.
--
-- * Whoever shares the child asks (`request_care()`): one message in the chat,
--   with buttons for the others. The first one to say yes has the child those
--   days (`answer_care_request()`), and nobody else can say yes after that.
-- * A guardian's yes is saved in the calendar at once, like an approved change of
--   a day. It is listed as one there too, so the bell and the pushes work as usual.
-- * Someone who does not share the child, such as a grandparent, can say yes as
--   well. They are written by name, and the other guardians approve it first, if
--   they want to be asked about changed days.
-- * A child with an account of their own can neither ask nor say yes.
--
-- Run after custody_request_groups.sql, chat_pins_deleted.sql, push_language.sql
-- and child_accounts.sql. Idempotent.

begin;

create table if not exists public.care_requests (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations(id) on delete cascade,
    requested_by uuid not null references auth.users(id) on delete cascade,
    child_ids uuid[] not null,
    -- For those in the chat who do not share the child.
    child_names text not null,
    -- One for each day: {"date", "start_time", "end_time"}, as in custody_overrides.
    days jsonb not null,
    note text,
    status text not null default 'open' check (status in ('open', 'accepted', 'cancelled')),
    accepted_by uuid references auth.users(id) on delete set null,
    declined_by uuid[] not null default '{}',
    answered_at timestamptz,
    created_at timestamptz not null default now(),
    check (cardinality(child_ids) between 1 and 20),
    check (jsonb_typeof(days) = 'array' and jsonb_array_length(days) between 1 and 366)
);

create index if not exists care_requests_conversation_idx on public.care_requests (conversation_id);

alter table public.messages
    add column if not exists care_request_id uuid references public.care_requests(id) on delete set null;
create index if not exists messages_care_request_idx on public.messages (care_request_id)
    where care_request_id is not null;

alter table public.care_requests enable row level security;
revoke all on public.care_requests from anon, authenticated;
grant select, insert on public.care_requests to authenticated;
grant all on public.care_requests to service_role;

drop policy if exists "Those in the chat see care requests" on public.care_requests;
create policy "Those in the chat see care requests"
on public.care_requests for select
to authenticated
using (exists (
    select 1 from public.conversations chat
     where chat.id = conversation_id and auth.uid() = any (chat.participant_ids)
));

-- Answers are only given with answer_care_request().
drop policy if exists "Guardians ask for care" on public.care_requests;
create policy "Guardians ask for care"
on public.care_requests for insert
to authenticated
with check (
    requested_by = auth.uid()
    and status = 'open'
    and accepted_by is null
    and answered_at is null
    and declined_by = '{}'
    and exists (
        select 1 from public.conversations chat
         where chat.id = conversation_id and auth.uid() = any (chat.participant_ids)
    )
    and not exists (
        select 1 from unnest(child_ids) as asked(id)
         where not exists (select 1 from public.user_children link
                            where link.child_id = asked.id and link.user_id = auth.uid())
            or public.am_kid_of(asked.id)
    )
);

-- Runs as the person using the app: the rules above and those for writing in a
-- chat apply. The question and its message are saved together or not at all.
create or replace function public.request_care(
    p_conversation uuid,
    p_children uuid[],
    p_child_names text,
    p_days jsonb,
    p_message text,
    p_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    people uuid[];
    new_request uuid := gen_random_uuid();
begin
    select chat.participant_ids into people
      from public.conversations chat where chat.id = p_conversation;
    -- Stops on anything that is not a day or a time.
    perform (day ->> 'date')::date, (day ->> 'start_time')::time, (day ->> 'end_time')::time
       from jsonb_array_elements(p_days) day;

    insert into public.care_requests
        (id, conversation_id, requested_by, child_ids, child_names, days, note)
    values
        (new_request, p_conversation, me,
         array(select distinct asked.id from unnest(p_children) as asked(id)),
         p_child_names, p_days, nullif(trim(p_note), ''));

    insert into public.messages
        (sender_id, receiver_id, content, read, conversation_id, care_request_id)
    values
        (me,
         case when cardinality(people) = 2
              then (select person.id from unnest(people) as person(id) where person.id <> me limit 1) end,
         p_message, false, p_conversation, new_request);
    return new_request;
end;
$$;

revoke all on function public.request_care(uuid, uuid[], text, jsonb, text, text) from public, anon;
grant execute on function public.request_care(uuid, uuid[], text, jsonb, text, text) to authenticated;

-- `p_answer` is yes, no or, for whoever asked, cancel. Returns what became of it:
-- accepted, waiting (for the other guardians), declined, cancelled, taken (someone
-- else was first), already_asked (another change of those days waits for an
-- answer), not_allowed or not_found.
create or replace function public.answer_care_request(p_id uuid, p_answer text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    care public.care_requests%rowtype;
    my_name text;
    -- Those it can be saved for at once, and those others have to approve.
    at_once uuid[];
    to_approve uuid[];
    first_day date;
    last_day date;
    result text;
begin
    -- One answer at a time, so that two cannot both be first.
    select * into care from public.care_requests where id = p_id for update;
    if me is null or care.id is null
       or not exists (select 1 from public.conversations chat
                       where chat.id = care.conversation_id and me = any (chat.participant_ids))
       or not exists (select 1 from public.messages message
                       where message.care_request_id = p_id and message.deleted_at is null) then
        return 'not_found';
    end if;
    if care.status = 'accepted' then return 'taken'; end if;
    if care.status <> 'open' then return 'not_found'; end if;

    select coalesce(nullif(trim(profile.display_name), ''), '?') into my_name
      from public.user_profiles profile where profile.user_id = me;
    my_name := coalesce(my_name, '?');
    select min((day ->> 'date')::date), max((day ->> 'date')::date) into first_day, last_day
      from jsonb_array_elements(care.days) day;

    if p_answer = 'cancel' then
        if care.requested_by <> me then return 'not_allowed'; end if;
        update public.care_requests set status = 'cancelled', answered_at = now() where id = p_id;
        result := 'cancelled';

    elsif care.requested_by = me then
        return 'not_allowed';

    elsif p_answer = 'no' then
        if not me = any (care.declined_by) then
            update public.care_requests set declined_by = declined_by || me where id = p_id;
        end if;
        result := 'declined';

    elsif p_answer = 'yes' then
        if last_day < current_date - 1
           or exists (select 1 from unnest(care.child_ids) as asked(id)
                       where public.is_kid_of(asked.id, me)) then
            return 'not_allowed';
        end if;
        -- Whoever asked may have left the child, or the child may be gone.
        if exists (select 1 from unnest(care.child_ids) as asked(id)
                    where not exists (select 1 from public.user_children link
                                       where link.child_id = asked.id
                                         and link.user_id = care.requested_by)) then
            return 'not_found';
        end if;

        select coalesce(array_agg(child.id) filter (where child.direct), '{}'),
               coalesce(array_agg(child.id) filter (where not child.direct), '{}')
          into at_once, to_approve
          from (
              select asked.id,
                     exists (select 1 from public.user_children link
                              where link.child_id = asked.id and link.user_id = me)
                     or not public.needs_approval(asked.id, care.requested_by, 'custody_day') as direct
                from unnest(care.child_ids) as asked(id)
          ) child;

        -- There can only be one open change for a child and a day.
        if exists (select 1 from public.custody_override_requests other
                    where other.child_id = any (to_approve) and other.status = 'pending'
                      and other.requested_by is distinct from care.requested_by
                      and other.date in (select (day ->> 'date')::date
                                           from jsonb_array_elements(care.days) day)) then
            return 'already_asked';
        end if;
        -- What whoever asked had asked about the same days is answered with this.
        delete from public.custody_override_requests own
         where own.requested_by = care.requested_by and own.status = 'pending'
           and own.child_id = any (care.child_ids)
           and own.date in (select (day ->> 'date')::date from jsonb_array_elements(care.days) day);

        -- In one statement each, so they count as one change (custody_request_groups.sql).
        insert into public.custody_override_requests
            (child_id, date, assigned_user_id, assigned_label, start_time, end_time, note,
             requested_by, status, reviewed_by, reviewed_at)
        select child.id, (day ->> 'date')::date,
               case when link.linked then me end,
               case when not link.linked then my_name end,
               day ->> 'start_time', day ->> 'end_time', care.note,
               care.requested_by, 'approved', me, now()
          from unnest(at_once) as child(id)
         cross join jsonb_array_elements(care.days) day
         cross join lateral (select exists (
                   select 1 from public.user_children uc
                    where uc.child_id = child.id and uc.user_id = me) as linked) link;

        insert into public.custody_overrides
            (child_id, date, assigned_user_id, assigned_label, start_time, end_time, note, created_by)
        select saved.child_id, saved.date, saved.assigned_user_id, saved.assigned_label,
               saved.start_time, saved.end_time, saved.note, saved.requested_by
          from public.custody_override_requests saved
         where saved.requested_by = care.requested_by
           and saved.created_at = now()
           and saved.status = 'approved'
           and saved.child_id = any (at_once)
        on conflict (child_id, date) do update
            set assigned_user_id = excluded.assigned_user_id,
                assigned_label = excluded.assigned_label,
                start_time = excluded.start_time,
                end_time = excluded.end_time,
                note = excluded.note,
                created_by = excluded.created_by;

        insert into public.custody_override_requests
            (child_id, date, assigned_label, start_time, end_time, note, requested_by, status)
        select child.id, (day ->> 'date')::date, my_name,
               day ->> 'start_time', day ->> 'end_time', care.note, care.requested_by, 'pending'
          from unnest(to_approve) as child(id)
         cross join jsonb_array_elements(care.days) day;

        update public.care_requests
           set status = 'accepted', accepted_by = me, answered_at = now(),
               declined_by = array_remove(declined_by, me)
         where id = p_id;
        result := case when cardinality(to_approve) > 0 then 'waiting' else 'accepted' end;
    else
        return 'not_found';
    end if;

    -- Open chats listen to their messages, and load the question again.
    update public.messages set updated_at = now() where care_request_id = p_id;

    if result <> 'cancelled' then
        begin
            perform public.send_translated_push(
                array[care.requested_by],
                format(case when result = 'declined' then '%s can''t' else '%s says yes' end, my_name),
                format('%s · %s', care.child_names, public.push_days(first_day, last_day, false)),
                format(case when result = 'declined' then '%s kan inte' else '%s säger ja' end, my_name),
                format('%s · %s', care.child_names, public.push_days(first_day, last_day, true)),
                jsonb_build_object('target', 'chat', 'conversationId', care.conversation_id)
            );
        exception when others then
            -- A failed push must never stop the answer.
            null;
        end;
    end if;
    return result;
end;
$$;

revoke all on function public.answer_care_request(uuid, text) from public, anon;
grant execute on function public.answer_care_request(uuid, text) to authenticated;

-- The questions in a chat. `approval` is how it goes with the other guardians
-- when they have to approve it, which not everyone in the chat may look up.
create or replace function public.get_care_requests(p_conversation uuid)
returns table (
    id uuid,
    requested_by uuid,
    child_ids uuid[],
    child_names text,
    days jsonb,
    note text,
    status text,
    accepted_by uuid,
    declined_by uuid[],
    created_at timestamptz,
    approval text
)
language sql
stable
security definer
set search_path = ''
as $$
    select care.id, care.requested_by, care.child_ids, care.child_names, care.days, care.note,
           care.status, care.accepted_by, care.declined_by, care.created_at,
           case when care.status = 'accepted' then (
               -- A no counts before what still waits.
               select case when bool_or(asked.status = 'rejected') then 'rejected'
                           when bool_or(asked.status = 'pending') then 'pending' end
                 from public.custody_override_requests asked
                where asked.requested_by = care.requested_by
                  and asked.created_at = care.answered_at
                  and asked.child_id = any (care.child_ids)
           ) end
      from public.care_requests care
      join public.conversations chat on chat.id = care.conversation_id
     where care.conversation_id = p_conversation
       and auth.uid() = any (chat.participant_ids);
$$;

revoke all on function public.get_care_requests(uuid) from public, anon;
grant execute on function public.get_care_requests(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
