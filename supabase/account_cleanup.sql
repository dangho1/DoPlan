-- DOP-110: account deletion also removes stored files.
--
-- The old `delete_my_account()` removed the profile row and the auth user, but
-- every avatar (and receipt attached to a child that disappears with the
-- account) stayed in Storage forever.
--
-- This version:
--   1. deletes the caller's avatar folder (`avatars/<user-id>/…`, which includes
--      child avatars uploaded from their account),
--   2. for each child that only this user could see, deletes that child's
--      receipts and the child row (cascading events, expenses, contacts, …),
--   3. then deletes the profile and the auth user as before.
--
-- Run after supabase/delete_my_account.sql. Idempotent.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth, storage
as $$
declare
    account_id uuid := auth.uid();
    child_record record;
begin
    if account_id is null then
        raise exception 'Not authenticated';
    end if;

    -- Profile and child avatars live under the uploader's user id.
    delete from storage.objects
     where bucket_id = 'avatars'
       and (storage.foldername(name))[1] = account_id::text;

    -- Children that would become orphaned: created by this account and with no
    -- other guardian linked. Their files go before the rows.
    for child_record in
        select child.id
          from public.children child
         where child.created_by = account_id
           and not exists (
               select 1
                 from public.user_children link
                where link.child_id = child.id
                  and link.user_id <> account_id
           )
    loop
        delete from storage.objects
         where bucket_id = 'receipts'
           and (storage.foldername(name))[1] = child_record.id::text;

        delete from public.children where id = child_record.id;
    end loop;

    delete from public.user_profiles where user_id = account_id;
    delete from auth.users where id = account_id;
end;
$$;

revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;

notify pgrst, 'reload schema';
