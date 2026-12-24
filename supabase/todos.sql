-- To-do list: homework and other things to have ready by a day, for a child or
-- for yourself.
--
-- A to-do has the day to start (start_date) and the day it has to be done
-- (due_date), so the app can bring it up in time. Everyone who shares the child
-- sees the same list and can start, finish, change or delete what is on it,
-- unless whoever added a to-do chose who sees it (visible_to).
-- Nothing here changes who is responsible for the child, so nothing needs
-- approval. A to-do of your own (user_id instead of child_id) is seen by you only.
--
-- The phones schedule their own reminders from these rows. The only push sent
-- from here tells the other guardians that something was added.
--
-- Run after base_schema.sql, notification_preferences.sql and push_language.sql.
-- Idempotent.

begin;

create table if not exists public.todos (
    id uuid primary key default gen_random_uuid(),
    -- Exactly one of these: the child it is for, or yourself.
    child_id uuid references public.children(id) on delete cascade,
    user_id uuid references auth.users(id) on delete cascade,
    title text not null check (char_length(btrim(title)) between 1 and 120),
    notes text check (char_length(notes) <= 2000),
    start_date date not null,
    due_date date not null,
    status text not null default 'open' check (status in ('open', 'started', 'done')),
    -- Who last changed the status, and when.
    status_by uuid references auth.users(id) on delete set null,
    status_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    constraint todos_start_before_due check (start_date <= due_date),
    constraint todos_child_or_self check ((child_id is null) <> (user_id is null))
);

-- The only ones who see it, whoever added it included. Null: everyone who shares
-- the child.
alter table public.todos add column if not exists visible_to uuid[];

create index if not exists todos_child_due_idx on public.todos (child_id, due_date);
create index if not exists todos_user_due_idx on public.todos (user_id, due_date);

alter table public.todos enable row level security;

revoke all on public.todos from anon;
grant select, insert, update, delete on public.todos to authenticated;
grant all on public.todos to service_role;

-- is_child_guardian() looks the caller up in user_children.
drop policy if exists "Guardians view todos" on public.todos;
create policy "Guardians view todos"
on public.todos for select
to authenticated
using (
    user_id = auth.uid()
    or (
        public.is_child_guardian(child_id)
        and (visible_to is null or auth.uid() = any (visible_to))
    )
);

drop policy if exists "Guardians create todos" on public.todos;
create policy "Guardians create todos"
on public.todos for insert
to authenticated
with check (
    created_by = auth.uid()
    and (
        user_id = auth.uid()
        or (
            public.is_child_guardian(child_id)
            and (visible_to is null or auth.uid() = any (visible_to))
        )
    )
);

drop policy if exists "Guardians update todos" on public.todos;
create policy "Guardians update todos"
on public.todos for update
to authenticated
using (
    user_id = auth.uid()
    or (
        public.is_child_guardian(child_id)
        and (visible_to is null or auth.uid() = any (visible_to))
    )
)
with check (
    user_id = auth.uid()
    or (
        public.is_child_guardian(child_id)
        and (visible_to is null or auth.uid() = any (visible_to))
    )
);

drop policy if exists "Guardians delete todos" on public.todos;
create policy "Guardians delete todos"
on public.todos for delete
to authenticated
using (
    user_id = auth.uid()
    or (
        public.is_child_guardian(child_id)
        and (visible_to is null or auth.uid() = any (visible_to))
    )
);

-- Who did what is recorded here, not taken from the app.
create or replace function public.guard_todo_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    new.child_id := old.child_id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    -- Only whoever added it decides who sees it.
    if auth.uid() is distinct from old.created_by then
        new.visible_to := old.visible_to;
    end if;
    -- Deleting an account clears these two through the foreign keys.
    if new.created_by is not null then
        new.created_by := old.created_by;
    end if;
    if new.status is distinct from old.status then
        new.status_by := auth.uid();
        new.status_at := now();
    elsif new.status_by is not null then
        new.status_by := old.status_by;
        new.status_at := old.status_at;
    end if;
    return new;
end;
$$;

drop trigger if exists guard_todo_update on public.todos;
create trigger guard_todo_update
before update on public.todos
for each row execute function public.guard_todo_update();

-- Best-effort: a failed push must never block the to-do itself.
create or replace function public.notify_on_todo_created()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
begin
    -- One of your own is nobody else's business.
    if new.child_id is null then return new; end if;

    select array_agg(uc.user_id)
      into recipients
      from public.user_children uc
      left join public.notification_preferences np on np.user_id = uc.user_id
     where uc.child_id = new.child_id
       and uc.user_id is distinct from new.created_by
       and (new.visible_to is null or uc.user_id = any (new.visible_to))
       and coalesce(np.push_enabled, true);
    if recipients is null then return new; end if;

    select name into child_name from public.children where id = new.child_id;

    perform public.send_translated_push(
        recipients,
        'New on the to-do list',
        format('%s · %s, done by %s', child_name, new.title, to_char(new.due_date, 'DD Mon')),
        'Nytt på att göra-listan',
        format('%s · %s, klar senast %s', child_name, new.title, public.swedish_day(new.due_date)),
        jsonb_build_object('target', 'todos')
    );
    return new;
exception when others then
    return new;
end;
$$;

revoke all on function public.notify_on_todo_created() from public, anon, authenticated;

drop trigger if exists notify_on_todo_created on public.todos;
create trigger notify_on_todo_created
after insert on public.todos
for each row execute function public.notify_on_todo_created();

-- Realtime: what one guardian ticks off is ticked off for the other.
do $$
begin
    if not exists (
        select 1
          from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = 'todos'
    ) then
        alter publication supabase_realtime add table public.todos;
    end if;
end;
$$;

commit;

notify pgrst, 'reload schema';
