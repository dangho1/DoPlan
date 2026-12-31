-- What the next parent needs to know when a child changes hands: medicine
-- given, homework left and so on. Ticked instead of talked about.
--
-- * Whoever hands over sends one note per child and day with `send_handover()`.
--   It can be changed the same day, and then has to be seen again.
-- * Whoever takes over says "I have seen it" with `see_handover()`.
--
-- Both go through functions, so that nobody can write in somebody else's name,
-- change what was written on an earlier day, or say that it was seen for
-- somebody else. Rows are read by the guardians, not by the child's own account.
--
-- `items` are the app's own choices as "#medicine", which each phone shows in its
-- own language, or somebody's own words.
--
-- The notice never says what was written: it can be seen on a locked phone. It is
-- about today, so it arrives at once also for whoever has calm notices.
--
-- Run after base_schema.sql, push_language.sql and child_accounts.sql. Idempotent.

begin;

create table if not exists public.handover_notes (
    id uuid primary key default gen_random_uuid(),
    child_id uuid not null references public.children(id) on delete cascade,
    day date not null,
    from_user uuid not null references auth.users(id) on delete cascade,
    to_users uuid[] not null,
    items text[] not null default '{}',
    note text,
    sent_at timestamptz not null default now(),
    seen_by uuid references auth.users(id) on delete set null,
    seen_at timestamptz,
    unique (child_id, day, from_user)
);

alter table public.handover_notes enable row level security;

revoke all on public.handover_notes from anon, authenticated;
grant select on public.handover_notes to authenticated;

drop policy if exists "Guardians read handover notes" on public.handover_notes;
create policy "Guardians read handover notes"
on public.handover_notes for select to authenticated
using (public.is_child_guardian(child_id) and not public.am_kid_of(child_id));

-- p_notes: [{"child": uuid, "items": ["#medicine"], "note": "at 14"}], for the
-- children who go together, so that it becomes one notice.
create or replace function public.send_handover(p_day date, p_to uuid[], p_notes jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    me uuid := auth.uid();
    entry jsonb;
    this_child uuid;
    receivers uuid[];
    these_items text[];
    this_note text;
    is_news boolean;
    told uuid[] := '{}';
    names text[] := '{}';
begin
    if me is null then
        raise exception 'not signed in';
    end if;
    -- A day to each side, for whoever is in another time zone.
    if p_day is null or p_day not between current_date - 1 and current_date + 1 then
        raise exception 'a handover note is written on the day';
    end if;
    if jsonb_typeof(p_notes) is distinct from 'array'
       or jsonb_array_length(p_notes) not between 1 and 20 then
        raise exception 'nothing to hand over';
    end if;

    for entry in select value from jsonb_array_elements(p_notes) loop
        this_child := (entry ->> 'child')::uuid;
        if not public.is_child_guardian(this_child) or public.am_kid_of(this_child) then
            raise exception 'not your child to hand over' using errcode = '42501';
        end if;

        select array_agg(distinct uc.user_id) into receivers
          from public.user_children uc
         where uc.child_id = this_child
           and uc.user_id = any (p_to)
           and uc.user_id <> me
           and uc.role is distinct from 'child';
        if receivers is null then
            raise exception 'nobody to hand over to' using errcode = '42501';
        end if;

        select coalesce(array_agg(left(trim(value), 40)), '{}') into these_items
          from (select value
                  from jsonb_array_elements_text(coalesce(entry -> 'items', '[]'::jsonb))
                 where trim(value) <> ''
                 limit 20) as chosen;
        this_note := nullif(left(trim(coalesce(entry ->> 'note', '')), 80), '');

        insert into public.handover_notes as saved (child_id, day, from_user, to_users, items, note)
        values (this_child, p_day, me, receivers, these_items, this_note)
        on conflict (child_id, day, from_user) do update
           set to_users = excluded.to_users,
               items = excluded.items,
               note = excluded.note,
               sent_at = now(),
               seen_by = null,
               seen_at = null
         -- The same thing again is not news.
         where (saved.to_users, saved.items, saved.note)
               is distinct from (excluded.to_users, excluded.items, excluded.note)
        returning true into is_news;

        if is_news then
            told := told || receivers;
            names := names || (select trim(c.name) from public.children c where c.id = this_child);
        end if;
        is_news := null;
    end loop;

    if cardinality(told) > 0 then
        perform public.send_translated_push(
            (select array_agg(distinct person) from unnest(told) as person),
            array_to_string(names, ', ') || ' is coming to you',
            'See what is good to know.',
            array_to_string(names, ', ') || ' kommer till dig',
            'Se vad som är bra att veta.',
            jsonb_build_object('target', 'handover', 'date', p_day)
        );
    end if;
end;
$$;

create or replace function public.see_handover(p_ids uuid[])
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
    update public.handover_notes n
       set seen_by = auth.uid(), seen_at = now()
     where n.id = any (p_ids)
       and auth.uid() = any (n.to_users)
       and n.seen_at is null
       and public.is_child_guardian(n.child_id);
$$;

revoke all on function public.send_handover(date, uuid[], jsonb) from public, anon;
revoke all on function public.see_handover(uuid[]) from public, anon;
grant execute on function public.send_handover(date, uuid[], jsonb) to authenticated;
grant execute on function public.see_handover(uuid[]) to authenticated;

commit;

notify pgrst, 'reload schema';
