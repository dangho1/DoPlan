-- To-dos without a due date
-- =========================
-- Something that can be done whenever, like a shopping list, is saved with the
-- due date 2099-12-31 (`NO_DUE_DATE` in lib/todos.ts), as the tables want one.
-- The app works without this file. It only keeps that date out of the push that
-- tells the other guardians that something was added.
--
-- Replaces `notify_on_todo_created()`. Run it after `change_settings.sql`, and
-- again after re-running `todos.sql` or `change_settings.sql`. Safe to run again.

begin;

create or replace function public.notify_on_todo_created()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    recipients uuid[];
    child_name text;
    -- NO_DUE_DATE in lib/todos.ts: it can be done whenever.
    has_due boolean := new.due_date <> date '2099-12-31';
begin
    -- One of your own is nobody else's business.
    if new.child_id is null then return new; end if;

    select array_agg(uc.user_id)
      into recipients
      from public.user_children uc
     where uc.child_id = new.child_id
       and uc.user_id is distinct from new.created_by
       and (new.visible_to is null or uc.user_id = any (new.visible_to))
       and not public.push_muted(uc.user_id, 'todo');
    if recipients is null then return new; end if;

    select name into child_name from public.children where id = new.child_id;

    perform public.send_translated_push(
        recipients,
        'New on the to-do list',
        format('%s · %s', child_name, new.title)
            || case when has_due then format(', done by %s', to_char(new.due_date, 'DD Mon')) else '' end,
        'Nytt på att göra-listan',
        format('%s · %s', child_name, new.title)
            || case when has_due then format(', klar senast %s', public.swedish_day(new.due_date)) else '' end,
        jsonb_build_object('target', 'todos')
    );
    return new;
exception when others then
    return new;
end;
$$;

revoke all on function public.notify_on_todo_created() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
